import { useEffect, useId, useRef, useState } from 'react'
import { Sparkles, X, RefreshCw, Check, Ban, AlertTriangle } from 'lucide-react'
import type { AiActionType, AiProposalHunk, GlossaryTerm } from '../../shared/types'
import {
  applyAcceptedHunks,
  buildProposalHunks,
  fetchAiStatus,
  runAiTransform,
  type AiServerStatus,
} from './aiClient'

interface SynapseAiPanelProps {
  markdown: string
  selectedText: string
  selectionRange: { from: number; to: number }
  glossary: GlossaryTerm[]
  onApplyDocumentChange: (nextMarkdown: string, label: string) => void
  onReplaceSelection: (from: number, to: number, nextText: string) => void
  onNotify: (msg: string) => void
}

const AI_ACTIONS: Array<{ id: AiActionType; label: string }> = [
  { id: 'improve_clarity', label: 'Improve clarity' },
  { id: 'fix_grammar', label: 'Fix grammar' },
  { id: 'adjust_tone', label: 'Adjust tone' },
  { id: 'summarize', label: 'Summarize' },
  { id: 'expand', label: 'Expand' },
  { id: 'translate', label: 'Translate' },
  { id: 'notes_to_structure', label: 'Notes → structure' },
  { id: 'generate_readme', label: 'Generate README' },
  { id: 'create_mermaid', label: 'Create Mermaid draft' },
  { id: 'generate_table', label: 'Generate table' },
  { id: 'custom', label: 'Custom instruction' },
]

export function SynapseAiPanel({
  markdown,
  selectedText,
  selectionRange,
  glossary,
  onApplyDocumentChange,
  onReplaceSelection,
  onNotify,
}: SynapseAiPanelProps) {
  const id = useId()
  const [status, setStatus] = useState<AiServerStatus | null>(null)
  const [action, setAction] = useState<AiActionType>('improve_clarity')
  const [tone, setTone] = useState('clear editorial')
  const [language, setLanguage] = useState('Spanish')
  const [customInstruction, setCustomInstruction] = useState('')
  const [scope, setScope] = useState<'selection' | 'document'>(
    selectedText ? 'selection' : 'document'
  )
  const [consent, setConsent] = useState<{
    text: string
    document: string
    selection: { from: number; to: number } | null
    protectedTerms: string[]
  } | null>(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [streamingText, setStreamingText] = useState('')
  const [proposal, setProposal] = useState<{
    action: AiActionType
    baseText: string
    baseDocSnapshot: string
    selectionSnapshot: { from: number; to: number } | null
    proposedText: string
    hunks: AiProposalHunk[]
  } | null>(null)

  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const statusRequest = new AbortController()
    const timer = window.setTimeout(() => statusRequest.abort(), 10_000)
    void fetchAiStatus(statusRequest.signal).then((next) => {
      window.clearTimeout(timer)
      setStatus(next)
    })
    return () => {
      window.clearTimeout(timer)
      statusRequest.abort()
      abortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (selectedText) setScope('selection')
  }, [selectedText])

  const targetText = scope === 'selection' ? selectedText : markdown
  const controlsLocked = !status?.configured || loading || Boolean(consent)
  const staleConsent =
    consent &&
    (consent.document !== markdown ||
      consent.text !== targetText ||
      (consent.selection &&
        (consent.selection.from !== selectionRange.from ||
          consent.selection.to !== selectionRange.to)))

  const handleStart = () => {
    if (controlsLocked) return
    if (!targetText.trim()) {
      setError('There is no text to process.')
      return
    }
    if (targetText.length > status.maxInputChars) {
      setError(`Please select up to ${status.maxInputChars} characters.`)
      return
    }
    if (action === 'custom' && !customInstruction.trim()) {
      setError('Add a custom instruction first.')
      return
    }
    if (
      scope === 'selection' &&
      markdown.slice(selectionRange.from, selectionRange.to) !== selectedText
    ) {
      setError('Select the passage again before running AI.')
      return
    }
    const lowercaseText = targetText.toLowerCase()
    const protectedTerms = glossary
      .filter(
        ({ protected: isProtected, caseSensitive, term }) =>
          isProtected &&
          term.trim() &&
          term.length <= 80 &&
          (caseSensitive ? targetText.includes(term) : lowercaseText.includes(term.toLowerCase()))
      )
      .map(({ term }) => term)
      .slice(0, 50)
    setError(null)
    setConsent({
      text: targetText,
      document: markdown,
      selection: scope === 'selection' ? { ...selectionRange } : null,
      protectedTerms,
    })
  }

  const executeAi = async () => {
    if (!consent || staleConsent || abortRef.current) return
    setConsent(null)
    setError(null)
    setProposal(null)
    setStreamingText('')
    setLoading(true)

    const controller = new AbortController()
    abortRef.current = controller
    const {
      text: baseText,
      document: baseDocSnapshot,
      selection: selectionSnapshot,
      protectedTerms,
    } = consent

    try {
      const { result } = await runAiTransform({
        action,
        text: baseText,
        instruction: action === 'custom' ? customInstruction : undefined,
        targetLanguage: action === 'translate' ? language : undefined,
        tone: action === 'adjust_tone' ? tone : undefined,
        protectedTerms,
        signal: controller.signal,
        onChunk: (partial) => setStreamingText(partial),
      })

      const finalText = result
      if (!finalText.trim()) {
        setError('Provider returned an empty response.')
      } else {
        const hunks = buildProposalHunks(baseText, finalText)
        setProposal({
          action,
          baseText,
          baseDocSnapshot,
          selectionSnapshot,
          proposedText: finalText,
          hunks,
        })
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setError('AI request cancelled.')
      } else {
        setError(err instanceof Error ? err.message : 'AI request failed.')
      }
    } finally {
      setLoading(false)
      abortRef.current = null
    }
  }

  const isStale = proposal ? proposal.baseDocSnapshot !== markdown : false

  const toggleHunk = (id: string, nextStatus: 'accepted' | 'rejected') => {
    if (!proposal) return
    setProposal({
      ...proposal,
      hunks: proposal.hunks.map((h) => (h.id === id ? { ...h, status: nextStatus } : h)),
    })
  }

  const handleApplyProposal = (acceptAll: boolean) => {
    if (!proposal) return
    if (isStale) {
      onNotify('Document changed since AI proposal was generated. Review or re-run.')
      return
    }
    const finalHunks = acceptAll
      ? proposal.hunks.map((h) => ({ ...h, status: 'accepted' as const }))
      : proposal.hunks
    const merged = applyAcceptedHunks(proposal.baseText, proposal.proposedText, finalHunks)

    if (proposal.selectionSnapshot) {
      onReplaceSelection(proposal.selectionSnapshot.from, proposal.selectionSnapshot.to, merged)
    } else {
      onApplyDocumentChange(merged, `Applied Synapse AI (${proposal.action.replaceAll('_', ' ')})`)
    }
    setProposal(null)
    setStreamingText('')
  }

  return (
    <div className="ls-panel-stack">
      <div className="ls-ai-disclosure">
        <Sparkles size={14} className="ls-violet" />
        <div>
          <strong>Synapse AI</strong> is optional, external, and potentially metered.
          <div className="ls-help-text">
            {status === null
              ? 'Checking server configuration...'
              : status.configured
                ? `Ready · ${status.providerHost === 'api.groq.com' ? 'Groq' : status.providerHost}`
                : 'AI unavailable. Editing and exports still work locally.'}
          </div>
        </div>
      </div>

      <div className="ls-field">
        <label htmlFor={`${id}-action`}>Action</label>
        <select
          id={`${id}-action`}
          value={action}
          onChange={(e) => setAction(e.target.value as AiActionType)}
          disabled={controlsLocked}
        >
          {AI_ACTIONS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
      </div>

      {action === 'adjust_tone' && (
        <div className="ls-field">
          <label htmlFor={`${id}-tone`}>Target tone</label>
          <input
            id={`${id}-tone`}
            maxLength={40}
            disabled={controlsLocked}
            type="text"
            value={tone}
            onChange={(e) => setTone(e.target.value)}
            placeholder="e.g. concise technical, warm editorial"
          />
        </div>
      )}

      {action === 'translate' && (
        <div className="ls-field">
          <label htmlFor={`${id}-lang`}>Target language</label>
          <input
            id={`${id}-lang`}
            maxLength={60}
            disabled={controlsLocked}
            type="text"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            placeholder="e.g. French, Japanese, German"
          />
        </div>
      )}

      {action === 'custom' && (
        <div className="ls-field">
          <label htmlFor={`${id}-custom`}>Instruction</label>
          <textarea
            id={`${id}-custom`}
            maxLength={1000}
            disabled={controlsLocked}
            rows={2}
            value={customInstruction}
            onChange={(e) => setCustomInstruction(e.target.value)}
            placeholder="Describe how to transform the text..."
          />
        </div>
      )}

      <div className="ls-field">
        <label id={`${id}-context`}>Context sent to provider</label>
        <div className="ls-toggle-row" role="radiogroup" aria-labelledby={`${id}-context`}>
          <label className="ls-checkbox">
            <input
              type="radio"
              name={`${id}-scope`}
              checked={scope === 'selection'}
              disabled={!selectedText || controlsLocked}
              onChange={() => setScope('selection')}
            />
            <span>Selection ({selectedText.length} chars)</span>
          </label>
          <label className="ls-checkbox">
            <input
              type="radio"
              name={`${id}-scope`}
              disabled={controlsLocked}
              checked={scope === 'document'}
              onChange={() => setScope('document')}
            />
            <span>Current doc ({markdown.length} chars)</span>
          </label>
        </div>
      </div>

      <div className="ls-inline-row">
        {!loading ? (
          <button
            type="button"
            className="ls-btn-primary ls-btn-sm"
            disabled={controlsLocked || !targetText.trim()}
            onClick={handleStart}
          >
            <Sparkles size={14} /> Run Synapse AI
          </button>
        ) : (
          <button
            type="button"
            className="ls-btn-secondary ls-btn-sm"
            onClick={() => abortRef.current?.abort()}
          >
            <X size={14} /> Cancel stream
          </button>
        )}
        {error && !loading && (
          <button type="button" className="ls-btn-ghost ls-btn-sm" onClick={handleStart}>
            <RefreshCw size={13} /> Retry
          </button>
        )}
      </div>

      {consent && (
        <div className="ls-consent-card" role="region" aria-label="AI transmission consent">
          <p className="ls-consent-title">Confirm external transmission</p>
          <p className="ls-help-text">
            Send {consent.selection ? 'this selection' : 'the current document'} (
            {consent.text.length} characters) and the chosen instructions to{' '}
            <code>{status?.providerHost}</code> via LiveSyn.
          </p>
          {consent.protectedTerms.length > 0 && (
            <p className="ls-help-text">
              Included glossary terms — {consent.protectedTerms.join(', ')}
            </p>
          )}
          <pre className="ls-consent-preview">{consent.text}</pre>
          {staleConsent && (
            <p role="alert">The context changed. Cancel and review the new text first.</p>
          )}
          <div className="ls-inline-row">
            <button
              type="button"
              className="ls-btn-primary ls-btn-sm"
              onClick={executeAi}
              disabled={Boolean(staleConsent)}
            >
              Send &amp; Review
            </button>
            <button
              type="button"
              className="ls-btn-ghost ls-btn-sm"
              onClick={() => setConsent(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="ls-error-banner" role="alert">
          <AlertTriangle size={14} />
          <span>{error}</span>
        </div>
      )}

      {loading && (
        <div className="ls-streaming-box">
          <div className="ls-help-text" role="status">
            Streaming proposal…
          </div>
          {streamingText && <pre className="ls-stream-pre">{streamingText}</pre>}
        </div>
      )}

      {proposal && (
        <div className="ls-proposal-review" role="region" aria-label="AI proposal review">
          <div className="ls-proposal-header">
            <strong>
              Review Proposal ({proposal.hunks.length} hunk{proposal.hunks.length === 1 ? '' : 's'})
            </strong>
            <span className="ls-help-text">No edits applied yet.</span>
          </div>

          {isStale && (
            <div className="ls-error-banner" role="alert">
              <AlertTriangle size={14} />
              <span>
                Document was edited after this proposal. Re-run AI to avoid overwriting changes.
              </span>
            </div>
          )}

          {proposal.hunks.length === 0 ? (
            <p className="ls-help-text">No differences detected.</p>
          ) : (
            <div className="ls-hunk-list">
              {proposal.hunks.map((h) => (
                <div key={h.id} className={`ls-hunk-card ls-hunk-${h.status}`}>
                  <div className="ls-hunk-cols">
                    <div className="ls-hunk-col">
                      <span className="ls-diff-head-orig">Original (−)</span>
                      <pre className="ls-diff-del-block">{h.original || '∅'}</pre>
                    </div>
                    <div className="ls-hunk-col">
                      <span className="ls-diff-head-prop">Suggested (+)</span>
                      <pre className="ls-diff-add-block">{h.proposed || '∅'}</pre>
                    </div>
                  </div>
                  <div className="ls-inline-row" style={{ marginTop: 6 }}>
                    <button
                      type="button"
                      className={`ls-btn-xs ${h.status === 'accepted' ? 'ls-btn-primary' : 'ls-btn-secondary'}`}
                      onClick={() => toggleHunk(h.id, 'accepted')}
                    >
                      <Check size={12} /> Accept
                    </button>
                    <button
                      type="button"
                      className={`ls-btn-xs ${h.status === 'rejected' ? 'ls-btn-danger' : 'ls-btn-ghost'}`}
                      onClick={() => toggleHunk(h.id, 'rejected')}
                    >
                      <Ban size={12} /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="ls-inline-row" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="ls-btn-primary ls-btn-sm"
              disabled={isStale || proposal.hunks.length === 0}
              onClick={() => handleApplyProposal(true)}
            >
              Accept All
            </button>
            <button
              type="button"
              className="ls-btn-secondary ls-btn-sm"
              disabled={isStale || !proposal.hunks.some((h) => h.status === 'accepted')}
              onClick={() => handleApplyProposal(false)}
            >
              Apply Accepted
            </button>
            <button
              type="button"
              className="ls-btn-ghost ls-btn-sm"
              onClick={() => setProposal(null)}
            >
              Discard
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
