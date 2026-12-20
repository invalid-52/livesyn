import { handleAiRequest } from '../src/api/aiRequest.ts'

export const config = { runtime: 'edge' }

export default function handler(request: Request): Promise<Response> {
  const ip =
    request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-real-ip') || 'unknown'
  return handleAiRequest(request, ip.split(',')[0].trim(), process.env)
}
