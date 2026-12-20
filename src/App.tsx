import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import {
  Search,
  Sparkles,
  Download,
  PanelLeft,
  PanelRight,
  Sun,
  Moon,
  Plus,
  Copy,
  Trash2,
  Upload,
  HelpCircle,
  Shield,
  FileCode,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react'
import type {
  AppPreferences,
  DocumentRecord,
  DocumentThemeConfig,
  LeftPanelTab,
  MobileTab,
  RevisionSnapshot,
  RightPanelTab,
  ViewMode,
} from './shared/types'
import { BrandMark } from './shared/BrandMark'
import { useWorkspaceSave } from './shared/useWorkspaceSave'
import { DOCUMENT_TEMPLATES, SAMPLE_DOCUMENT } from './shared/sampleDocuments'
import { getThemeById } from './themes/presets'
import { parseMarkdown } from './features/preview/markdownEngine'
import {
  clearAllLocalData,
  DEFAULT_PREFERENCES,
  MAX_BACKUP_BYTES,
  deleteDocumentFromDb,
  exportWorkspaceBackup,
  importWorkspaceBackup,
  listRevisionsForDoc,
  loadInitialWorkspace,
  restoreDeletedDocument,
  savePreferencesToDb,
} from './features/documents/storage'
import type { EditorHandle } from './features/editor/CodeMirrorEditor'
import { DocumentPreview } from './features/preview/DocumentPreview'
import { HeroView } from './features/hero/HeroView'
import { StyleForgePanel } from './features/themes/StyleForgePanel'
import { TransformPanel } from './features/transform/TransformPanel'
import { DocumentIntelPanel, TimeLensPanel } from './features/documents/TimeLensPanel'
import { CommandPalette, type CommandItem } from './features/shared/CommandPalette'
import {
  ExportModal,
  HelpShortcutsModal,
  LinkEditorModal,
  PrivacyModal,
  TableBuilderModal,
} from './features/shared/WorkspaceModals'
import { downloadBlob } from './features/export/exportEngine'

const MAX_IMPORT_BYTES = 2 * 1024 * 1024
const CodeMirrorEditor = lazy(async () => ({
  default: (await import('./features/editor/CodeMirrorEditor')).CodeMirrorEditor,
}))
const SynapseAiPanel = lazy(async () => ({
  default: (await import('./features/ai/SynapseAiPanel')).SynapseAiPanel,
}))

const SLASH_SNIPPETS = [
  { id: 'h2', label: 'Heading 2', snippet: '## Section Title\n' },
  {
    id: 'table',
    label: 'Markdown Table',
    snippet: '| Column 1 | Column 2 |\n|---|---|\n| Value | Value |\n',
  },
  {
    id: 'mermaid',
    label: 'Mermaid Diagram',
    snippet: '```mermaid\nflowchart LR\n  A[Start] --> B[Finish]\n```\n',
  },
  {
    id: 'chart',
    label: 'JSON Bar Chart',
    snippet:
      '```chart\n{\n  "type": "bar",\n  "title": "Sample Chart",\n  "labels": ["A", "B", "C"],\n  "values": [12, 19, 8]\n}\n```\n',
  },
  { id: 'math', label: 'Math Block (KaTeX)', snippet: '$$\n\\sum_{i=1}^{n} x_i\n$$\n' },
  { id: 'task', label: 'Task List', snippet: '- [ ] First item\n- [ ] Second item\n' },
  { id: 'quote', label: 'Blockquote', snippet: '> Key insight here.\n' },
]

export default function App() {
  const [ready, setReady] = useState(false)
  const [showHero, setShowHero] = useState(false)
  const [documents, setDocuments] = useState<DocumentRecord[]>([])
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFERENCES)
  const [revisions, setRevisions] = useState<RevisionSnapshot[]>([])

  // Workspace layout state
  const [viewMode, setViewMode] = useState<ViewMode>('split')
  const [mobileTab, setMobileTab] = useState<MobileTab>('edit')
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 768)
  const [mobileAiVisited, setMobileAiVisited] = useState(false)
  const [leftOpen, setLeftOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 960 : true
  )
  const [rightOpen, setRightOpen] = useState(false)
  const [selectionCoords, setSelectionCoords] = useState<{ top: number; left: number } | null>(null)
  const [leftTab, setLeftTab] = useState<LeftPanelTab>('library')
  const [rightTab, setRightTab] = useState<RightPanelTab>('style')
  const [splitPct, setSplitPct] = useState(50)
  const [libSearch, setLibSearch] = useState('')

  // Editor & selection state
  const editorRef = useRef<EditorHandle | null>(null)
  const [selectedText, setSelectedText] = useState('')
  const [selectionRange, setSelectionRange] = useState({ from: 0, to: 0 })
  const [syncLine, setSyncLine] = useState<number | null>(null)
  const [slashMenu, setSlashMenu] = useState<{ top: number; left: number; pos: number } | null>(
    null
  )

  // Modals & notifications
  const [commandOpen, setCommandOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [tableOpen, setTableOpen] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [toast, setToast] = useState<{ msg: string; undoAction?: () => void } | null>(null)

  const notify = useCallback((msg: string, undoAction?: () => void) => {
    setToast({ msg, undoAction })
  }, [])

  const { saveState, revisionVersion, autosave, saveNow, flush, markStorageError } =
    useWorkspaceSave(prefs.activeDocId, notify)

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(t)
  }, [toast])

  // Initial load from IndexedDB
  useEffect(() => {
    let mounted = true
    loadInitialWorkspace()
      .then(({ documents: docs, preferences }) => {
        if (!mounted) return
        setDocuments(docs)
        setPrefs(preferences)
        const isStudioRoute = window.location.pathname.startsWith('/studio')
        setShowHero(!preferences.hasSeenHero && !isStudioRoute)
        setReady(true)
      })
      .catch(() => {
        if (!mounted) return
        const fallbackDoc: DocumentRecord = {
          id: 'doc-welcome',
          title: 'Untitled.md',
          content: SAMPLE_DOCUMENT,
          themeId: 'editorial',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }
        setDocuments([fallbackDoc])
        markStorageError()
        setReady(true)
      })
    return () => {
      mounted = false
    }
  }, [markStorageError])

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === prefs.activeDocId) || documents[0] || null,
    [documents, prefs.activeDocId]
  )

  const activeTheme = useMemo(
    () => getThemeById(activeDoc?.themeId || 'editorial', prefs.customThemes),
    [activeDoc?.themeId, prefs.customThemes]
  )

  // Each document owns its selection, undo history, and snapshot list.
  const activeId = activeDoc?.id
  useLayoutEffect(() => {
    setSelectedText('')
    setSelectionRange({ from: 0, to: 0 })
    setSelectionCoords(null)
    setSlashMenu(null)
    setSyncLine(null)
    setRevisions([])
  }, [activeId, showHero])

  useEffect(() => {
    if (!activeId) return
    let current = true
    void listRevisionsForDoc(activeId)
      .then((items) => {
        if (current) setRevisions(items)
      })
      .catch(() => {
        if (current) notify('Unable to load snapshot history.')
      })
    return () => {
      current = false
    }
  }, [activeId, revisionVersion, showHero, notify])

  // Apply app chrome theme to document root
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.appTheme
  }, [prefs.appTheme])

  const updatePreferences = useCallback((patch: Partial<AppPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }))
  }, [])

  useEffect(() => {
    if (ready && prefs !== DEFAULT_PREFERENCES) {
      void savePreferencesToDb(prefs).catch(markStorageError)
    }
  }, [prefs, ready, markStorageError])

  const clearWorkspace = async () => {
    await flush()
    await clearAllLocalData()
    window.location.reload()
  }

  const updateActiveDoc = useCallback(
    (patch: Partial<DocumentRecord>, createSnapshotReason?: RevisionSnapshot['reason']) => {
      if (!activeDoc) return
      const updated: DocumentRecord = {
        ...activeDoc,
        ...patch,
        updatedAt: Date.now(),
      }
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
      if (createSnapshotReason) void saveNow(updated, createSnapshotReason, activeDoc)
      else autosave(updated)
    },
    [activeDoc, autosave, saveNow]
  )

  const handleExplicitSave = useCallback(async () => {
    if (activeDoc && (await saveNow(activeDoc, 'manual'))) notify('Saved snapshot locally')
  }, [activeDoc, notify, saveNow])

  // Auto-collapse drawers when resizing to mobile width
  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth <= 768
      if (isMobile !== mobile) {
        setIsMobile(mobile)
        setLeftOpen(false)
        setRightOpen(false)
        setViewMode('split')
        setSelectionCoords(null)
        setSlashMenu(null)
      }
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [isMobile])

  const selectMobileTab = useCallback((tab: MobileTab) => {
    setMobileTab(tab)
    if (tab === 'ai') setMobileAiVisited(true)
    setLeftOpen(false)
    setRightOpen(false)
    setSelectionCoords(null)
    setSlashMenu(null)
  }, [])

  const openInspector = useCallback(
    (tab: RightPanelTab) => {
      setSelectionCoords(null)
      setViewMode((mode) => (mode === 'focus' ? 'split' : mode))
      if (isMobile && tab === 'ai') {
        selectMobileTab('ai')
        return
      }
      if (isMobile) setLeftOpen(false)
      setRightOpen(true)
      setRightTab(tab)
    },
    [isMobile, selectMobileTab]
  )

  const revealEditor = useCallback(
    (action?: (editor: EditorHandle) => void) => {
      if (isMobile) selectMobileTab('edit')
      setViewMode((mode) => (mode === 'preview' ? 'edit' : mode))
      if (action)
        requestAnimationFrame(() => {
          if (editorRef.current) action(editorRef.current)
        })
    },
    [isMobile, selectMobileTab]
  )

  const jumpToLine = useCallback(
    (line: number) => {
      revealEditor((editor) => editor.scrollToLine(line))
    },
    [revealEditor]
  )

  // Global keyboard shortcuts (Ctrl/Cmd+K, Ctrl/Cmd+S, Escape for mobile drawers)
  useEffect(() => {
    if (!ready || showHero) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'k') {
        if (!commandOpen && e.target instanceof Element && e.target.closest('[role="dialog"]'))
          return
        e.preventDefault()
        setCommandOpen((v) => !v)
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void handleExplicitSave()
      } else if (e.key === 'Escape') {
        setSelectionCoords(null)
        setSlashMenu(null)
        if (isMobile) {
          setLeftOpen(false)
          setRightOpen(false)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handleExplicitSave, isMobile, ready, showHero, commandOpen])

  // Debounced Markdown parsing for smooth typing on long documents
  const [debounced, setDebounced] = useState({ id: activeId, content: '' })
  useEffect(() => {
    const content = activeDoc?.content ?? ''
    const t = window.setTimeout(() => setDebounced({ id: activeId, content }), 55)
    return () => window.clearTimeout(t)
  }, [activeId, activeDoc?.content])
  const debouncedContent = showHero
    ? ''
    : exportOpen || activeId !== debounced.id
      ? (activeDoc?.content ?? '')
      : debounced.content

  const parsed = useMemo(
    () =>
      parseMarkdown(debouncedContent, {
        allowRemoteImages: prefs.allowRemoteImages,
        glossary: prefs.glossary,
      }),
    [debouncedContent, prefs.allowRemoteImages, prefs.glossary]
  )

  const createDocument = useCallback(
    async (title = 'Untitled.md', content = '', themeId = 'editorial-atelier') => {
      const now = Date.now()
      const doc: DocumentRecord = {
        id: `doc-${crypto.randomUUID()}`,
        title,
        content,
        themeId,
        createdAt: now,
        updatedAt: now,
      }
      setDocuments((prev) => [doc, ...prev])
      updatePreferences({ activeDocId: doc.id, hasSeenHero: true })
      revealEditor()
      setLibSearch('')
      if (await saveNow(doc)) notify(`Created "${title}"`)
      return doc
    },
    [notify, updatePreferences, saveNow, revealEditor]
  )

  const openDocument = useCallback(
    (id: string) => {
      updatePreferences({ activeDocId: id })
      if (isMobile) selectMobileTab('edit')
    },
    [isMobile, selectMobileTab, updatePreferences]
  )

  const openSample = useCallback(() => {
    const sample = documents.find((doc) => doc.content === SAMPLE_DOCUMENT)
    if (sample) {
      openDocument(sample.id)
      revealEditor()
    } else {
      void createDocument('LiveSyn Sample.md', SAMPLE_DOCUMENT)
    }
  }, [documents, openDocument, createDocument, revealEditor])

  const deleteDocument = useCallback(
    async (doc: DocumentRecord) => {
      if (documents.length <= 1) {
        notify('Cannot delete the only document — clear it instead.')
        return
      }
      const backup = { ...doc }
      const remaining = documents.filter((d) => d.id !== doc.id)
      setDocuments(remaining)
      if (prefs.activeDocId === doc.id) {
        updatePreferences({ activeDocId: remaining[0].id })
      }
      try {
        await flush()
        const snapshots = await deleteDocumentFromDb(doc.id)
        notify(`Deleted "${doc.title}"`, async () => {
          try {
            await restoreDeletedDocument(backup, snapshots)
            setDocuments((prev) => [backup, ...prev])
            updatePreferences({ activeDocId: backup.id })
          } catch {
            notify('Could not undo the deletion.')
          }
        })
      } catch {
        setDocuments((prev) => [backup, ...prev])
        notify('Could not delete this document.')
      }
    },
    [documents, flush, notify, prefs.activeDocId, updatePreferences]
  )

  const handleImportFile = useCallback(
    async (file: File) => {
      if (!/\.(md|markdown|txt)$/i.test(file.name)) {
        notify('Choose a .md, .markdown or .txt file.')
        return
      }
      if (file.size > MAX_IMPORT_BYTES) {
        notify(`File "${file.name}" exceeds 2 MB safety limit.`)
        return
      }
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
        if (text.includes('\0')) throw new Error('Binary file')
        await createDocument(file.name, text.replace(/\r\n?/g, '\n'), activeTheme.id)
      } catch {
        notify('Failed to read file as UTF-8 text.')
      }
    },
    [activeTheme.id, createDocument, notify]
  )

  const handleDrop = (e: DragEvent) => {
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    e.preventDefault()
    e.stopPropagation()
    void handleImportFile(file)
  }

  const handleDividerDrag = (e: ReactMouseEvent) => {
    e.preventDefault()
    const container = (e.currentTarget as HTMLElement).parentElement
    if (!container) return
    const rect = container.getBoundingClientRect()
    const onMove = (ev: MouseEvent) => {
      const pct = ((ev.clientX - rect.left) / rect.width) * 100
      setSplitPct(Math.max(25, Math.min(75, Math.round(pct))))
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const commands: CommandItem[] = useMemo(
    () => [
      {
        id: 'cmd-new',
        label: 'New blank document',
        category: 'Document',
        action: () => void createDocument(),
      },
      {
        id: 'cmd-save',
        label: 'Save TimeLens snapshot',
        category: 'Document',
        shortcut: 'Ctrl+S',
        action: () => void handleExplicitSave(),
      },
      {
        id: 'cmd-export',
        label: 'Open Export Studio',
        category: 'Export',
        action: () => setExportOpen(true),
      },
      {
        id: 'cmd-find',
        label: 'Find & Replace in Editor',
        category: 'Editor',
        shortcut: 'Ctrl+F',
        action: () => revealEditor((editor) => editor.openFindReplace()),
      },
      ...(!isMobile
        ? [
            {
              id: 'cmd-split',
              label: 'View: Split Mode',
              category: 'View',
              action: () => setViewMode('split'),
            },
            {
              id: 'cmd-focus',
              label: 'View: Focus Mode',
              category: 'View',
              action: () => setViewMode((v) => (v === 'focus' ? 'split' : 'focus')),
            },
          ]
        : []),
      {
        id: 'cmd-edit',
        label: 'View: Edit Only',
        category: 'View',
        action: () => (isMobile ? selectMobileTab('edit') : setViewMode('edit')),
      },
      {
        id: 'cmd-preview',
        label: 'View: Preview Only',
        category: 'View',
        action: () => (isMobile ? selectMobileTab('preview') : setViewMode('preview')),
      },
      {
        id: 'cmd-theme-toggle',
        label: `Switch to ${prefs.appTheme === 'dark' ? 'Light' : 'Dark'} Chrome`,
        category: 'Theme',
        action: () => updatePreferences({ appTheme: prefs.appTheme === 'dark' ? 'light' : 'dark' }),
      },
      { id: 'cmd-ai', label: 'Open Synapse AI', category: 'AI', action: () => openInspector('ai') },
      {
        id: 'cmd-style',
        label: 'Open StyleForge Inspector',
        category: 'Style',
        action: () => openInspector('style'),
      },
      {
        id: 'cmd-help',
        label: 'Shortcuts & Markdown Guide',
        category: 'Help',
        action: () => setHelpOpen(true),
      },
      ...documents.map((d) => ({
        id: `doc-${d.id}`,
        label: `Open "${d.title}"`,
        category: 'Library',
        action: () => openDocument(d.id),
      })),
      ...parsed.headings.map((h) => ({
        id: `h-${h.id}-${h.line}`,
        label: `Jump to "${h.text}"`,
        category: 'Outline',
        action: () => jumpToLine(h.line),
      })),
    ],
    [
      createDocument,
      documents,
      handleExplicitSave,
      parsed.headings,
      prefs.appTheme,
      updatePreferences,
      openDocument,
      jumpToLine,
      openInspector,
      isMobile,
      revealEditor,
      selectMobileTab,
    ]
  )

  if (!ready || !activeDoc) {
    return <div className="ls-loading">Loading LiveSyn Studio…</div>
  }

  if (showHero) {
    return (
      <>
        <HeroView
          onOpenStudio={() => {
            updatePreferences({ hasSeenHero: true })
            setShowHero(false)
          }}
          onTrySample={() => {
            updatePreferences({ hasSeenHero: true })
            openSample()
            setShowHero(false)
          }}
          onOpenPrivacy={() => setPrivacyOpen(true)}
        />
        {privacyOpen && (
          <PrivacyModal
            open={privacyOpen}
            onClose={() => setPrivacyOpen(false)}
            onClearAllData={clearWorkspace}
          />
        )}
      </>
    )
  }

  const filteredDocs = documents.filter((d) =>
    d.title.toLowerCase().includes(libSearch.trim().toLowerCase())
  )

  const aiPanel = (
    <Suspense fallback={<div role="status">Opening Synapse AI…</div>}>
      <SynapseAiPanel
        key={activeDoc.id}
        markdown={activeDoc.content}
        selectedText={selectedText}
        selectionRange={selectionRange}
        glossary={prefs.glossary}
        onApplyDocumentChange={(next, label) => {
          updateActiveDoc({ content: next }, 'ai-apply')
          notify(label)
        }}
        onReplaceSelection={(from, to, nextText) => {
          const content = activeDoc.content.slice(0, from) + nextText + activeDoc.content.slice(to)
          updateActiveDoc({ content }, 'ai-apply')
          notify('Applied AI selection')
        }}
        onNotify={notify}
      />
    </Suspense>
  )

  const editing = isMobile ? mobileTab === 'edit' : viewMode !== 'preview'

  return (
    <div
      className="ls-studio"
      data-print-size={activeTheme.pageSize}
      onDragOver={(e) => e.preventDefault()}
      onDropCapture={handleDrop}
    >
      {/* Top Brand Bar */}
      <header className="ls-topbar">
        <div className="ls-topbar-left">
          <button
            type="button"
            className="ls-brand-btn"
            onClick={() => setShowHero(true)}
            title="View LiveSyn overview"
          >
            <BrandMark size={24} />
            <span className="ls-brand-name">LiveSyn</span>
          </button>

          <span className="ls-sep">/</span>

          <input
            type="text"
            className="ls-doc-title-input"
            value={activeDoc.title}
            onChange={(e) => updateActiveDoc({ title: e.target.value })}
            onBlur={(e) => {
              if (!e.target.value.trim()) updateActiveDoc({ title: 'Untitled.md' })
            }}
            aria-label="Document title"
          />
        </div>

        <div className="ls-topbar-right">
          <span className={`ls-save-pill ls-save-${saveState}`} aria-live="polite">
            {saveState === 'saved'
              ? 'Saved locally'
              : saveState === 'saving'
                ? 'Saving…'
                : 'Storage error'}
          </span>

          <button
            type="button"
            className="ls-btn-secondary ls-btn-sm ls-hide-mobile"
            aria-label="Ctrl+K Search"
            onClick={() => setCommandOpen(true)}
          >
            <Search size={14} /> <span className="ls-command-label">Ctrl+K Search</span>
          </button>

          <button
            type="button"
            className="ls-icon-btn ls-hide-mobile"
            onClick={() =>
              updatePreferences({ appTheme: prefs.appTheme === 'dark' ? 'light' : 'dark' })
            }
            aria-label="Toggle application light or dark theme"
            title="Toggle app theme"
          >
            {prefs.appTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          <button
            type="button"
            className="ls-btn-secondary ls-btn-sm ls-hide-mobile"
            onClick={() => openInspector('style')}
          >
            <span>StyleForge</span>
          </button>

          <button
            type="button"
            className="ls-btn-secondary ls-btn-sm ls-hide-mobile"
            onClick={() => openInspector('ai')}
          >
            <Sparkles size={14} className="ls-terracotta" /> <span>Synapse AI</span>
          </button>

          <button
            type="button"
            aria-label="Export"
            className="ls-btn-primary ls-btn-sm"
            onClick={() => setExportOpen(true)}
          >
            <Download size={14} /> <span className="ls-hide-xs">Export ↗</span>
          </button>
        </div>
      </header>

      {/* Mobile Tab Switcher */}
      <div className="ls-mobile-tabs" role="group" aria-label="Mobile workspace view">
        {(['edit', 'preview', 'ai'] as MobileTab[]).map((tab) => (
          <button
            key={tab}
            type="button"
            aria-pressed={mobileTab === tab}
            className={`ls-mobile-tab ${mobileTab === tab ? 'active' : ''}`}
            onClick={() => selectMobileTab(tab)}
          >
            {tab === 'ai' ? 'AI' : tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {/* Main 3-Column Studio Body */}
      <div className={`ls-workspace ${viewMode === 'focus' ? 'ls-focus-mode' : ''}`}>
        {/* Left Rail */}
        {leftOpen && viewMode !== 'focus' && (
          <aside className="ls-rail ls-rail-left" aria-label="Workspace navigation">
            <div className="ls-rail-tabs" role="group" aria-label="Navigation tools">
              {(['library', 'outline', 'templates', 'settings'] as LeftPanelTab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={leftTab === t}
                  className={`ls-rail-tab ${leftTab === t ? 'active' : ''}`}
                  onClick={() => setLeftTab(t)}
                >
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </button>
              ))}
              <button
                type="button"
                className="ls-rail-close"
                aria-label="Close library drawer"
                onClick={() => setLeftOpen(false)}
              >
                <X size={14} />
              </button>
            </div>

            <div className="ls-rail-body">
              {leftTab === 'library' && (
                <div className="ls-panel-stack">
                  <button
                    type="button"
                    className="ls-btn-primary ls-btn-full"
                    onClick={() => void createDocument()}
                  >
                    <Plus size={15} /> New document
                  </button>

                  <input
                    type="search"
                    placeholder="Filter documents…"
                    value={libSearch}
                    onChange={(e) => setLibSearch(e.target.value)}
                    aria-label="Filter library"
                  />

                  <ul className="ls-doc-list">
                    {filteredDocs.map((doc) => (
                      <li
                        key={doc.id}
                        className={`ls-doc-item ${doc.id === activeDoc.id ? 'active' : ''}`}
                      >
                        <button
                          type="button"
                          className="ls-doc-select"
                          onClick={() => openDocument(doc.id)}
                        >
                          <span className="ls-doc-name" title={doc.title}>
                            {doc.title || 'Untitled.md'}
                          </span>
                          <span className="ls-doc-meta">
                            {new Date(doc.updatedAt).toLocaleDateString()}
                          </span>
                        </button>
                        <div className="ls-doc-actions">
                          <button
                            type="button"
                            className="ls-icon-btn-xs"
                            title="Duplicate"
                            aria-label={`Duplicate ${doc.title}`}
                            onClick={() =>
                              void createDocument(`${doc.title} Copy`, doc.content, doc.themeId)
                            }
                          >
                            <Copy size={12} />
                          </button>
                          <button
                            type="button"
                            className="ls-icon-btn-xs"
                            title="Delete"
                            aria-label={`Delete ${doc.title}`}
                            onClick={() => void deleteDocument(doc)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <div className="ls-divider" />
                  <div className="ls-inline-row">
                    <label className="ls-btn-secondary ls-btn-sm" style={{ cursor: 'pointer' }}>
                      <Upload size={13} /> Import .md
                      <input
                        type="file"
                        accept=".md,.markdown,.txt"
                        className="ls-sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          e.target.value = ''
                          if (f) void handleImportFile(f)
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="ls-btn-secondary ls-btn-sm"
                      onClick={async () => {
                        try {
                          if (!(await flush())) {
                            notify(
                              'Local changes could not be saved. Export each document individually.'
                            )
                            return
                          }
                          const json = await exportWorkspaceBackup()
                          downloadBlob(
                            new Blob([json], { type: 'application/json' }),
                            'livesyn-backup.json'
                          )
                          notify('Exported full library backup')
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Backup failed')
                        }
                      }}
                    >
                      Backup
                    </button>
                  </div>
                  <label
                    className="ls-btn-ghost ls-btn-sm"
                    style={{ cursor: 'pointer', justifyContent: 'center' }}
                  >
                    Restore JSON Backup
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="ls-sr-only"
                      onChange={async (e) => {
                        const f = e.target.files?.[0]
                        e.target.value = ''
                        if (!f) return
                        if (f.size > MAX_BACKUP_BYTES || !/\.json$/i.test(f.name)) {
                          notify('Select a LiveSyn backup JSON file up to 32 MB.')
                          return
                        }
                        try {
                          const backup = await f.text()
                          if (!(await flush())) {
                            notify('Save your local edits before restoring a backup.')
                            return
                          }
                          const res = await importWorkspaceBackup(backup)
                          const loaded = await loadInitialWorkspace()
                          setDocuments((current) => {
                            const local = new Map(current.map((doc) => [doc.id, doc]))
                            for (const doc of loaded.documents) {
                              if (!local.has(doc.id)) local.set(doc.id, doc)
                            }
                            return [...local.values()]
                          })
                          setPrefs({ ...loaded.preferences, hasSeenHero: true })
                          setLibSearch('')
                          notify(`Restored ${res.count} document(s)`)
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Backup restore failed')
                        }
                      }}
                    />
                  </label>
                </div>
              )}

              {leftTab === 'outline' && (
                <div className="ls-panel-stack">
                  <h3 className="ls-section-title">Document Outline</h3>
                  {parsed.headings.length === 0 ? (
                    <p className="ls-help-text">Add # headings to generate an outline.</p>
                  ) : (
                    <ul className="ls-outline-list">
                      {parsed.headings.map((h) => (
                        <li
                          key={`${h.id}-${h.line}`}
                          style={{ paddingLeft: `${(h.level - 1) * 12}px` }}
                        >
                          <button
                            type="button"
                            className="ls-outline-btn"
                            onClick={() => jumpToLine(h.line)}
                          >
                            {h.text}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {leftTab === 'templates' && (
                <div className="ls-panel-stack">
                  {DOCUMENT_TEMPLATES.map((tpl) => (
                    <div key={tpl.id} className="ls-template-card">
                      <strong>{tpl.name}</strong>
                      <p className="ls-help-text">{tpl.description}</p>
                      <button
                        type="button"
                        className="ls-btn-secondary ls-btn-xs"
                        onClick={() =>
                          void createDocument(`${tpl.name}.md`, tpl.content, tpl.themeId)
                        }
                      >
                        Use template
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {leftTab === 'settings' && (
                <div className="ls-panel-stack">
                  <label className="ls-checkbox">
                    <input
                      type="checkbox"
                      checked={prefs.lineNumbers}
                      onChange={(e) => updatePreferences({ lineNumbers: e.target.checked })}
                    />
                    <span>Show line numbers</span>
                  </label>
                  <label className="ls-checkbox">
                    <input
                      type="checkbox"
                      checked={prefs.wordWrap}
                      onChange={(e) => updatePreferences({ wordWrap: e.target.checked })}
                    />
                    <span>Word wrap</span>
                  </label>
                  <label className="ls-checkbox">
                    <input
                      type="checkbox"
                      checked={prefs.scrollSync}
                      onChange={(e) => updatePreferences({ scrollSync: e.target.checked })}
                    />
                    <span>Scroll synchronization</span>
                  </label>
                  <label className="ls-checkbox">
                    <input
                      type="checkbox"
                      checked={prefs.allowRemoteImages}
                      onChange={(e) => updatePreferences({ allowRemoteImages: e.target.checked })}
                    />
                    <span>Allow remote images (opt-in)</span>
                  </label>

                  <div className="ls-divider" />
                  <button
                    type="button"
                    className="ls-btn-secondary ls-btn-sm"
                    onClick={() => setPrivacyOpen(true)}
                  >
                    <Shield size={14} /> Privacy &amp; Local Data
                  </button>
                  <button
                    type="button"
                    className="ls-btn-secondary ls-btn-sm"
                    onClick={() => setHelpOpen(true)}
                  >
                    <HelpCircle size={14} /> Shortcuts &amp; Syntax
                  </button>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Central Canvas */}
        <main className="ls-canvas">
          {/* Formatting & Mode Toolbar */}
          <div className={`ls-canvas-toolbar ${editing ? '' : 'ls-hide-mobile'}`}>
            <div className="ls-toolbar-group">
              <button
                type="button"
                className="ls-icon-btn ls-hide-mobile"
                onClick={() => {
                  if (viewMode === 'focus') setViewMode('split')
                  setLeftOpen((v) => viewMode === 'focus' || !v)
                }}
                aria-expanded={leftOpen && viewMode !== 'focus'}
                aria-label="Toggle left rail"
                title="Toggle library rail"
              >
                <PanelLeft size={15} />
              </button>
              {editing && (
                <>
                  <button
                    type="button"
                    className="ls-tb-btn"
                    onClick={() => editorRef.current?.formatHeading(1)}
                    title="Heading 1"
                  >
                    H1
                  </button>
                  <button
                    type="button"
                    className="ls-tb-btn"
                    onClick={() => editorRef.current?.formatHeading(2)}
                    title="Heading 2"
                  >
                    H2
                  </button>
                  <button
                    type="button"
                    className="ls-tb-btn"
                    onClick={() => editorRef.current?.wrapSelection('**', '**', 'bold')}
                    title="Bold"
                  >
                    B
                  </button>
                  <button
                    type="button"
                    className="ls-tb-btn"
                    onClick={() => editorRef.current?.wrapSelection('*', '*', 'italic')}
                    title="Italic"
                  >
                    I
                  </button>
                  <button
                    type="button"
                    className="ls-tb-btn"
                    onClick={() => editorRef.current?.wrapSelection('~~', '~~', 'strike')}
                    title="Strikethrough"
                  >
                    S
                  </button>
                  <button
                    type="button"
                    className="ls-tb-btn"
                    onClick={() => editorRef.current?.wrapSelection('==', '==', 'highlight')}
                    title="Highlight"
                  >
                    HL
                  </button>
                  <button
                    type="button"
                    className="ls-tb-btn"
                    onClick={() => editorRef.current?.wrapSelection('`', '`', 'code')}
                    title="Inline code"
                  >{`</>`}</button>
                  <button
                    type="button"
                    className="ls-tb-btn"
                    onClick={() => setLinkOpen(true)}
                    title="Insert Link"
                  >
                    Link
                  </button>
                  <button
                    type="button"
                    className="ls-tb-btn"
                    onClick={() => setTableOpen(true)}
                    title="Table Builder"
                  >
                    Table
                  </button>
                  <button
                    type="button"
                    className="ls-tb-btn"
                    onClick={() => editorRef.current?.openFindReplace()}
                    title="Find & Replace"
                  >
                    Find
                  </button>
                  <button
                    type="button"
                    className="ls-tb-btn"
                    onClick={openSample}
                    title="Load Sample"
                  >
                    Sample
                  </button>
                  {activeDoc.content && (
                    <button
                      type="button"
                      className="ls-tb-btn"
                      onClick={() => {
                        const editor = editorRef.current
                        updateActiveDoc({ content: '' }, 'autosave')
                        notify('Cleared document', () => editor?.triggerUndo())
                      }}
                      title="Clear document"
                    >
                      Clear
                    </button>
                  )}
                </>
              )}
            </div>

            <div className="ls-toolbar-group ls-hide-mobile">
              <div className="ls-mode-group" role="group" aria-label="Editor view mode">
                {(['split', 'edit', 'preview'] as ViewMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={viewMode === m}
                    className={`ls-mode-btn ${viewMode === m ? 'active' : ''}`}
                    onClick={() => setViewMode(m)}
                  >
                    {m.charAt(0).toUpperCase() + m.slice(1)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="ls-icon-btn"
                onClick={() => setViewMode((v) => (v === 'focus' ? 'split' : 'focus'))}
                aria-label="Toggle focus mode"
                title="Focus mode"
              >
                {viewMode === 'focus' ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              <button
                type="button"
                className="ls-icon-btn"
                onClick={() => {
                  if (viewMode === 'focus') setViewMode('split')
                  setRightOpen((v) => viewMode === 'focus' || !v)
                }}
                aria-expanded={rightOpen && viewMode !== 'focus'}
                aria-label="Toggle right inspector"
                title="Toggle inspector"
              >
                <PanelRight size={15} />
              </button>
            </div>
          </div>

          {/* Split / Single / Mobile Panes */}
          <div className={`ls-panes ls-mobile-is-${mobileTab} ls-view-${viewMode}`}>
            <div
              className="ls-pane ls-pane-editor"
              style={viewMode === 'split' ? { width: `${splitPct}%` } : undefined}
            >
              <div className="ls-pane-header">
                <span>MARKDOWN / SOURCE</span>
                <span className="ls-help-text">
                  {parsed.stats.lines} lines · {parsed.stats.words} words
                </span>
              </div>
              <Suspense
                fallback={
                  <div role="status" className="ls-loading">
                    Opening editor…
                  </div>
                }
              >
                <CodeMirrorEditor
                  key={activeDoc.id}
                  ref={editorRef}
                  value={activeDoc.content}
                  onChange={(next) => {
                    setToast((current) => (current?.msg === 'Cleared document' ? null : current))
                    updateActiveDoc({ content: next })
                  }}
                  onSelectionChange={(text, from, to, coords) => {
                    setSelectedText(text)
                    setSelectionRange({ from, to })
                    setSelectionCoords(text ? coords || null : null)
                  }}
                  onScrollLine={(line) => {
                    setSyncLine(line)
                    setSelectionCoords(null)
                    setSlashMenu(null)
                  }}
                  onSlashTrigger={(coords, pos) => setSlashMenu(coords ? { ...coords, pos } : null)}
                  appTheme={prefs.appTheme}
                  showLineNumbers={prefs.lineNumbers}
                  wordWrap={prefs.wordWrap}
                />
              </Suspense>
            </div>

            {viewMode === 'split' && (
              <div
                className="ls-splitter"
                role="separator"
                aria-label="Editor width"
                aria-orientation="vertical"
                aria-valuenow={splitPct}
                aria-valuemin={25}
                aria-valuemax={75}
                tabIndex={0}
                onMouseDown={handleDividerDrag}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') setSplitPct((p) => Math.max(25, p - 4))
                  if (e.key === 'ArrowRight') setSplitPct((p) => Math.min(75, p + 4))
                }}
                title="Drag or use arrow keys to resize"
              />
            )}

            <div
              className="ls-pane ls-pane-preview"
              style={viewMode === 'split' ? { width: `${100 - splitPct}%` } : undefined}
            >
              <DocumentPreview
                key={activeDoc.id}
                html={parsed.html}
                theme={activeTheme}
                docTitle={activeDoc.title}
                syncLine={syncLine}
                scrollSyncEnabled={prefs.scrollSync}
                onNotify={notify}
              />
            </div>

            {/* Mobile AI Inline Tab */}
            <div className="ls-pane ls-pane-mobile-ai">
              {isMobile && mobileAiVisited && aiPanel}
            </div>
          </div>
        </main>

        {/* Right Inspector */}
        {rightOpen && viewMode !== 'focus' && (
          <aside className="ls-rail ls-rail-right" aria-label="Document inspector">
            <div className="ls-rail-tabs" role="group" aria-label="Inspector tools">
              {(
                [
                  ['style', 'Style'],
                  ['transform', 'Transform'],
                  ['ai', 'AI'],
                  ['intel', 'Intel'],
                  ['history', 'History'],
                ] as Array<[RightPanelTab, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={rightTab === id}
                  className={`ls-rail-tab ${rightTab === id ? 'active' : ''}`}
                  onClick={() => openInspector(id)}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className="ls-rail-close"
                aria-label="Close inspector drawer"
                onClick={() => setRightOpen(false)}
              >
                <X size={14} />
              </button>
            </div>

            <div className="ls-rail-body">
              {rightTab === 'style' && (
                <StyleForgePanel
                  activeTheme={activeTheme}
                  customThemes={prefs.customThemes}
                  onSelectTheme={(themeId) => updateActiveDoc({ themeId })}
                  onUpdateCustomTheme={(updated) => {
                    const exists = prefs.customThemes.some((t) => t.id === updated.id)
                    const nextCustom = exists
                      ? prefs.customThemes.map((t) => (t.id === updated.id ? updated : t))
                      : [...prefs.customThemes, updated]
                    updatePreferences({ customThemes: nextCustom })
                    updateActiveDoc({ themeId: updated.id })
                  }}
                  onSaveAsPreset={(saved: DocumentThemeConfig) => {
                    updatePreferences({ customThemes: [...prefs.customThemes, saved] })
                    updateActiveDoc({ themeId: saved.id })
                  }}
                  onNotify={notify}
                />
              )}

              {rightTab === 'transform' && (
                <TransformPanel
                  key={activeDoc.id}
                  markdown={activeDoc.content}
                  selectedText={selectedText}
                  selectionRange={selectionRange}
                  glossary={prefs.glossary}
                  activeTheme={activeTheme}
                  onApplyDocumentChange={(next, label) => {
                    updateActiveDoc({ content: next })
                    notify(label)
                  }}
                  onReplaceSelection={(from, to, nextText) => {
                    editorRef.current?.replaceRange(from, to, nextText)
                  }}
                  onUpdateGlossary={(glossary) => updatePreferences({ glossary })}
                  onNotify={notify}
                />
              )}

              {rightTab === 'ai' && !isMobile && aiPanel}

              {rightTab === 'intel' && (
                <DocumentIntelPanel
                  stats={parsed.stats}
                  diagnostics={parsed.diagnostics}
                  onJumpToLine={jumpToLine}
                />
              )}

              {rightTab === 'history' && (
                <TimeLensPanel
                  key={activeDoc.id}
                  currentContent={activeDoc.content}
                  revisions={revisions}
                  onSaveSnapshot={() => void handleExplicitSave()}
                  onRestoreRevision={(rev) => {
                    if (rev.documentId !== activeDoc.id) return
                    updateActiveDoc({ content: rev.content, title: rev.title }, 'restore')
                    notify('Restored snapshot')
                  }}
                />
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Mobile Bottom Action Bar */}
      <nav className="ls-mobile-bottom" aria-label="Quick tools">
        <button
          type="button"
          onClick={() => {
            setRightOpen(false)
            setLeftOpen((v) => !v)
            setLeftTab('library')
          }}
        >
          Library
        </button>
        <button
          type="button"
          onClick={() => {
            setLeftOpen(false)
            setRightOpen((v) => !v)
            setRightTab('style')
          }}
        >
          Style
        </button>
        <button type="button" onClick={() => setCommandOpen(true)}>
          Commands
        </button>
      </nav>

      {/* Footer */}
      <footer className="ls-footer">
        <span>Crafted by RHLIVERSE</span>
        <span className="ls-hide-mobile">
          {parsed.stats.lines} lines · {parsed.stats.words} words · {parsed.stats.chars} chars ·
          Local workspace
        </span>
        <div className="ls-footer-links">
          <button type="button" className="ls-link-btn" onClick={() => setPrivacyOpen(true)}>
            Privacy
          </button>
          <button type="button" className="ls-link-btn" onClick={() => setHelpOpen(true)}>
            Shortcuts
          </button>
          <span className="ls-help-text">
            <FileCode size={12} style={{ verticalAlign: 'middle' }} /> v1.0.0
          </span>
        </div>
      </footer>

      {/* Slash Command Popover */}
      {editing && slashMenu && (
        <div
          className="ls-slash-menu"
          style={{
            top: Math.max(8, Math.min(window.innerHeight - 270, slashMenu.top)),
            left: Math.min(window.innerWidth - 220, slashMenu.left),
          }}
          role="group"
          aria-label="Insert block"
        >
          {SLASH_SNIPPETS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="ls-slash-item"
              onClick={() => {
                editorRef.current?.replaceRange(slashMenu.pos - 1, slashMenu.pos, item.snippet)
                setSlashMenu(null)
              }}
            >
              {item.label}
            </button>
          ))}
          <button type="button" className="ls-slash-item" onClick={() => setSlashMenu(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* Contextual Selection Toolbar */}
      {editing && selectedText && selectionCoords && (
        <div
          className="ls-selection-bar"
          style={{
            top: Math.max(70, selectionCoords.top - 42),
            left: Math.min(window.innerWidth - 260, Math.max(12, selectionCoords.left)),
          }}
          role="toolbar"
          aria-label="Selection formatting"
        >
          <button
            type="button"
            onClick={() => editorRef.current?.wrapSelection('**', '**', 'bold')}
            title="Bold"
          >
            B
          </button>
          <button
            type="button"
            onClick={() => editorRef.current?.wrapSelection('*', '*', 'italic')}
            title="Italic"
          >
            <em>I</em>
          </button>
          <button
            type="button"
            onClick={() => editorRef.current?.wrapSelection('`', '`', 'code')}
            title="Code"
          >
            Code
          </button>
          <button
            type="button"
            onClick={() => editorRef.current?.wrapSelection('==', '==', 'highlight')}
            title="Highlight"
          >
            HL
          </button>
          <button type="button" onClick={() => openInspector('ai')} title="Refine with Synapse AI">
            ✳ AI
          </button>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="ls-toast" role="status" aria-live="polite">
          <span>{toast.msg}</span>
          {toast.undoAction && (
            <button
              type="button"
              className="ls-btn-ghost ls-btn-xs"
              onClick={() => {
                toast.undoAction?.()
                setToast(null)
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}

      {/* Modals */}
      <CommandPalette
        open={commandOpen}
        commands={commands}
        onClose={() => setCommandOpen(false)}
      />
      <ExportModal
        open={exportOpen}
        title={activeDoc.title}
        markdown={activeDoc.content}
        sanitizedHtml={parsed.html}
        theme={activeTheme}
        allowRemoteImages={prefs.allowRemoteImages}
        onClose={() => setExportOpen(false)}
        onNotify={notify}
      />
      <TableBuilderModal
        open={tableOpen}
        onClose={() => setTableOpen(false)}
        onInsert={(tbl) => editorRef.current?.insertAtCursor(tbl)}
      />
      {linkOpen && (
        <LinkEditorModal
          open={linkOpen}
          initialText={selectedText}
          onClose={() => setLinkOpen(false)}
          onInsert={(lnk) => {
            if (selectedText)
              editorRef.current?.replaceRange(selectionRange.from, selectionRange.to, lnk)
            else editorRef.current?.insertAtCursor(lnk)
          }}
        />
      )}
      <HelpShortcutsModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      {privacyOpen && (
        <PrivacyModal
          open={privacyOpen}
          onClose={() => setPrivacyOpen(false)}
          onClearAllData={clearWorkspace}
        />
      )}
    </div>
  )
}
