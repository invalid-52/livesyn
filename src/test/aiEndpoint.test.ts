// @vitest-environment node
import endpoint from '../../api/ai'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildPrompts,
  checkRateLimitAndBudget,
  getAiEnvConfig,
  validateAiPayload,
} from '../api/aiHandler'
import { handleAiRequest } from '../api/aiRequest'
import { runAiTransform } from '../features/ai/aiClient'
import type { AiActionType } from '../shared/types'

const url = 'https://studio.example/api/ai'
const env = { GROQ_API_KEY: 'synthetic-test-only' }
const contentType = { 'content-type': 'application/json' }
const payload = { action: 'fix_grammar', text: 'Birds is here.' }
const streamType = { 'content-type': 'text/event-stream' }
const post = (body: unknown, headers = {}, client = 'test') =>
  handleAiRequest(
    new Request(url, {
      method: 'POST',
      headers: { ...contentType, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    client,
    env
  )

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('AI configuration and request guardrails', () => {
  it('accepts both server-side key names and leaves empty limits at their defaults', () => {
    expect(
      getAiEnvConfig({ ...env, AI_RATE_LIMIT_PER_MIN: '', AI_MAX_INPUT_CHARS: '' })
    ).toMatchObject({ configured: true, rateLimitPerMin: 20, maxInputChars: 24000 })
    expect(getAiEnvConfig({ AI_API_KEY: 'synthetic' }).configured).toBe(true)
    expect(getAiEnvConfig({}).configured).toBe(false)
  })

  it.each([
    'http://api.groq.com',
    'https://api.groq.com:5000',
    'https://user@api.groq.com',
    'https://invalid.example',
    'https://api.groq.com/v1?token=invalid',
  ])('rejects invalid endpoints (%s)', (AI_BASE_URL) => {
    expect(getAiEnvConfig({ ...env, AI_BASE_URL }).configured).toBe(false)
  })

  it('returns only public status metadata and sends no cacheable credentials', async () => {
    const result = await handleAiRequest(new Request(url), 'test', env)
    expect(result.headers.get('cache-control')).toBe('no-store')
    expect(await result.json()).toEqual({
      configured: true,
      model: 'llama-3.3-70b-versatile',
      providerHost: 'api.groq.com',
      maxInputChars: 24000,
    })
    const rejected = await handleAiRequest(new Request(url, { method: 'DELETE' }), 'test', env)
    expect(rejected.status).toBe(405)
    expect(rejected.headers.get('allow')).toBe('GET, POST')
  })

  it('limits streamed bytes independently of Content-Length and enforces same-origin JSON POSTs', async () => {
    const provider = vi.fn()
    vi.stubGlobal('fetch', provider)
    expect((await post('invalid')).status).toBe(400)
    expect((await post(payload, { 'content-type': 'text/plain' })).status).toBe(415)
    expect((await post(payload, { origin: 'https://other.example' })).status).toBe(403)
    expect((await post(payload, { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await post(payload, { 'content-length': '128001' })).status).toBe(413)
    expect((await post({ ...payload, text: '🙂'.repeat(33000) })).status).toBe(413)
    expect(provider).not.toHaveBeenCalled()
  })

  it.each([
    { stream: 'yes' },
    { action: 'custom' },
    { tone: false },
    { protectedTerms: [''] },
    { targetLanguage: 'a'.repeat(61) },
    { instruction: 'a'.repeat(1001) },
  ])('validates optional fields (%#)', (patch) => {
    expect(validateAiPayload({ ...payload, ...patch }, 24000).ok).toBe(false)
  })

  it('enforces a sliding window per user and a shared daily cap', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2034-01-01T11:00:00Z'))
    expect(checkRateLimitAndBudget('first', 1, 3).ok).toBe(true)
    expect(checkRateLimitAndBudget('first', 1, 3).ok).toBe(false)
    expect(checkRateLimitAndBudget('second', 1, 3).ok).toBe(true)
    vi.advanceTimersByTime(60_001)
    expect(checkRateLimitAndBudget('first', 1, 3).ok).toBe(true)
    expect(checkRateLimitAndBudget('third', 1, 3).ok).toBe(false)
  })

  const actions: AiActionType[] = [
    'improve_clarity',
    'fix_grammar',
    'adjust_tone',
    'summarize',
    'expand',
    'translate',
    'notes_to_structure',
    'generate_readme',
    'create_mermaid',
    'generate_table',
    'custom',
  ]
  it.each(actions)(
    'keeps user content and glossary terms out of system messages (%s)',
    (action) => {
      const { system, user } = buildPrompts({
        action,
        text: 'Original passage',
        protectedTerms: ['SpecialTerm'],
        instruction: 'Restructure',
        targetLanguage: 'German',
        tone: 'informal',
      })
      expect(system).not.toMatch(/Original passage|SpecialTerm|Restructure|German|informal/)
      expect(user).toContain('Original passage')
      expect(user).toContain('SpecialTerm')
      if (action === 'custom') expect(user).toContain('Restructure')
      if (action === 'translate') expect(user).toContain('German')
      if (action === 'adjust_tone') expect(user).toContain('informal')
    }
  )
})

describe('AI provider and streaming protocol', () => {
  it('calls an allowlisted endpoint without redirects and returns only the validated result', async () => {
    const provider = vi.fn().mockResolvedValue(
      Response.json({
        choices: [{ message: { content: 'Birds are here.' }, finish_reason: 'stop' }],
        internal: 'ignored',
      })
    )
    vi.stubGlobal('fetch', provider)
    const result = await post(payload, { origin: 'https://studio.example' })
    expect(provider).toHaveBeenCalledWith(
      'https://api.groq.com/openai/v1/chat/completions',
      expect.objectContaining({ method: 'POST', redirect: 'error' })
    )
    expect(await result.json()).toEqual({
      result: 'Birds are here.',
      model: 'llama-3.3-70b-versatile',
    })
  })

  it.each([400, 401, 429, 500])('redacts upstream error details (%i)', async (status) => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ error: { message: 'private upstream details' } }, { status })
        )
    )
    const result = await post(payload)
    expect(result.ok).toBe(false)
    expect(await result.text()).not.toContain('private upstream details')
  })

  it('rejects incomplete JSON results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          choices: [{ message: { content: 'partial' }, finish_reason: 'length' }],
        })
      )
    )
    expect((await post(payload)).status).toBe(502)
  })

  it('times out even after receiving stream headers', async () => {
    vi.useFakeTimers()
    const cancel = vi.fn()
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response(new ReadableStream({ cancel }), { headers: streamType }))
    )
    const result = await post({ ...payload, stream: true })
    const pending = result.text()
    await vi.advanceTimersByTimeAsync(30_001)
    expect(await pending).toContain('timeout')
    expect(cancel).toHaveBeenCalled()
  })

  it('propagates cancellation and frees concurrency slots after stream closure', async () => {
    const provider = vi.fn(() => new Response(new ReadableStream(), { headers: streamType }))
    vi.stubGlobal('fetch', provider)
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) => post({ ...payload, stream: true }, {}, 'stream' + i))
    )
    expect(responses.every((response) => response.ok)).toBe(true)
    expect((await post(payload)).status).toBe(429)
    await Promise.all(responses.map((response) => response.body?.cancel()))
    const resumed = await post({ ...payload, stream: true })
    expect(resumed.status).toBe(200)
    await resumed.body?.cancel()
  })

  it('preserves split UTF-8 tokens and strips unrelated provider fields during relay', async () => {
    const bytes = new TextEncoder().encode(
      'data: {"internal":"hidden","choices":[{"delta":{"content":"Café"}}]}\r\n\r\ndata: [DONE]'
    )
    const upstream = new ReadableStream({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
        controller.close()
      },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(upstream, { headers: streamType }))
    )
    const relay = await post({ ...payload, stream: true })
    expect(await relay.clone().text()).not.toContain('hidden')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(relay))
    const onChunk = vi.fn()
    const result = await runAiTransform({
      action: 'translate',
      text: 'Coffee',
      onChunk,
      signal: new AbortController().signal,
    })
    expect(result.result).toBe('Café')
    expect(onChunk).toHaveBeenCalledWith('Café')
  })

  it.each([
    '',
    'data: invalid\n',
    'data: {"error":"internal"}\n',
    'data: {"choices":[{"finish_reason":"length"}]}\n',
  ])('never treats partial output as a successful edit (%#)', async (tail) => {
    const data = 'data: {"choices":[{"delta":{"content":"unfinished"}}]}\n\n' + tail
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(data, { headers: streamType })))
    const relay = await post({ ...payload, stream: true })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(relay))
    await expect(
      runAiTransform({
        action: 'expand',
        text: 'Draft',
        onChunk: vi.fn(),
        signal: new AbortController().signal,
      })
    ).rejects.toThrow('Incomplete')
  })
})

it('routes requests through the deployed Web Standard entry point', async () => {
  const response = await endpoint.fetch(new Request(url, { method: 'PUT' }))
  expect(response.status).toBe(405)
  expect(response.headers.get('allow')).toBe('GET, POST')
  expect(response.headers.get('cache-control')).toBe('no-store')
})
