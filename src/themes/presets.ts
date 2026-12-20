import type { DocumentThemeConfig } from '../shared/types'

export const BUILTIN_THEMES: DocumentThemeConfig[] = [
  {
    id: 'editorial-atelier',
    name: 'Editorial Atelier',
    fontFamily: 'serif',
    fontSizePx: 16,
    lineHeight: 1.75,
    maxWidthPx: 660,
    pageMarginPx: 44,
    headingScale: 1.12,
    accentColor: '#A63B23',
    linkStyle: 'underline',
    codeTheme: 'paper',
    blockquoteStyle: 'synaptic',
    pageSize: 'A4',
    showPageBreaks: false,
  },
  {
    id: 'clean-report',
    name: 'Clean Report',
    fontFamily: 'sans',
    fontSizePx: 15,
    lineHeight: 1.68,
    maxWidthPx: 740,
    pageMarginPx: 42,
    headingScale: 1.04,
    accentColor: '#344A39',
    linkStyle: 'accent',
    codeTheme: 'slate',
    blockquoteStyle: 'bordered',
    pageSize: 'Letter',
    showPageBreaks: false,
  },
  {
    id: 'academic',
    name: 'Academic',
    fontFamily: 'serif',
    fontSizePx: 16,
    lineHeight: 1.82,
    maxWidthPx: 680,
    pageMarginPx: 52,
    headingScale: 1.08,
    accentColor: '#3D5A80',
    linkStyle: 'subtle',
    codeTheme: 'paper',
    blockquoteStyle: 'bordered',
    pageSize: 'A4',
    showPageBreaks: true,
  },
  {
    id: 'developer-docs',
    name: 'Developer Docs',
    fontFamily: 'mono',
    fontSizePx: 14,
    lineHeight: 1.65,
    maxWidthPx: 820,
    pageMarginPx: 36,
    headingScale: 1.0,
    accentColor: '#344A39',
    linkStyle: 'underline',
    codeTheme: 'obsidian',
    blockquoteStyle: 'bordered',
    pageSize: 'Letter',
    showPageBreaks: false,
  },
  {
    id: 'minimal',
    name: 'Minimal',
    fontFamily: 'sans',
    fontSizePx: 16,
    lineHeight: 1.72,
    maxWidthPx: 640,
    pageMarginPx: 48,
    headingScale: 1.02,
    accentColor: '#686C60',
    linkStyle: 'subtle',
    codeTheme: 'paper',
    blockquoteStyle: 'minimal',
    pageSize: 'A4',
    showPageBreaks: false,
  },
  {
    id: 'dark-folio',
    dark: true,
    name: 'Dark Folio',
    fontFamily: 'serif',
    fontSizePx: 16,
    lineHeight: 1.75,
    maxWidthPx: 700,
    pageMarginPx: 44,
    headingScale: 1.08,
    accentColor: '#EF937C',
    linkStyle: 'accent',
    codeTheme: 'obsidian',
    blockquoteStyle: 'synaptic',
    pageSize: 'A4',
    showPageBreaks: false,
  },
]

const VALID_FONTS = new Set(['serif', 'sans', 'mono'])
const VALID_LINKS = new Set(['underline', 'accent', 'subtle'])
const VALID_CODE = new Set(['obsidian', 'slate', 'paper'])
const VALID_QUOTES = new Set(['synaptic', 'minimal', 'bordered'])
const VALID_PAGES = new Set(['A4', 'Letter'])
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

export function validateThemeJson(raw: unknown): {
  valid: boolean
  theme?: DocumentThemeConfig
  error?: string
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Theme JSON must be an object.' }
  }
  const obj = raw as Record<string, unknown>
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 48) : ''
  if (!name) return { valid: false, error: 'Theme name is required.' }

  const fontFamily =
    typeof obj.fontFamily === 'string' && VALID_FONTS.has(obj.fontFamily)
      ? (obj.fontFamily as DocumentThemeConfig['fontFamily'])
      : 'serif'
  const fontSizePx = clampNum(obj.fontSizePx, 12, 26, 16)
  const lineHeight = clampNum(obj.lineHeight, 1.2, 2.4, 1.75)
  const maxWidthPx = clampNum(obj.maxWidthPx, 480, 1100, 660)
  const pageMarginPx = clampNum(obj.pageMarginPx, 16, 96, 44)
  const headingScale = clampNum(obj.headingScale, 0.85, 1.4, 1.12)
  const accentColor =
    typeof obj.accentColor === 'string' && HEX_COLOR_RE.test(obj.accentColor)
      ? obj.accentColor
      : '#A63B23'
  const linkStyle =
    typeof obj.linkStyle === 'string' && VALID_LINKS.has(obj.linkStyle)
      ? (obj.linkStyle as DocumentThemeConfig['linkStyle'])
      : 'underline'
  const codeTheme =
    typeof obj.codeTheme === 'string' && VALID_CODE.has(obj.codeTheme)
      ? (obj.codeTheme as DocumentThemeConfig['codeTheme'])
      : 'paper'
  const blockquoteStyle =
    typeof obj.blockquoteStyle === 'string' && VALID_QUOTES.has(obj.blockquoteStyle)
      ? (obj.blockquoteStyle as DocumentThemeConfig['blockquoteStyle'])
      : 'synaptic'
  const pageSize =
    typeof obj.pageSize === 'string' && VALID_PAGES.has(obj.pageSize)
      ? (obj.pageSize as DocumentThemeConfig['pageSize'])
      : 'A4'
  const showPageBreaks = obj.showPageBreaks === true

  return {
    valid: true,
    theme: {
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 40)
          : `custom-${Date.now()}`,
      name,
      fontFamily,
      fontSizePx,
      lineHeight,
      maxWidthPx,
      pageMarginPx,
      headingScale,
      accentColor,
      linkStyle,
      codeTheme,
      blockquoteStyle,
      pageSize,
      showPageBreaks,
      dark: obj.dark === true || obj.id === 'dark-folio' || obj.id === 'midnight',
      isCustom: true,
    },
  }
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export function getThemeById(
  id: string,
  customThemes: DocumentThemeConfig[] = []
): DocumentThemeConfig {
  const mappedId = id === 'editorial' ? 'editorial-atelier' : id === 'midnight' ? 'dark-folio' : id
  return (
    customThemes.find((t) => t.id === mappedId) ||
    BUILTIN_THEMES.find((t) => t.id === mappedId) ||
    BUILTIN_THEMES[0]
  )
}
