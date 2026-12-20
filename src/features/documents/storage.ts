import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { AppPreferences, DocumentRecord, RevisionSnapshot } from '../../shared/types'
import { SAMPLE_DOCUMENT } from '../../shared/sampleDocuments'
import { BUILTIN_THEMES, validateThemeJson } from '../../themes/presets'

interface LiveSynDB extends DBSchema {
  documents: {
    key: string
    value: DocumentRecord
    indexes: { 'by-updated': number }
  }
  revisions: {
    key: string
    value: RevisionSnapshot
    indexes: { 'by-doc': string }
  }
  preferences: {
    key: string
    value: AppPreferences
  }
}

const DB_NAME = 'livesyn-studio-db'
const DB_VERSION = 1
const MAX_REVISIONS_PER_DOC = 30
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024

export const DEFAULT_PREFERENCES: AppPreferences = {
  appTheme: 'light',
  lineNumbers: true,
  wordWrap: true,
  scrollSync: true,
  allowRemoteImages: false,
  hasSeenHero: false,
  activeDocId: 'doc-welcome',
  customThemes: [],
  glossary: [],
  transformRules: [],
}

let dbPromise: Promise<IDBPDatabase<LiveSynDB>> | null = null

function getDb(): Promise<IDBPDatabase<LiveSynDB>> {
  if (!dbPromise) {
    dbPromise = openDB<LiveSynDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('documents')) {
          const docStore = db.createObjectStore('documents', { keyPath: 'id' })
          docStore.createIndex('by-updated', 'updatedAt')
        }
        if (!db.objectStoreNames.contains('revisions')) {
          const revStore = db.createObjectStore('revisions', { keyPath: 'id' })
          revStore.createIndex('by-doc', 'documentId')
        }
        if (!db.objectStoreNames.contains('preferences')) {
          db.createObjectStore('preferences')
        }
      },
    })
  }
  return dbPromise
}

export async function loadInitialWorkspace(): Promise<{
  documents: DocumentRecord[]
  preferences: AppPreferences
}> {
  const db = await getDb()
  let docs = await db.getAll('documents')
  if (docs.length === 0) {
    const now = Date.now()
    const welcomeDoc: DocumentRecord = {
      id: 'doc-welcome',
      title: 'Untitled.md',
      content: SAMPLE_DOCUMENT,
      themeId: 'editorial',
      createdAt: now,
      updatedAt: now,
      isSample: true,
    }
    await db.put('documents', welcomeDoc)
    docs = [welcomeDoc]
  }
  docs.sort((a, b) => b.updatedAt - a.updatedAt)

  const savedPrefs = await db.get('preferences', 'user')
  const preferences = readPreferences(savedPrefs)
  if (!docs.some((d) => d.id === preferences.activeDocId)) {
    preferences.activeDocId = docs[0].id
  }

  return { documents: docs, preferences }
}

export async function saveDocumentToDb(doc: DocumentRecord): Promise<void> {
  const db = await getDb()
  await db.put('documents', doc)
}

export async function deleteDocumentFromDb(id: string): Promise<RevisionSnapshot[]> {
  const db = await getDb()
  const tx = db.transaction(['documents', 'revisions'], 'readwrite')
  const history = tx.objectStore('revisions')
  const revs = await history.index('by-doc').getAll(id)
  await Promise.all([
    tx.objectStore('documents').delete(id),
    ...revs.map((rev) => history.delete(rev.id)),
    tx.done,
  ])
  return revs.sort((a, b) => b.createdAt - a.createdAt)
}

export async function restoreDeletedDocument(doc: DocumentRecord, revisions: RevisionSnapshot[]) {
  const db = await getDb()
  const tx = db.transaction(['documents', 'revisions'], 'readwrite')
  await Promise.all([
    tx.objectStore('documents').add(doc),
    ...revisions.map((rev) => tx.objectStore('revisions').add(rev)),
    tx.done,
  ])
}

export async function savePreferencesToDb(prefs: AppPreferences): Promise<void> {
  const db = await getDb()
  await db.put('preferences', prefs, 'user')
}

export async function createRevisionSnapshot(
  doc: DocumentRecord,
  reason: RevisionSnapshot['reason']
): Promise<RevisionSnapshot> {
  const db = await getDb()
  const tx = db.transaction('revisions', 'readwrite')
  const existing = await tx.store.index('by-doc').getAll(doc.id)
  existing.sort((a, b) => b.createdAt - a.createdAt)

  // Avoid duplicate consecutive snapshot with identical content
  if (existing[0] && existing[0].content === doc.content && existing[0].title === doc.title) {
    return existing[0]
  }

  const snap: RevisionSnapshot = {
    id: `rev-${crypto.randomUUID()}`,
    documentId: doc.id,
    title: doc.title,
    content: doc.content,
    createdAt: Math.max(Date.now(), (existing[0]?.createdAt ?? 0) + 1),
    reason,
  }
  await Promise.all([
    tx.store.add(snap),
    ...existing.slice(MAX_REVISIONS_PER_DOC - 1).map((old) => tx.store.delete(old.id)),
    tx.done,
  ])

  return snap
}

export async function listRevisionsForDoc(documentId: string): Promise<RevisionSnapshot[]> {
  const db = await getDb()
  const list = await db.getAllFromIndex('revisions', 'by-doc', documentId)
  return list.sort((a, b) => b.createdAt - a.createdAt)
}

export async function exportWorkspaceBackup(): Promise<string> {
  const db = await getDb()
  const tx = db.transaction(['documents', 'preferences', 'revisions'], 'readonly')
  const [documents, savedPrefs, revisions] = await Promise.all([
    tx.objectStore('documents').getAll(),
    tx.objectStore('preferences').get('user'),
    tx.objectStore('revisions').getAll(),
  ])
  const result = JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      documents,
      preferences: savedPrefs || DEFAULT_PREFERENCES,
      revisions,
    },
    null,
    2
  )
  if (new Blob([result]).size > MAX_BACKUP_BYTES) {
    throw new Error(
      'Workspace exceeds the 32 MB backup limit. Export individual documents instead.'
    )
  }
  return result
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 160
}

function readPreferences(value: unknown, defaults = DEFAULT_PREFERENCES): AppPreferences {
  const prefs = { ...defaults }
  if (!isRecord(value)) return prefs
  if (value.appTheme === 'light' || value.appTheme === 'dark') prefs.appTheme = value.appTheme
  if (isId(value.activeDocId)) prefs.activeDocId = value.activeDocId
  for (const key of [
    'lineNumbers',
    'wordWrap',
    'scrollSync',
    'hasSeenHero',
    'allowRemoteImages',
  ] as const) {
    if (typeof value[key] === 'boolean') prefs[key] = value[key]
  }
  if (Array.isArray(value.customThemes)) {
    prefs.customThemes = value.customThemes.flatMap((entry: unknown) => {
      if (!isRecord(entry) || !isId(entry.id)) return []
      const { theme } = validateThemeJson(entry)
      return theme ? [theme] : []
    })
  }
  if (Array.isArray(value.glossary)) {
    prefs.glossary = value.glossary.flatMap((entry: unknown) => {
      if (
        !isRecord(entry) ||
        !isId(entry.id) ||
        typeof entry.term !== 'string' ||
        typeof entry.preferred !== 'string' ||
        !entry.term.trim()
      )
        return []
      return [
        {
          id: entry.id,
          term: entry.term,
          preferred: entry.preferred,
          protected: entry.protected === true,
          caseSensitive: entry.caseSensitive === true,
        },
      ]
    })
  }
  if (Array.isArray(value.transformRules)) {
    prefs.transformRules = value.transformRules.flatMap((entry: unknown) => {
      if (
        !isRecord(entry) ||
        !isId(entry.id) ||
        typeof entry.name !== 'string' ||
        typeof entry.find !== 'string' ||
        typeof entry.replace !== 'string'
      )
        return []
      return [
        {
          id: entry.id,
          name: entry.name,
          find: entry.find,
          replace: entry.replace,
          isRegex: entry.isRegex === true,
          wholeWord: entry.wholeWord === true,
          caseSensitive: entry.caseSensitive === true,
        },
      ]
    })
  }
  return prefs
}

function readDocument(value: unknown): DocumentRecord {
  if (
    !isRecord(value) ||
    !isId(value.id) ||
    typeof value.title !== 'string' ||
    typeof value.content !== 'string'
  )
    throw new Error('Invalid document in backup.')
  return {
    id: value.id,
    title: value.title,
    content: value.content,
    themeId: isId(value.themeId) ? value.themeId : 'editorial',
    createdAt:
      typeof value.createdAt === 'number' && Number.isFinite(value.createdAt)
        ? value.createdAt
        : Date.now(),
    updatedAt:
      typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)
        ? value.updatedAt
        : Date.now(),
    isSample: value.isSample === true,
  }
}

function readRevision(value: unknown): RevisionSnapshot {
  if (
    !isRecord(value) ||
    !isId(value.id) ||
    !isId(value.documentId) ||
    typeof value.title !== 'string' ||
    typeof value.content !== 'string' ||
    typeof value.createdAt !== 'number' ||
    !Number.isSafeInteger(value.createdAt) ||
    !['manual', 'autosave', 'restore', 'ai-apply'].includes(String(value.reason)) ||
    typeof value.reason !== 'string'
  ) {
    throw new Error('Invalid revision in backup.')
  }
  return {
    id: value.id,
    documentId: value.documentId,
    title: value.title,
    content: value.content,
    reason: value.reason as RevisionSnapshot['reason'],
    createdAt: value.createdAt,
  }
}

function mergeById<T extends { id: string }>(local: T[], incoming: T[]): T[] {
  const merged = new Map(local.map((item) => [item.id, item]))
  for (const item of incoming) {
    if (!merged.has(item.id)) merged.set(item.id, item)
  }
  return [...merged.values()]
}

export async function importWorkspaceBackup(jsonText: string): Promise<{ count: number }> {
  if (new Blob([jsonText]).size > MAX_BACKUP_BYTES)
    throw new Error('Backup exceeds the 32 MB limit.')
  const parsed: unknown = JSON.parse(jsonText)
  if (
    !isRecord(parsed) ||
    parsed.version !== 1 ||
    !Array.isArray(parsed.documents) ||
    !parsed.documents.length ||
    (parsed.revisions !== undefined && !Array.isArray(parsed.revisions))
  ) {
    throw new Error('Expected a LiveSyn version 1 workspace backup.')
  }
  const documents = parsed.documents.map(readDocument)
  const revisions: RevisionSnapshot[] = (parsed.revisions ?? []).map(readRevision)
  const incomingIds = new Set(documents.map((doc) => doc.id))
  if (
    incomingIds.size !== documents.length ||
    revisions.some((rev) => !incomingIds.has(rev.documentId))
  ) {
    throw new Error('Backup contains duplicate documents or unlinked revisions.')
  }

  const db = await getDb()
  const tx = db.transaction(['documents', 'revisions', 'preferences'], 'readwrite')
  const docs = tx.objectStore('documents')
  const prefsStore = tx.objectStore('preferences')
  const history = tx.objectStore('revisions')
  const [localIds, savedPrefs] = await Promise.all([docs.getAllKeys(), prefsStore.get('user')])
  const current = readPreferences(savedPrefs)
  const prefs = readPreferences(parsed.preferences, current)
  // A backup cannot grant network access or replace existing documents and styles.
  prefs.allowRemoteImages = current.allowRemoteImages
  prefs.glossary = mergeById(current.glossary, prefs.glossary)
  prefs.transformRules = mergeById(current.transformRules, prefs.transformRules)
  const styles = new Map(
    [...BUILTIN_THEMES, ...current.customThemes].map((item) => [item.id, item])
  )
  const styleIds = new Map<string, string>()
  const incomingThemes = prefs.customThemes.map((theme) => {
    const local = styles.get(theme.id)
    if (!local || JSON.stringify(local) === JSON.stringify(theme)) return theme
    const id = crypto.randomUUID()
    styleIds.set(theme.id, id)
    return { ...theme, id }
  })
  prefs.customThemes = mergeById(current.customThemes, incomingThemes)
  const taken = new Set(localIds)
  const ids = new Map(
    documents.map(({ id }) => [id, taken.has(id) ? `doc-${crypto.randomUUID()}` : id])
  )
  prefs.activeDocId = ids.get(prefs.activeDocId) ?? current.activeDocId
  const writes: Promise<unknown>[] = []
  for (const doc of documents) {
    writes.push(
      docs.add({ ...doc, id: ids.get(doc.id)!, themeId: styleIds.get(doc.themeId) ?? doc.themeId })
    )
  }
  const retained = new Map<string, number>()
  for (const rev of revisions.sort((a, b) => b.createdAt - a.createdAt)) {
    const count = retained.get(rev.documentId) ?? 0
    if (count >= MAX_REVISIONS_PER_DOC) continue
    writes.push(
      history.add({
        ...rev,
        id: `rev-${crypto.randomUUID()}`,
        documentId: ids.get(rev.documentId)!,
      })
    )
    retained.set(rev.documentId, count + 1)
  }
  await Promise.all([...writes, prefsStore.put(prefs, 'user'), tx.done])
  return { count: documents.length }
}

export async function clearAllLocalData(): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['documents', 'revisions', 'preferences'], 'readwrite')
  await Promise.all([
    tx.objectStore('documents').clear(),
    tx.objectStore('revisions').clear(),
    tx.objectStore('preferences').clear(),
    tx.done,
  ])
}
