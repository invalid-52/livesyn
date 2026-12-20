export type ViewMode = 'split' | 'edit' | 'preview' | 'focus'
export type AppThemeMode = 'dark' | 'light'
export type MobileTab = 'edit' | 'preview' | 'ai'
export type LeftPanelTab = 'library' | 'outline' | 'templates' | 'settings'
export type RightPanelTab = 'style' | 'transform' | 'ai' | 'intel' | 'history'

export interface HeadingItem {
  id: string
  level: number
  text: string
  line: number
}

export interface DocumentDiagnostic {
  id: string
  severity: 'info' | 'warning' | 'error'
  category: 'anchor' | 'accessibility' | 'structure' | 'terminology'
  message: string
  line?: number
}

export interface DocumentStats {
  chars: number
  words: number
  lines: number
  readingTimeMinutes: number
  readabilityLabel: string
  readabilityScore: number | null
}

export interface DocumentThemeConfig {
  id: string
  name: string
  fontFamily: 'serif' | 'sans' | 'mono'
  fontSizePx: number
  lineHeight: number
  maxWidthPx: number
  pageMarginPx: number
  headingScale: number
  accentColor: string
  linkStyle: 'underline' | 'accent' | 'subtle'
  codeTheme: 'obsidian' | 'slate' | 'paper'
  blockquoteStyle: 'synaptic' | 'minimal' | 'bordered'
  pageSize: 'A4' | 'Letter'
  showPageBreaks: boolean
  dark?: boolean
  isCustom?: boolean
}

export interface GlossaryTerm {
  id: string
  term: string
  preferred: string
  protected: boolean
  caseSensitive: boolean
}

export interface TransformRule {
  id: string
  name: string
  find: string
  replace: string
  isRegex: boolean
  caseSensitive: boolean
  wholeWord: boolean
}

export interface DocumentRecord {
  id: string
  title: string
  content: string
  themeId: string
  createdAt: number
  updatedAt: number
  isSample?: boolean
}

export interface RevisionSnapshot {
  id: string
  documentId: string
  content: string
  title: string
  createdAt: number
  reason: 'manual' | 'autosave' | 'restore' | 'ai-apply'
}

export type AiActionType =
  | 'improve_clarity'
  | 'fix_grammar'
  | 'adjust_tone'
  | 'summarize'
  | 'expand'
  | 'translate'
  | 'notes_to_structure'
  | 'generate_readme'
  | 'create_mermaid'
  | 'generate_table'
  | 'custom'

export interface AiProposalHunk {
  id: string
  original: string
  proposed: string
  status: 'pending' | 'accepted' | 'rejected'
}

export interface AppPreferences {
  appTheme: AppThemeMode
  lineNumbers: boolean
  wordWrap: boolean
  scrollSync: boolean
  allowRemoteImages: boolean
  hasSeenHero: boolean
  activeDocId: string
  customThemes: DocumentThemeConfig[]
  glossary: GlossaryTerm[]
  transformRules: TransformRule[]
}
