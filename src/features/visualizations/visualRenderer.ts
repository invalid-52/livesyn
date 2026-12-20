import DOMPurify from 'dompurify'

export interface ChartSpec {
  type: 'bar' | 'line' | 'pie'
  title?: string
  labels: string[]
  values: number[]
}

export function validateChartSpec(
  rawJson: string
): { ok: true; spec: ChartSpec } | { ok: false; error: string } {
  if (rawJson.length > 8000 || new TextEncoder().encode(rawJson).length > 8000) {
    return { ok: false, error: 'Chart JSON exceeds 8 KB size cap.' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    return { ok: false, error: 'Invalid JSON syntax in chart block.' }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Chart block must be a JSON object.' }
  }
  const obj = parsed as Record<string, unknown>
  const type = obj.type
  if (type !== 'bar' && type !== 'line' && type !== 'pie') {
    return { ok: false, error: 'Chart type must be "bar", "line", or "pie".' }
  }
  if (!Array.isArray(obj.labels) || !Array.isArray(obj.values)) {
    return { ok: false, error: 'Chart requires "labels" and "values" arrays.' }
  }
  if (obj.labels.length === 0 || obj.labels.length > 24) {
    return { ok: false, error: 'Chart must have between 1 and 24 data points.' }
  }
  if (obj.labels.length !== obj.values.length) {
    return { ok: false, error: 'Chart "labels" and "values" arrays must have equal length.' }
  }
  if (obj.labels.some((label) => typeof label !== 'string')) {
    return { ok: false, error: 'Every chart label must be a string.' }
  }
  const labels = obj.labels.map((l: string) => l.slice(0, 40))
  const values = obj.values as number[]
  if (values.some((v) => !Number.isFinite(v) || v < 0)) {
    return { ok: false, error: 'All chart values must be finite non-negative numbers.' }
  }
  if (type === 'pie' && !values.some((value) => value > 0)) {
    return { ok: false, error: 'Pie charts require at least one positive value.' }
  }
  const title = typeof obj.title === 'string' ? obj.title.slice(0, 80) : undefined
  return { ok: true, spec: { type, title, labels, values } }
}

const CHART_COLORS = ['#7863DD', '#0EA5E9', '#10B981', '#F59E0B', '#EC4899', '#6366F1']

export function buildAccessibleChartSvg(spec: ChartSpec, accentColor = '#7863DD'): string {
  if (!/^#[\da-f]{6}$/i.test(accentColor)) accentColor = CHART_COLORS[0]
  const width = 560
  const height = spec.type === 'pie' ? Math.max(260, 64 + spec.labels.length * 22) : 260
  const padL = 48
  const padR = 24
  const padT = spec.title ? 40 : 20
  const padB = 42
  const innerW = width - padL - padR
  const innerH = height - padT - padB

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  const description =
    '<desc>' +
    esc(spec.labels.map((label, i) => label + ' ' + spec.values[i]).join(', ')) +
    '</desc>'
  const titleEl = spec.title
    ? `<text x="${padL}" y="24" font-size="14" font-weight="600" fill="#172034">${esc(spec.title)}</text>`
    : ''

  if (spec.type === 'pie') {
    const largest = Math.max(...spec.values)
    const total = spec.values.reduce((a, b) => a + b / largest, 0)
    const cx = 150
    const cy = 140
    const r = 82
    let angle = -Math.PI / 2
    const slices: string[] = []
    const legend: string[] = []

    spec.values.forEach((val, idx) => {
      const sliceAngle = (val / largest / total) * Math.PI * 2
      const x1 = cx + r * Math.cos(angle)
      const y1 = cy + r * Math.sin(angle)
      angle += sliceAngle
      const x2 = cx + r * Math.cos(angle)
      const y2 = cy + r * Math.sin(angle)
      const largeArc = sliceAngle > Math.PI ? 1 : 0
      const color = idx === 0 ? accentColor : CHART_COLORS[idx % CHART_COLORS.length]
      if (sliceAngle >= 2 * Math.PI) {
        slices.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" />`)
      } else if (val > 0)
        slices.push(
          `<path d="M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${color}" stroke="#F5F3EE" stroke-width="2" />`
        )
      const ly = 64 + idx * 22
      legend.push(
        `<rect x="275" y="${ly - 10}" width="12" height="12" rx="3" fill="${color}" />` +
          `<text x="295" y="${ly}" font-size="12" fill="#172034">${esc(spec.labels[idx])}: ${val}</text>`
      )
    })

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(spec.title || 'Pie chart')}"><title>${esc(spec.title || 'Pie chart')}</title>${description}${titleEl}${slices.join('')}${legend.join('')}</svg>`
  }

  const maxVal = Math.max(...spec.values, 1)
  const stepX = innerW / spec.values.length
  const axis = `<line x1="${padL}" y1="${padT + innerH}" x2="${padL + innerW}" y2="${padT + innerH}" stroke="#CBD5E1" stroke-width="1" />`

  if (spec.type === 'bar') {
    const barW = Math.min(44, stepX * 0.62)
    const bars = spec.values
      .map((v, i) => {
        const barH = (v / maxVal) * innerH
        const x = padL + i * stepX + (stepX - barW) / 2
        const y = padT + innerH - barH
        return (
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="4" fill="${accentColor}" opacity="0.9" />` +
          `<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="11" fill="#475569">${v}</text>` +
          `<text x="${(x + barW / 2).toFixed(1)}" y="${padT + innerH + 18}" text-anchor="middle" font-size="11" fill="#334155">${esc(spec.labels[i].slice(0, 10))}</text>`
        )
      })
      .join('')
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(spec.title || 'Bar chart')}"><title>${esc(spec.title || 'Bar chart')}</title>${description}${titleEl}${axis}${bars}</svg>`
  }

  // Line chart
  const points = spec.values.map((v, i) => {
    const x = padL + i * stepX + stepX / 2
    const y = padT + innerH - (v / maxVal) * innerH
    return { x, y, v, label: spec.labels[i] }
  })
  const pathD = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ')
  const dots = points
    .map(
      (p) =>
        `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${accentColor}" />` +
        `<text x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle" font-size="11" fill="#475569">${p.v}</text>` +
        `<text x="${p.x.toFixed(1)}" y="${padT + innerH + 18}" text-anchor="middle" font-size="11" fill="#334155">${esc(p.label.slice(0, 10))}</text>`
    )
    .join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(spec.title || 'Line chart')}"><title>${esc(spec.title || 'Line chart')}</title>${description}${titleEl}${axis}<path d="${pathD}" fill="none" stroke="${accentColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />${dots}</svg>`
}

function showError(host: HTMLElement, message: string) {
  const error = document.createElement('span')
  error.setAttribute('role', 'alert')
  error.className = 'ls-viz-error'
  error.textContent = message
  host.prepend(error)
}

function addDiagramActions(host: HTMLElement) {
  const controls = document.createElement('div')
  controls.className = 'ls-diagram-actions ls-inline-row'
  for (const format of ['svg', 'png']) {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.diagramExport = format
    button.className = 'ls-btn-secondary ls-btn-xs'
    button.textContent = 'Save ' + format.toUpperCase()
    controls.append(button)
  }
  host.append(controls)
}

let mermaidInitialized = false
let nextDiagram = 0
let katexCssLoaded = false

export async function renderVisualEnhancements(
  container: HTMLElement,
  accentColor: string,
  signal?: AbortSignal
): Promise<void> {
  // 1. Structured JSON Charts
  const chartHosts = container.querySelectorAll<HTMLElement>('.ls-chart-host')
  for (const host of chartHosts) {
    const raw = host.querySelector('code')?.textContent || ''
    const validated = validateChartSpec(raw)
    if (!validated.ok) {
      showError(host, 'Chart error. ' + validated.error)
    } else {
      const svg = buildAccessibleChartSvg(validated.spec, accentColor)
      host.innerHTML = DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true } })
      addDiagramActions(host)
    }
  }

  // 2. Lazy KaTeX Math
  const mathHosts = container.querySelectorAll<HTMLElement>('.ls-math-inline, .ls-math-block')
  if (mathHosts.length > 0) {
    try {
      const katex = (await import('katex')).default
      if (!katexCssLoaded) {
        await import('katex/dist/katex.min.css')
        katexCssLoaded = true
      }
      for (const el of mathHosts) {
        if (signal?.aborted) return
        const tex = el.textContent || ''
        const displayMode = el.dataset.display === '1'
        try {
          const rendered = katex.renderToString(tex, {
            displayMode,
            throwOnError: false,
            strict: false,
            trust: false,
            maxSize: 50,
            maxExpand: 500,
          })
          el.innerHTML = DOMPurify.sanitize(rendered)
        } catch (err) {
          showError(el, err instanceof Error ? err.message : 'Invalid TeX')
        }
      }
    } catch {
      // Fallback leaves plain TeX text visible
    }
  }

  // 3. Lazy Mermaid Diagrams (strict security)
  if (signal?.aborted) return
  const mermaidHosts = container.querySelectorAll<HTMLElement>('.ls-mermaid-host')
  if (mermaidHosts.length > 0) {
    try {
      const mermaid = (await import('mermaid')).default
      if (!mermaidInitialized) {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'stricter',
          suppressErrorRendering: true,
          imageLabels: false,
          deterministic: true,
          output: { cssVariables: false, dataAst: false },
          limits: {
            maxSourceLength: 32000,
            maxEdges: 350,
            maxNodes: 300,
            maxDepth: 30,
            maxOutputLength: 2_000_000,
          },
          theme: 'neutral',
          fontFamily: 'system-ui, sans-serif',
        })
        mermaidInitialized = true
      }
      for (const host of mermaidHosts) {
        if (signal?.aborted) return
        const code = host.querySelector('code')?.textContent || ''
        const renderId = 'ls-mmd-' + ++nextDiagram
        try {
          const { svg } = await mermaid.render(renderId, code)
          if (signal?.aborted) return
          const frame = document.createElement('div')
          frame.className = 'ls-diagram-frame'
          frame.innerHTML = DOMPurify.sanitize(svg, {
            USE_PROFILES: { svg: true, svgFilters: true },
            FORBID_TAGS: ['foreignObject', 'image', 'use', 'style', 'animate', 'set'],
            FORBID_ATTR: ['href', 'xlink:href'],
          })
          host.replaceChildren(frame)
          addDiagramActions(host)
        } catch (err) {
          if (!signal?.aborted) {
            showError(host, err instanceof Error ? err.message : 'Invalid Mermaid diagram syntax.')
          }
        }
      }
    } catch {
      // Fallback keeps code block visible
    }
  }
}
