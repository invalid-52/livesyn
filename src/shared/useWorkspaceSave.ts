import { useCallback, useEffect, useRef, useState } from 'react'
import { createRevisionSnapshot, saveDocumentToDb } from '../features/documents/storage'
import type { DocumentRecord, RevisionSnapshot } from './types'

type SnapshotReason = RevisionSnapshot['reason']
type PendingSave = { document: DocumentRecord; timer: number }

export function useWorkspaceSave(activeId: string | undefined, notify: (message: string) => void) {
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const [revisionVersion, setRevisionVersion] = useState(0)
  const pending = useRef<PendingSave | null>(null)
  const writes = useRef(new Map<string, Promise<boolean>>())
  const failed = useRef(new Set<string>())

  const markStorageError = useCallback(() => {
    failed.current.add('preferences')
    setSaveState('error')
  }, [])

  const saveNow = useCallback(
    (document: DocumentRecord, reason?: SnapshotReason, before?: DocumentRecord) => {
      const id = document.id
      if (pending.current?.document.id === id) {
        window.clearTimeout(pending.current.timer)
        pending.current = null
      }
      setSaveState('saving')

      // Serialize writes per document so a slow snapshot cannot overwrite a later edit.
      const previous = writes.current.get(id)
      const operation = (async () => {
        if (previous) await previous
        try {
          if (before) await createRevisionSnapshot(before, 'autosave')
          await saveDocumentToDb(document)
          if (reason) await createRevisionSnapshot(document, reason)
          if (before || reason) setRevisionVersion((v) => v + 1)
          failed.current.delete(id)
          return true
        } catch {
          failed.current.add(id)
          notify('Local save failed. Download a copy from Export before closing.')
          return false
        }
      })()
      writes.current.set(id, operation)
      void operation.then(() => {
        if (writes.current.get(id) === operation) writes.current.delete(id)
        if (!writes.current.size && !pending.current) {
          setSaveState(failed.current.size ? 'error' : 'saved')
        }
      })
      return operation
    },
    [notify]
  )

  const flush = useCallback(async () => {
    if (pending.current) void saveNow(pending.current.document)
    await Promise.all(writes.current.values())
    return failed.current.size === 0
  }, [saveNow])

  const autosave = useCallback(
    (document: DocumentRecord) => {
      if (pending.current) {
        if (pending.current.document.id !== document.id) void flush()
        else window.clearTimeout(pending.current.timer)
      }
      setSaveState('saving')
      pending.current = {
        document,
        timer: window.setTimeout(() => void saveNow(document), 280),
      }
    },
    [flush, saveNow]
  )

  useEffect(() => {
    const onHide = () => {
      void flush()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onHide()
    }
    window.addEventListener('pagehide', onHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onHide)
      document.removeEventListener('visibilitychange', onVisibility)
      onHide()
    }
  }, [activeId, flush])

  return { saveState, revisionVersion, autosave, saveNow, flush, markStorageError }
}
