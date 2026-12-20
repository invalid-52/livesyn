import { validateThemeJson } from '../../themes/presets'
import type { DocumentThemeConfig } from '../../shared/types'
import { parseMarkdown } from '../preview/markdownEngine'
import { markdownToPlainText } from '../transform/precisionTransform'

export function ensureExtension(filename: string, ext: string): string {
  const clean = (filename || 'document')
    .trim()
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/[<>:"/\\|?*]+/g, '-')
  const base = clean.replace(/\.(md|markdown|txt|html|docx|svg|png|json|zip)$/i, '')
  return `${base.replace(/^[. ]+|[. ]+$/g, '').slice(0, 160) || 'document'}.${ext}`
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export function buildStandaloneHtml(
  title: string,
  markdown: string,
  inputTheme: DocumentThemeConfig,
  allowRemoteImages = false
): string {
  const { html: safeBody } = parseMarkdown(markdown, { allowRemoteImages })
  const { theme } = validateThemeJson(inputTheme)
  if (!theme) throw new Error('Invalid document theme.')
  const dark = theme.dark || theme.id === 'dark-folio' || theme.id === 'midnight'
  const fontMap = {
    serif: 'Georgia, "Times New Roman", serif',
    sans: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  }
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${allowRemoteImages ? 'https: http:' : "'self'"}; base-uri 'none'; form-action 'none'" />
  <meta name="referrer" content="no-referrer" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    :root {
      --doc-font: ${fontMap[theme.fontFamily]};
      --doc-size: ${theme.fontSizePx}px;
      --doc-lh: ${theme.lineHeight};
      --doc-width: ${theme.maxWidthPx}px;
      --doc-margin: ${theme.pageMarginPx}px;
      --doc-accent: ${theme.accentColor};
    }
    body {
      margin: 0;
      padding: 32px 16px;
      background: #090B12;
      color: ${dark ? '#F6F2E9' : '#252820'};
      font-family: var(--doc-font);
    }
    .paper {
      max-width: var(--doc-width);
      margin: 0 auto;
      overflow-wrap: anywhere;
      background: ${dark ? '#222820' : '#FFFCF6'};
      padding: var(--doc-margin);
      border-radius: 6px;
      font-size: var(--doc-size);
      line-height: var(--doc-lh);
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.35);
    }
    img { max-width: 100%; height: auto; }
    h1, h2, h3, h4 { color: inherit; line-height: 1.25; margin-top: 1.5em; margin-bottom: 0.5em; }
    h1 { font-size: ${2.1 * theme.headingScale}em; margin-top: 0; }
    h2 { font-size: ${1.45 * theme.headingScale}em; }
    h3 { font-size: ${1.2 * theme.headingScale}em; }
    a { color: var(--doc-accent); text-decoration: ${theme.linkStyle === 'underline' ? 'underline' : 'none'}; }
    blockquote {
      margin: 1.4em 0;
      padding: 0.85em 1.2em;
      border-left: 3px solid var(--doc-accent);
      background: rgba(120, 99, 221, 0.08);
      border-radius: 0 5px 5px 0;
    }
    pre {
      background: ${theme.codeTheme === 'paper' ? '#F6F2E9' : theme.codeTheme === 'slate' ? '#334155' : '#141824'};
      color: ${theme.codeTheme === 'paper' ? '#252820' : '#F5F3EE'};
      padding: 14px 16px;
      border-radius: 6px;
      overflow-x: auto;
      font-family: ui-monospace, monospace;
      font-size: 0.88em;
    }
    code { font-family: ui-monospace, monospace; font-size: 0.9em; }
    table { width: 100%; border-collapse: collapse; margin: 1.4em 0; }
    th, td { border: 1px solid #D5D2CA; padding: 8px 12px; text-align: left; }
    th { background: rgba(23, 32, 52, 0.05); }
    mark.ls-highlight { background: #FEF08A; padding: 0.08em 0.25em; border-radius: 3px; }
    @page { size: ${theme.pageSize}; }
    @media print {
      body, .paper { background: #FFFFFF; color: #252820; padding: 0; }
      .paper { box-shadow: none; max-width: 100%; padding: 0; }
    }
  </style>
</head>
<body>
  <article class="paper">
    ${safeBody}
  </article>
</body>
</html>`
}

export async function exportAsDocx(title: string, markdown: string): Promise<Blob> {
  const word = await import('./wordExport')
  return word.exportAsDocx(title, markdown)
}

export async function bulkConvertFilesToZip(
  files: File[],
  theme: DocumentThemeConfig
): Promise<{ blob: Blob; processedCount: number }> {
  const MAX_FILES = 25
  const MAX_BYTES = 2 * 1024 * 1024
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const used = new Set<string>()
  let processedCount = 0

  for (const file of files.slice(0, MAX_FILES)) {
    if (file.size > MAX_BYTES || !/\.(md|markdown|txt)$/i.test(file.name)) continue
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    } catch {
      continue
    }
    if (text.includes('\0')) continue
    const original = ensureExtension(file.name, 'html').slice(0, -5)
    let base = original
    let suffix = 2
    while (used.has(base.toLowerCase())) base = original + '-' + suffix++
    used.add(base.toLowerCase())
    const html = buildStandaloneHtml(base, text, theme, false)
    const plain = markdownToPlainText(text)
    zip.file(`${base}.html`, html)
    zip.file(`${base}.txt`, plain)
    processedCount += 1
  }

  if (!processedCount) throw new Error('Select UTF-8 Markdown or text files up to 2 MB each.')
  const blob = await zip.generateAsync({ type: 'blob' })
  return { blob, processedCount }
}

export async function exportSvgElementAsPng(svgEl: SVGSVGElement, filename: string): Promise<void> {
  const serializer = new XMLSerializer()
  const svgStr = serializer.serializeToString(svgEl)
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(svgBlob)

  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Unable to rasterize SVG diagram.'))
      img.src = url
    })
    const rect = svgEl.getBoundingClientRect()
    const bounds = svgEl.viewBox.baseVal
    const width = bounds.width || rect.width || img.width
    const height = bounds.height || rect.height || img.height
    const scale = Math.min(2400 / Math.max(width, height), Math.max(400, rect.width * 2) / width)
    const w = Math.max(1, Math.round(width * scale))
    const h = Math.max(1, Math.round(height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable.')
    ctx.fillStyle = '#F5F3EE'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    const pngBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
    if (!pngBlob) throw new Error('PNG encoding failed.')
    downloadBlob(pngBlob, ensureExtension(filename, 'png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}
