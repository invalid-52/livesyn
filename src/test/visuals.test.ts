import { describe, expect, it } from 'vitest'
import { SAMPLE_DOCUMENT } from '../shared/sampleDocuments'
import { parseMarkdown } from '../features/preview/markdownEngine'
import {
  renderVisualEnhancements,
  validateChartSpec,
} from '../features/visualizations/visualRenderer'

describe('Studio preview', () => {
  it('renders the sample with equations, diagram labels, chart and keyboard controls', async () => {
    const preview = document.createElement('div')
    preview.innerHTML = parseMarkdown(SAMPLE_DOCUMENT).html
    const diagram = preview.querySelector<HTMLElement>('.ls-mermaid-host')
    expect(diagram?.textContent).toContain('flowchart LR')
    await renderVisualEnhancements(preview, '#223344')
    expect(preview.querySelector('.ls-viz-error')?.textContent).toBeUndefined()
    expect(preview.querySelector('.ls-mermaid-host svg')?.textContent).toContain('Markdown')
    expect(preview.querySelector('.ls-chart-host svg')).toBeTruthy()
    expect(preview.querySelectorAll('[data-diagram-export]')).toHaveLength(4)
    expect(preview.querySelectorAll('.katex')).toHaveLength(2)
    expect(preview.querySelectorAll('input[type=checkbox]:not([aria-label])')).toHaveLength(0)
  }, 15000)

  it('accepts only typed chart labels and finite non-negative numeric data', () => {
    for (const value of [null, '1', false, {}, [], -1]) {
      const chart = { type: 'bar', labels: ['abc'], values: [value] }
      expect(validateChartSpec(JSON.stringify(chart)).ok).toBe(false)
    }
    expect(validateChartSpec('{"type":"pie","labels":["a"],"values":[0]}').ok).toBe(false)
  })

  it('leaves math in literal code spans and fences and never reinserts tokens', () => {
    const preview = document.createElement('div')
    preview.innerHTML = parseMarkdown(
      'LIVESYN_MATH_INLINE_0_END $x_y$ `$z$`\n\n~~~txt\n$$abc$$\n~~~'
    ).html
    expect(preview.querySelectorAll('.ls-math-inline')).toHaveLength(1)
    expect(preview.querySelector('pre code')?.textContent).toBe('$$abc$$')
    expect(preview.textContent).toContain('LIVESYN_MATH_INLINE_0_END')
  })
})
