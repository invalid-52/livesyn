import { Readable, Writable } from 'node:stream'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Connect } from 'vite'
import { handleAiRequest } from './src/api/aiRequest.ts'

function aiMiddleware(env: Record<string, string | undefined>): Connect.NextHandleFunction {
  return async (req, res, next) => {
    if (req.url?.split('?')[0] !== '/api/ai') return next()
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    try {
      const headers = new Headers()
      for (const name of ['origin', 'sec-fetch-site', 'content-type', 'content-length']) {
        const value = req.headers[name]
        if (typeof value === 'string') headers.set(name, value)
      }
      const init: RequestInit & { duplex: 'half' } = {
        method: req.method,
        headers,
        body:
          req.method === 'POST' ? (Readable.toWeb(req) as ReadableStream<Uint8Array>) : undefined,
        duplex: 'half',
        signal: controller.signal,
      }
      const request = new Request(`http://${req.headers.host || 'localhost'}/api/ai`, init)
      const response = await handleAiRequest(request, req.socket.remoteAddress || 'unknown', env)
      res.statusCode = response.status
      response.headers.forEach((value, key) => res.setHeader(key, value))
      if (response.body) await response.body.pipeTo(Writable.toWeb(res))
      else res.end()
    } catch {
      if (!res.headersSent && !res.destroyed) {
        res.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify({ error: 'Local AI service unavailable.' }))
      } else res.destroy()
    }
  }
}

export default defineConfig(({ mode }) => {
  const api = aiMiddleware(loadEnv(mode, process.cwd(), ['AI_', 'GROQ_']))
  return {
    // No application environment variables belong in the browser bundle.
    envPrefix: [],
    build: { sourcemap: false, cssCodeSplit: true },
    plugins: [
      react(),
      {
        name: 'livesyn-local-ai-api',
        configureServer(server) {
          server.middlewares.use(api)
        },
        configurePreviewServer(server) {
          server.middlewares.use(api)
        },
      },
    ],
    test: {
      include: ['src/**/*.test.{ts,tsx}'],
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
    },
  }
})
