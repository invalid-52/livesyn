import { errorResponse, handleAiHttpRequest } from './aiHandler.ts'

const MAX_BODY_BYTES = 128_000

// Apply the same byte limit to both chunked and fixed-length requests before parsing JSON.
async function readJson(request: Request): Promise<{ body: unknown } | Response> {
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) {
    return errorResponse(413, 'Payload too large.')
  }
  const reader = request.body?.getReader()
  if (!reader) return errorResponse(400, 'A JSON body is required.')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let raw = ''
  let bytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => undefined)
        return errorResponse(413, 'Payload too large.')
      }
      raw += decoder.decode(value, { stream: true })
    }
    return { body: JSON.parse(raw + decoder.decode()) }
  } catch {
    return errorResponse(400, 'Invalid JSON request body.')
  } finally {
    reader.releaseLock()
  }
}

export async function handleAiRequest(
  request: Request,
  clientIp: string,
  env: Record<string, string | undefined>
): Promise<Response> {
  let body: unknown
  if (request.method === 'POST') {
    const origin = request.headers.get('origin')
    const site = request.headers.get('sec-fetch-site')
    if ((site && site !== 'same-origin') || (origin && origin !== new URL(request.url).origin)) {
      return errorResponse(403, 'Cross-origin AI requests are disabled.')
    }
    const mediaType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (mediaType !== 'application/json') return errorResponse(415, 'Expected application/json.')
    const result = await readJson(request)
    if (result instanceof Response) return result
    body = result.body
  }
  return handleAiHttpRequest({
    method: request.method,
    body,
    clientIp,
    env,
    signal: request.signal,
  })
}
