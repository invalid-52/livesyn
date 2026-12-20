import { describe, it, expect } from 'vitest'
import { getAiEnvConfig, handleAiHttpRequest, validateAiPayload } from '../api/aiHandler'
import { applyAcceptedHunks, buildProposalHunks } from '../features/ai/aiClient'
import { buildStandaloneHtml, exportAsDocx } from '../features/export/exportEngine'
import { BUILTIN_THEMES } from '../themes/presets'

describe('Synapse AI Handler & Universal Export', () => {
  it('reports unconfigured when AI_API_KEY is missing and blocks non-allowlisted hosts', async () => {
    const cfg = getAiEnvConfig({ AI_API_KEY: '', AI_BASE_URL: 'https://evil.attacker.com/v1' })
    expect(cfg.configured).toBe(false)
    expect(cfg.validHost).toBeNull()

    const res = await handleAiHttpRequest({
      method: 'POST',
      clientIp: '127.0.0.1',
      body: { action: 'improve_clarity', text: 'Hello' },
      env: {},
    })
    expect(res.status).toBe(503)
  })

  it('validates AI action schema and input bounds', () => {
    const badAction = validateAiPayload({ action: 'exec_shell', text: 'hi' }, 24000)
    expect(badAction.ok).toBe(false)

    const tooBig = validateAiPayload({ action: 'summarize', text: 'x'.repeat(300) }, 100)
    expect(tooBig.ok).toBe(false)
    if (!tooBig.ok) expect(tooBig.status).toBe(413)
  })

  it('builds diff hunks and applies only accepted hunks', () => {
    const orig = 'Line one.\nLine two.\nLine three.\n'
    const prop = 'Line 1.\nLine two.\nLine 3.\n'
    const hunks = buildProposalHunks(orig, prop)
    expect(hunks).toHaveLength(2)

    hunks[0].status = 'accepted'
    hunks[1].status = 'rejected'
    const merged = applyAcceptedHunks(orig, prop, hunks)
    expect(merged).toBe('Line 1.\nLine two.\nLine three.\n')
  })

  it('generates sanitized standalone HTML and structured DOCX blob', async () => {
    const md =
      '# Report\n\n<script>alert(1)</script>\n\n- Item one\n\n| K | V |\n|---|---|\n| a | b |\n'
    const html = buildStandaloneHtml('Report', md, BUILTIN_THEMES[0])
    expect(html).toContain('<!DOCTYPE html>')
    expect(html).not.toContain('<script>alert(1)</script>')

    const docxBlob = await exportAsDocx('Report', md)
    expect(docxBlob.size).toBeGreaterThan(1000)
  })
})
