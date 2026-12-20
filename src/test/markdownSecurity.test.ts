import { describe, it, expect } from 'vitest'
import {
  parseMarkdown,
  computeDocumentStats,
  isSafeUrl,
  sanitizeHtml,
} from '../features/preview/markdownEngine'

describe('Markdown Engine & Security Sanitization', () => {
  it('handles empty document cleanly', () => {
    const res = parseMarkdown('')
    expect(res.html).toBe('')
    expect(res.headings).toEqual([])
    expect(res.stats.words).toBe(0)
    expect(res.stats.lines).toBe(0)
  })

  it('renders GFM tables, highlight extension, and heading IDs', () => {
    const md = `# Main Title\n\n==important==\n\n| A | B |\n|---|---|\n| 1 | 2 |\n`
    const res = parseMarkdown(md)
    expect(res.html).toContain('id="main-title"')
    expect(res.html).toContain('<mark class="ls-highlight">important</mark>')
    expect(res.html).toContain('<table>')
    expect(res.headings).toHaveLength(1)
  })

  it('blocks malicious scripts, event handlers, iframes, and javascript: links', () => {
    const malicious = [
      '<script>alert("xss")</script>',
      '<img src="x" onerror="alert(1)" />',
      '<iframe src="https://evil.example"></iframe>',
      '<svg onload="alert(1)"></svg>',
      '[Click me](javascript:alert(1))',
      '![img](javascript:alert(2))',
    ].join('\n\n')

    const res = parseMarkdown(malicious)
    const doc = new DOMParser().parseFromString(res.html, 'text/html')
    expect(doc.querySelectorAll('script, iframe, img, svg')).toHaveLength(0)
    expect(res.html).not.toContain('href="javascript:')

    const sanitizedRaw = sanitizeHtml(
      '<img src="x" onerror="alert(1)" /><iframe src="https://evil.test"></iframe>'
    )
    expect(sanitizedRaw).not.toContain('onerror')
    expect(sanitizedRaw).not.toContain('<iframe')
  })

  it('blocks remote images by default and allows when opted in', () => {
    const md = '![Diagram](https://example.com/pic.png)'
    const blocked = parseMarkdown(md, { allowRemoteImages: false })
    expect(blocked.html).toContain('ls-remote-image-placeholder')
    expect(blocked.html).not.toContain('<img')

    const allowed = parseMarkdown(md, { allowRemoteImages: true })
    expect(allowed.html).toContain('<img src="https://example.com/pic.png"')
  })

  it('detects broken internal anchors, duplicate headings, and missing alt text', () => {
    const md = `# Intro\n\n# Intro\n\n[Broken](#does-not-exist)\n\n![](local.png)`
    const res = parseMarkdown(md)
    expect(res.diagnostics.some((d) => d.category === 'anchor')).toBe(true)
    expect(res.diagnostics.some((d) => d.category === 'structure')).toBe(true)
    expect(res.diagnostics.some((d) => d.category === 'accessibility')).toBe(true)
  })

  it('validates safe URLs properly', () => {
    expect(isSafeUrl('https://example.com')).toBe(true)
    expect(isSafeUrl('#section')).toBe(true)
    expect(isSafeUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeUrl('data:text/html,<script>1</script>')).toBe(false)
  })

  it('computes accurate word and line counts', () => {
    const stats = computeDocumentStats('Hello world\nSecond line')
    expect(stats.words).toBe(4)
    expect(stats.lines).toBe(2)
    expect(stats.chars).toBe(23)
  })
})
