export interface DocumentTemplate {
  id: string
  name: string
  description: string
  themeId: string
  content: string
}

export const SAMPLE_DOCUMENT = `# The art of *writing.*

A quiet space for ideas to take shape. LiveSyn brings clarity to every stage of your writing, transformation, and publishing workflow.

## Make it yours

- Write in Markdown with synchronized live preview
- Refine passages with reversible precision
- Visualize diagrams, equations, and structured data
- Publish cleanly to Markdown, HTML, Print PDF, and DOCX

> Good writing deserves good form.

## Architecture Overview

\`\`\`mermaid
flowchart LR
  Source["Markdown Source"] --> Engine["Sanitized Parser"]
  Engine --> Canvas["Porcelain Preview"]
  Engine --> Intel["Visual Intelligence"]
  Canvas --> Export["Universal Export"]
\`\`\`

## Quantitative Summary

\`\`\`chart
{
  "type": "bar",
  "title": "Workflow Latency (ms)",
  "labels": ["Parse", "Sanitize", "Render", "Snapshot"],
  "values": [4, 3, 8, 5]
}
\`\`\`

## Mathematical Notation

Inline energy-mass equivalence $E = mc^2$ and display Gaussian integral:

$$
\\int_{-\\infty}^{\\infty} e^{-x^2} dx = \\sqrt{\\pi}
$$

## Feature Matrix

| Module | Capability | Status |
|---|---|---|
| Canvas | CodeMirror 6 + GFM + Scroll Sync | Ready |
| StyleForge | 6 Themes + Custom JSON | Ready |
| Precision Transform | Bounded Regex + Glossary | Ready |
| TimeLens | Local Snapshots + Diff | Ready |

## Next steps

- [x] Open the studio workspace
- [ ] Customize appearance in StyleForge
- [ ] Try ==inline highlight== or slash commands (\`/\`)
- [ ] Export your work via [Architecture Overview](#architecture-overview)
`

export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'tpl-readme',
    name: 'Project README',
    description: 'Project overview with setup instructions and architecture.',
    themeId: 'developer-docs',
    content: `# Project Name

Concise one-line description of what this project does and why it exists.

## Key Features

- **Fast**: Designed for low-latency local execution
- **Safe**: Strict input validation and zero external tracking
- **Portable**: Standard formats with clean exports

## Quick Start

\`\`\`bash
npm install
npm run dev
\`\`\`

## Architecture

| Layer | Responsibility |
|---|---|
| Core | Parsing and state management |
| UI | Accessible responsive views |
| Export | Standards-compliant output |

## License

Specify your license terms here.
`,
  },
  {
    id: 'tpl-spec',
    name: 'Technical Specification',
    description: 'Engineering RFC with goals, a system diagram and open questions.',
    themeId: 'clean-report',
    content: `# RFC: System Design Specification

**Status:** Draft\x20\x20
**Author:** Engineering Team\x20\x20

## 1. Context & Problem

Describe the problem statement and constraints clearly.

## 2. Goals & Non-Goals

### Goals
- Deterministic, testable behavior
- Graceful degradation when offline

### Non-Goals
- Real-time multi-user locking in v1

## 3. Data Flow

\`\`\`mermaid
sequenceDiagram
  participant User
  participant Editor
  participant Store
  User->>Editor: Edit Markdown
  Editor->>Store: Debounced Autosave
  Store-->>Editor: Saved Snapshot
\`\`\`

## 4. Open Questions

1. What retention window should snapshots use?
2. Which export formats are required at launch?
`,
  },
  {
    id: 'tpl-research',
    name: 'Research Notes',
    description: 'Academic notes with math blocks and structured findings.',
    themeId: 'academic',
    content: `# Research Synthesis: Signal & Structure

## Abstract

A concise summary of the hypothesis, methodology, and primary observations.

## Formulation

Given input sequence $x_1, x_2, \\dots, x_n$, the normalized score is:

$$
S(x) = \\frac{1}{n} \\sum_{i=1}^{n} w_i x_i
$$

## Key Findings

> Clarity emerges when structure is explicit rather than implied.

- Observation A: Latency remains sub-linear under bounded input.
- Observation B: Local-first storage eliminates network jitter.
`,
  },
  {
    id: 'tpl-brief',
    name: 'Editorial Brief',
    description: 'Long-form essay or publication draft with porcelain editorial typography.',
    themeId: 'editorial',
    content: `# On Deliberate Tools

Most software optimizes for noise. The best writing instruments optimize for **attention**.

## The Case for Quiet Interfaces

When the chrome recedes, the structure of an argument becomes visible. Headings act as load-bearing beams; paragraphs carry rhythm.

> Good typography is invisible until it is absent.

## Closing Thought

Write first, refine with intent, and keep ownership of your words.
`,
  },
]
