import { describe, it, expect } from 'vitest'
import {
  applyMatchesReplacement,
  findTransformMatches,
  markdownToPlainText,
  transformInlineText,
} from '../features/transform/precisionTransform'
import { validateThemeJson } from '../themes/presets'
import { validateChartSpec } from '../features/visualizations/visualRenderer'

describe('Precision Transform & StyleForge Validation', () => {
  it('skips fenced code blocks, inline code, URLs, and protected glossary terms', () => {
    const md = [
      'Use liveSync here.',
      'In `liveSync` inline code.',
      'Visit https://example.com/liveSync for docs.',
      '```js\nconst x = "liveSync"\n```',
    ].join('\n')

    const { matches, error } = findTransformMatches(md, {
      query: 'liveSync',
      isRegex: false,
      caseSensitive: false,
      wholeWord: true,
    })

    expect(error).toBeUndefined()
    expect(matches).toHaveLength(1)
    expect(matches[0].line).toBe(1)

    const replaced = applyMatchesReplacement(md, matches, 'LiveSyn')
    expect(replaced).toContain('Use LiveSyn here.')
    expect(replaced).toContain('`liveSync`')
    expect(replaced).toContain('https://example.com/liveSync')
  })

  it('rejects invalid or overly long regex patterns safely', () => {
    const invalid = findTransformMatches('hello', {
      query: '[unclosed',
      isRegex: true,
      caseSensitive: false,
      wholeWord: false,
    })
    expect(invalid.error).toBeTruthy()
    expect(invalid.matches).toHaveLength(0)

    const tooLong = findTransformMatches('hello', {
      query: 'a'.repeat(250),
      isRegex: true,
      caseSensitive: false,
      wholeWord: false,
    })
    expect(tooLong.error).toContain('safety limit')
  })

  it('transforms inline selections and strips markdown to plain text', () => {
    expect(transformInlineText('hello world', 'titlecase')).toBe('Hello World')
    expect(transformInlineText('key', 'highlight')).toBe('==key==')
    expect(markdownToPlainText('# Title\n\n**Bold** and [link](https://a.b)')).toBe(
      'Title\n\nBold and link'
    )
  })

  it('validates StyleForge theme JSON and chart JSON specs', () => {
    const badTheme = validateThemeJson({ fontFamily: 'serif' })
    expect(badTheme.valid).toBe(false)

    const goodTheme = validateThemeJson({
      name: 'Custom Ink',
      fontSizePx: 19,
      accentColor: '#9D8CFF',
    })
    expect(goodTheme.valid).toBe(true)
    expect(goodTheme.theme?.name).toBe('Custom Ink')

    const badChart = validateChartSpec('{"type":"bar","labels":["A"],"values":[-5]}')
    expect(badChart.ok).toBe(false)

    const goodChart = validateChartSpec('{"type":"pie","labels":["A","B"],"values":[10,20]}')
    expect(goodChart.ok).toBe(true)
  })
})
