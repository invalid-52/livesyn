import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearAllLocalData,
  createRevisionSnapshot,
  deleteDocumentFromDb,
  exportWorkspaceBackup,
  importWorkspaceBackup,
  listRevisionsForDoc,
  loadInitialWorkspace,
  restoreDeletedDocument,
  saveDocumentToDb,
  savePreferencesToDb,
} from '../features/documents/storage'

describe('Local workspace', () => {
  beforeEach(clearAllLocalData)

  it('persists the active document, deduplicates snapshots and retains 30 revisions', async () => {
    const { documents, preferences } = await loadInitialWorkspace()
    const doc = { ...documents[0], id: 'doc2', content: 'Changed' }
    await saveDocumentToDb(doc)
    await savePreferencesToDb({ ...preferences, activeDocId: doc.id })
    expect((await loadInitialWorkspace()).preferences.activeDocId).toBe(doc.id)
    const first = await createRevisionSnapshot(doc, 'manual')
    expect(await createRevisionSnapshot(doc, 'manual')).toEqual(first)
    await Promise.all(
      Array.from({ length: 31 }, (_, i) =>
        createRevisionSnapshot({ ...doc, content: 'Version ' + i }, 'manual')
      )
    )
    const snapshots = await listRevisionsForDoc(doc.id)
    expect(snapshots).toHaveLength(30)
    expect(snapshots[0].content).toBe('Version 30')
    expect(snapshots.at(-1)?.content).toBe('Version 1')
  })

  it('restores the full revision history on undo after deletion', async () => {
    const {
      documents: [doc],
    } = await loadInitialWorkspace()
    const snap = await createRevisionSnapshot(doc, 'manual')
    const removed = await deleteDocumentFromDb(doc.id)
    expect(await listRevisionsForDoc(doc.id)).toEqual([])
    await restoreDeletedDocument(doc, removed)
    expect(await listRevisionsForDoc(doc.id)).toEqual([snap])
  })

  it('merges backed up documents and revisions without replacing a newer local copy or granting network consent', async () => {
    const {
      documents: [doc],
      preferences,
    } = await loadInitialWorkspace()
    await savePreferencesToDb({ ...preferences, allowRemoteImages: true, appTheme: 'dark' })
    const snap = await createRevisionSnapshot(doc, 'manual')
    const backup = await exportWorkspaceBackup()
    await savePreferencesToDb(preferences)
    await saveDocumentToDb({ ...doc, content: 'Newer text' })
    expect(await importWorkspaceBackup(backup)).toEqual({ count: 1 })
    const restored = await loadInitialWorkspace()
    expect(restored.documents).toHaveLength(2)
    expect(restored.documents.find((item) => item.id === doc.id)?.content).toBe('Newer text')
    const copyId = restored.preferences.activeDocId
    expect(copyId).not.toBe(doc.id)
    expect((await listRevisionsForDoc(copyId))[0].content).toBe(snap.content)
    expect(restored.preferences).toMatchObject({ allowRemoteImages: false, appTheme: 'dark' })
  })

  it('rejects invalid backups before applying any writes', async () => {
    const {
      documents: [doc],
    } = await loadInitialWorkspace()
    const bundle = {
      version: 1,
      documents: [{ ...doc, id: 'imported' }, { title: 'Missing content' }],
    }
    await expect(importWorkspaceBackup(JSON.stringify(bundle))).rejects.toThrow()
    expect((await loadInitialWorkspace()).documents).toEqual([doc])
  })

  it('accepts legacy backups and validates stored themes and glossary fields', async () => {
    const bundle = {
      version: 1,
      documents: [{ id: 'imported', title: 'Notes', content: 'Original', themeId: 'stored' }],
      preferences: {
        customThemes: [
          {
            id: 'stored',
            name: 'Stored',
            accentColor: '</style><script>bad()</script>',
            lineHeight: -99,
          },
        ],
        glossary: [{}, null],
        transformRules: 'invalid',
      },
    }
    await importWorkspaceBackup(JSON.stringify(bundle))
    const { preferences } = await loadInitialWorkspace()
    expect(preferences.customThemes[0].accentColor).toMatch(/^#[0-9a-f]{6}$/i)
    expect(preferences.customThemes[0].lineHeight).toBeGreaterThan(0)
    expect(preferences.glossary).toEqual([])
    expect(preferences.transformRules).toEqual([])
  })
})
