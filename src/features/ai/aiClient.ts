import { diffLines } from 'diff'
import type { AiActionType, AiProposalHunk } from '../../shared/types'
import { MAX_OUTPUT_CHARS, readAiStream } from './aiStream'

export interface AiServerStatus {
  configured: boolean
  model: string | null
  providerHost: string | null
  maxInputChars: number
}

const unavailable: AiServerStatus = {
  configured: false,
  model: null,
  providerHost: null,
  maxInputChars: 24000,
}

export async function fetchAiStatus(signal?: AbortSignal): Promise<AiServerStatus> {
  try {
    const res = await fetch('/api/ai', { signal, redirect: 'error' })
    if (!res.ok) return unavailable
    const data = await res.json()
    if (
      data?.configured !== true ||
      typeof data.model !== 'string' ||
      typeof data.providerHost !== 'string' ||
      !Number.isInteger(data.maxInputChars)
    )
      return unavailable
    return data
  } catch {
    return unavailable
  }
}

export async function runAiTransform(params: {
  action: AiActionType
  text: string
  instruction?: string
  targetLanguage?: string
  tone?: string
  protectedTerms?: string[]
  signal: AbortSignal
  onChunk: (partial: string) => void
}): Promise<{ result: string; model?: string }> {
  const { signal, onChunk, ...payload } = params
  const res = await fetch('/api/ai', {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, stream: true }),
  })

  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new Error(
      typeof data?.error === 'string' ? data.error : `AI request failed (${res.status}).`
    )
  }

  if (res.headers.get('content-type')?.includes('text/event-stream') && res.body) {
    let accumulated = ''
    for await (const delta of readAiStream(res.body, signal)) {
      accumulated += delta
      onChunk(accumulated)
    }
    return { result: accumulated }
  }

  const data = await res.json().catch(() => null)
  if (
    typeof data?.result !== 'string' ||
    !data.result.trim() ||
    data.result.length > MAX_OUTPUT_CHARS
  ) {
    throw new Error('Invalid AI response. Try again later.')
  }
  onChunk(data.result)
  return { result: data.result, model: data.model }
}

interface ProposalSection {
  original: string
  proposed?: string
}

function proposalSections(original: string, proposed: string): ProposalSection[] {
  // Bound the comparison cost for large rewrites and offer one whole-text change instead.
  const changes = diffLines(original, proposed, { maxEditLength: 500 })
  if (!changes) return [{ original, proposed }]

  const sections: ProposalSection[] = []
  for (let i = 0; i < changes.length; i += 1) {
    const part = changes[i]
    if (part.removed) {
      const replacement = changes[i + 1]?.added ? changes[++i].value : ''
      sections.push({ original: part.value, proposed: replacement })
    } else if (part.added) {
      sections.push({ original: '', proposed: part.value })
    } else {
      sections.push({ original: part.value })
    }
  }
  return sections
}

export function buildProposalHunks(original: string, proposed: string): AiProposalHunk[] {
  const hunks: AiProposalHunk[] = []
  for (const section of proposalSections(original, proposed)) {
    if (section.proposed === undefined) continue
    hunks.push({
      id: `hunk-${hunks.length + 1}`,
      original: section.original,
      proposed: section.proposed,
      status: 'pending',
    })
  }
  return hunks
}

export function applyAcceptedHunks(
  original: string,
  proposed: string,
  hunks: AiProposalHunk[]
): string {
  let hunkIndex = 0
  return proposalSections(original, proposed)
    .map((section) => {
      if (section.proposed === undefined) return section.original
      return hunks[hunkIndex++]?.status === 'accepted' ? section.proposed : section.original
    })
    .join('')
}
