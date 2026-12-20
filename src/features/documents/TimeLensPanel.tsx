import { useMemo, useState } from 'react'
import { diffLines } from 'diff'
import { History, RotateCcw, AlertCircle, CheckCircle2 } from 'lucide-react'
import type { DocumentDiagnostic, DocumentStats, RevisionSnapshot } from '../../shared/types'

interface TimeLensPanelProps {
  currentContent: string
  revisions: RevisionSnapshot[]
  onSaveSnapshot: () => void
  onRestoreRevision: (rev: RevisionSnapshot) => void
}

export function TimeLensPanel({
  currentContent,
  revisions,
  onSaveSnapshot,
  onRestoreRevision,
}: TimeLensPanelProps) {
  const [selectedRevId, setSelectedRevId] = useState<string | null>(revisions[0]?.id ?? null)
  const selectedRev = revisions.find((r) => r.id === selectedRevId) || revisions[0] || null

  const diffParts = useMemo(() => {
    if (!selectedRev) return []
    return diffLines(selectedRev.content, currentContent, { timeout: 120, maxEditLength: 5000 })
  }, [selectedRev, currentContent])

  return (
    <div className="ls-panel-stack">
      <div className="ls-inline-row" style={{ justifyContent: 'space-between' }}>
        <span className="ls-help-text">{revisions.length} local snapshot(s)</span>
        <button type="button" className="ls-btn-primary ls-btn-sm" onClick={onSaveSnapshot}>
          <History size={13} /> Save Snapshot
        </button>
      </div>

      {revisions.length === 0 ? (
        <p className="ls-help-text">
          Snapshots are created on save (Ctrl/Cmd+S), AI approval and revision restore.
        </p>
      ) : (
        <ul className="ls-rev-list">
          {revisions.map((rev) => (
            <li key={rev.id}>
              <button
                type="button"
                className={`ls-rev-item ${selectedRev?.id === rev.id ? 'active' : ''}`}
                onClick={() => setSelectedRevId(rev.id)}
              >
                <div>
                  <strong>
                    {new Date(rev.createdAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </strong>
                  <span className="ls-badge" style={{ marginLeft: 6 }}>
                    {rev.reason}
                  </span>
                </div>
                <span className="ls-help-text">{rev.content.length} chars</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selectedRev && (
        <div className="ls-diff-viewer">
          <div
            className="ls-inline-row"
            style={{ justifyContent: 'space-between', marginBottom: 6 }}
          >
            <span className="ls-section-title" style={{ margin: 0 }}>
              Diff vs Current
            </span>
            <button
              type="button"
              className="ls-btn-secondary ls-btn-xs"
              onClick={() => onRestoreRevision(selectedRev)}
            >
              <RotateCcw size={12} /> Restore as Revision
            </button>
          </div>
          <pre className="ls-diff-pre">
            {!diffParts && 'These revisions are too different to compare quickly.'}
            {diffParts?.map((part, i) => (
              <span
                key={i}
                className={part.added ? 'ls-diff-add' : part.removed ? 'ls-diff-del' : ''}
              >
                {part.value}
              </span>
            ))}
          </pre>
        </div>
      )}
    </div>
  )
}

export function DocumentIntelPanel({
  stats,
  diagnostics,
  onJumpToLine,
}: {
  stats: DocumentStats
  diagnostics: DocumentDiagnostic[]
  onJumpToLine: (line: number) => void
}) {
  return (
    <div className="ls-panel-stack">
      <div className="ls-stat-grid">
        <div className="ls-stat-card">
          <span className="ls-stat-label">Words</span>
          <strong className="ls-stat-val">{stats.words}</strong>
        </div>
        <div className="ls-stat-card">
          <span className="ls-stat-label">Reading time</span>
          <strong className="ls-stat-val">{stats.readingTimeMinutes} min</strong>
        </div>
        <div className="ls-stat-card">
          <span className="ls-stat-label">Lines</span>
          <strong className="ls-stat-val">{stats.lines}</strong>
        </div>
        <div className="ls-stat-card">
          <span className="ls-stat-label">Readability</span>
          <strong className="ls-stat-val">
            {stats.readabilityScore !== null
              ? `${stats.readabilityScore} · ${stats.readabilityLabel}`
              : 'N/A'}
          </strong>
        </div>
      </div>
      <p className="ls-help-text">
        Readability uses an English Flesch-style syllable heuristic (~220 wpm) and is approximate
        for code-heavy or non-English documents.
      </p>

      <div className="ls-divider" />

      <h3 className="ls-section-title">Document Diagnostics ({diagnostics.length})</h3>
      {diagnostics.length === 0 ? (
        <div className="ls-ok-banner">
          <CheckCircle2 size={14} />
          <span>No broken anchors, duplicate headings, or missing alt text detected.</span>
        </div>
      ) : (
        <ul className="ls-diag-list">
          {diagnostics.map((d) => (
            <li key={d.id} className={`ls-diag-item ls-diag-${d.severity}`}>
              <AlertCircle size={14} />
              <div style={{ flex: 1 }}>
                <span>{d.message}</span>
              </div>
              {d.line && (
                <button
                  type="button"
                  className="ls-btn-ghost ls-btn-xs"
                  onClick={() => onJumpToLine(d.line!)}
                >
                  L{d.line}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
