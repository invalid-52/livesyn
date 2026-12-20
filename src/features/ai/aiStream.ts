const MAX_STREAM_BYTES = 2_000_000
export const MAX_OUTPUT_CHARS = 64_000
const INCOMPLETE = 'Incomplete AI response. Try a shorter selection.'

// Both sides expect OpenAI-compatible SSE. A partial result must never become an edit.
export async function* readAiStream(stream: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = stream.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const cancel = () => {
    void reader.cancel().catch(() => undefined)
  }
  signal.addEventListener('abort', cancel, { once: true })
  let bytes = 0
  let outputLength = 0
  let pending = ''
  try {
    if (signal.aborted) throw signal.reason
    while (true) {
      const { value, done } = await reader.read()
      if (signal.aborted) throw signal.reason
      bytes += value?.byteLength || 0
      if (bytes > MAX_STREAM_BYTES) throw new Error(INCOMPLETE)
      pending += decoder.decode(value, { stream: !done })
      const lines = pending.split('\n')
      pending = done ? '' : lines.pop() || ''
      for (const line of lines) {
        if (!line.startsWith('data:')) continue
        const data = line.slice(5).trim()
        if (data === '[DONE]') {
          if (!outputLength) throw new Error('AI returned an empty response.')
          return
        }
        let event
        try {
          event = JSON.parse(data)
        } catch {
          throw new Error(INCOMPLETE)
        }
        if (event?.error === 'timeout') throw new Error('AI request timed out.')
        if (event?.error || !Array.isArray(event?.choices)) throw new Error(INCOMPLETE)
        const choice = event.choices[0]
        if (choice?.finish_reason && choice.finish_reason !== 'stop') throw new Error(INCOMPLETE)
        const delta = choice?.delta?.content
        if (delta == null || delta === '') continue
        if (typeof delta !== 'string') throw new Error(INCOMPLETE)
        outputLength += delta.length
        if (outputLength > MAX_OUTPUT_CHARS) throw new Error(INCOMPLETE)
        yield delta
      }
      if (done) throw new Error(INCOMPLETE)
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
    reader.releaseLock()
  }
}
