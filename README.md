<div align="center">
  <img src="public/assets/livesyn-symbol.svg" width="64" alt="LiveSyn symbol" />
  <h1>LiveSyn</h1>
  <p><strong>Words, beautifully in sync.</strong></p>
  <p>A local-first Markdown studio for drafting, reviewing AI suggestions and publishing documents.</p>

[![Version](https://img.shields.io/badge/version-1.0.0-A63B23)](CHANGELOG.md)
[![Live on Vercel](https://img.shields.io/badge/Vercel-live-252820?logo=vercel)](https://livesyn.vercel.app/)
[![Quality](https://github.com/invalid-52/livesyn/actions/workflows/quality.yml/badge.svg?branch=main)](https://github.com/invalid-52/livesyn/actions/workflows/quality.yml)
[![React](https://img.shields.io/badge/React-19-344A39)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-395679)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-65568D)](https://vite.dev/)

[Live demo](https://livesyn.vercel.app/) · [Documentation](#getting-started) · [Report a bug](https://github.com/invalid-52/livesyn/issues/new?title=Bug%20report) · [Request a feature](https://github.com/invalid-52/livesyn/issues/new?title=Feature%20request)

</div>

![LiveSyn landing page with the original folded-paper artwork](docs/screenshots/landing.webp)

## Overview

Write Markdown on the left and see a typeset document on the right. Change the typography without editing the source, keep snapshots as you work and export a finished draft straight from the browser. The editor, preview, transforms and exports work without an AI key.

[Open the studio](https://livesyn.vercel.app/studio) to try the sample. Use **New document** for a blank page. Work stays in the browser profile where you created it.

[Features](#inside-the-studio) · [Formats](#import-and-export) · [Architecture](#architecture) · [Deployment](#deploy-on-vercel) · [Privacy](#security-and-privacy)

## Application preview

![LiveSyn split workspace showing the editor, library and synchronized preview](docs/screenshots/workspace.webp)

<details>
<summary><strong>Preview, StyleForge and dark mode</strong></summary>

| Diagrams and charts                                | Document typography                             |
| -------------------------------------------------- | ----------------------------------------------- |
| ![Document preview](docs/screenshots/preview.webp) | ![StyleForge](docs/screenshots/styleforge.webp) |

![Dark workspace with an independently styled document](docs/screenshots/dark.webp)

</details>

<details>
<summary><strong>AI review and export options</strong></summary>

![Reviewing a grammar suggestion for a sample field journal](docs/screenshots/ai-review.webp)

![Document export dialog](docs/screenshots/export.webp)

</details>

<details>
<summary><strong>Mobile editor and preview</strong></summary>

<p align="center">
  <img width="300" src="docs/screenshots/mobile.webp" alt="Editing in a 390 pixel viewport" />
  <img width="300" src="docs/screenshots/mobile-preview.webp" alt="Preview tab on a phone" />
</p>

</details>

## Inside the studio

| Tool                     | What you can do                                                                                                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Editor**               | Use CodeMirror syntax highlighting, formatting controls, slash commands, a table builder, a link editor and a searchable outline. Resize the split or switch to Edit, Preview or Focus.       |
| **Library and TimeLens** | Start from a template, rename or duplicate documents, autosave edits, compare snapshots and restore a revision.                                                                               |
| **StyleForge**           | Start with Editorial Atelier, Clean Report, Academic, Developer Docs, Minimal or Dark Folio. Adjust type, line spacing, margins, accents and paper size. Save or transfer a JSON preset.      |
| **Transform**            | Change selection case and punctuation, or review matches before replacing words. Protected searches skip code, URLs, math and marked glossary terms. Regex searches run in a separate worker. |
| **Intel**                | Check reading time and an approximate readability score. Find broken heading links, missing image descriptions, duplicate headings and preferred terms.                                       |
| **Visualization**        | Render Mermaid diagrams, KaTeX math and JSON bar, line or pie charts. Save diagrams and charts as SVG or PNG.                                                                                 |

### Synapse AI

Select a passage or choose the current document. Open **Synapse AI** and choose clarity, grammar, tone, summary, expansion, translation, structured notes, README, Mermaid, table or custom instructions. Inspect the text in the confirmation panel before sending it.

Groq returns a proposed edit through the server. Compare the original and suggested lines, reject individual changes, apply accepted changes or discard the proposal. If the source changes during review, start a new request so an old suggestion cannot replace a newer edit.

### Try it

Paste the example into a document to compare a diagram, a chart and a formula in one preview. The values are illustrative.

````markdown
# Reading log

- [x] Collect chapters
- [ ] Review ==chapter two==

The total reading time is $t = t_1 + t_2$.

```mermaid
flowchart LR
  Draft --> Review --> Publish
```

```chart
{"type":"bar","title":"Pages read","labels":["Mon","Tue","Wed"],"values":[12,18,9]}
```
````

### Keyboard shortcuts

| Shortcut                    | Action                                  |
| --------------------------- | --------------------------------------- |
| Ctrl / ⌘ + K                | Search commands, headings and documents |
| Ctrl / ⌘ + S                | Save a local snapshot                   |
| Ctrl / ⌘ + F in the editor  | Find and replace                        |
| Ctrl / ⌘ + Z                | Undo                                    |
| Ctrl + Y or ⌘ + Shift + Z   | Redo                                    |
| `/` in the editor           | Insert a Markdown snippet               |
| Left / Right on the divider | Adjust split width                      |
| Escape                      | Dismiss the current dialog              |

## Import and export

| Input                            | Result                           | Notes                                                      |
| -------------------------------- | -------------------------------- | ---------------------------------------------------------- |
| UTF-8 `.md`, `.markdown`, `.txt` | Local document                   | Import or drop a file up to 2 MiB                          |
| Pasted HTML                      | Markdown                         | Lossy conversion replaces the current text                 |
| Markdown                         | Markdown, plain text, HTML, DOCX | Copy source or sanitized HTML to the clipboard             |
| Styled preview                   | Print or PDF                     | Select a PDF destination in the browser print dialog       |
| Mermaid or chart                 | SVG, PNG                         | Use the buttons below the rendered graphic                 |
| Batch of text files              | ZIP                              | HTML and text for up to 25 files, 2 MiB each               |
| Workspace or custom theme        | JSON                             | Workspace backups up to 32 MiB, theme imports up to 64 KiB |

## Architecture

```mermaid
flowchart TD
  UI[React studio] --> CM[CodeMirror 6]
  CM --> MD[Markdown source]
  MD --> Store[(IndexedDB)]
  Store --> UI
  MD --> Parse[Marked and DOMPurify]
  Parse --> Preview[Document preview]
  Style[StyleForge] --> Preview
  Preview --> Visuals[Mermaid, KaTeX and SVG charts]
  Preview --> Print[Print or PDF]
  MD --> Export[Local document exports]
  Parse --> Export
  MD --> Consent[Selection or document confirmation]
  Consent --> API[POST /api/ai]
  API --> Guard[Validate input and check limits]
  Guard --> Groq[Groq]
  Groq --> Stream[Validate and stream suggestion]
  Stream --> Review[Compare changes]
  Review -->|Accepted edits| MD
```

The Vite application uses React, TypeScript, CodeMirror, Marked and DOMPurify. IndexedDB access goes through `idb`. The diagram renderer, KaTeX, DOCX and ZIP modules load on demand. The Vercel function and local Vite middleware share the request handler.

| Path                                                                           | Responsibility                                                               |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| [src/App.tsx](src/App.tsx)                                                     | Workspace layout, commands and active document                               |
| [src/features](src/features)                                                   | Editor, preview, document storage, themes, transformations, AI and exports   |
| [src/shared](src/shared) · [src/themes](src/themes) · [src/styles](src/styles) | Shared types, sample documents, saving, presets and visual design            |
| [api/ai.ts](api/ai.ts) · [src/api](src/api)                                    | Server entry point, request validation, provider calls and response handling |
| [src/test](src/test) · [e2e](e2e)                                              | Vitest suites and Playwright browser tests                                   |

## Getting started

Use Node.js 26 and npm. The application also supports Node.js 24.

```sh
git clone https://github.com/invalid-52/livesyn.git
cd livesyn
npm ci
npm run dev
```

Open the local URL printed by Vite. Visit `/studio` to skip the landing page.

### Groq configuration

AI is optional. Copy [.env.example](.env.example) to `.env.local` for local use, supply a development key from the [Groq console](https://console.groq.com/keys) and restart Vite. Leave unused entries empty. Keep every variable below server-side.

| Variable                       | Purpose                                                |
| ------------------------------ | ------------------------------------------------------ |
| `AI_API_KEY` or `GROQ_API_KEY` | Provider credential. The first name takes precedence.  |
| `AI_MODEL`                     | A chat model available to your account                 |
| `AI_BASE_URL`                  | HTTPS provider API root, defaulting to Groq            |
| `AI_ALLOWED_HOSTS`             | Comma-separated permitted provider hostnames           |
| `AI_RATE_LIMIT_PER_MIN`        | Sliding request limit per client on a running instance |
| `AI_DAILY_REQUEST_BUDGET`      | Daily request budget per instance                      |
| `AI_MAX_INPUT_CHARS`           | Maximum source text length                             |
| `AI_TIMEOUT_MS`                | Request deadline including streaming                   |

### Scripts and testing

| Command                                   | Purpose                                                            |
| ----------------------------------------- | ------------------------------------------------------------------ |
| `npm run dev`                             | Start the application and local API                                |
| `npm run format` / `npm run format:check` | Write or verify Prettier formatting                                |
| `npm run lint` / `npm run typecheck`      | Check ESLint rules and TypeScript                                  |
| `npm test` / `npm run test:watch`         | Run Vitest once or in watch mode                                   |
| `npm run build` / `npm run preview`       | Build into `dist` or serve the production build with the local API |
| `npm run test:e2e`                        | Run Playwright against a production build                          |

Run `npx playwright install chromium --only-shell` before the first browser test and `npm run build` after changing the source. The [quality workflow](.github/workflows/quality.yml) runs on pushes and pull requests to `main`. It uses simulated AI responses without provider credentials. The browser suite exercises eight viewport widths from 320 to 1920 pixels and includes automated axe checks.

## Deploy on Vercel

1. Import your GitHub repository into Vercel and use `main` as the production branch.
2. Select Vite, install with `npm ci`, build with `npm run build` and publish `dist`. Keep [the API entry point](api/ai.ts) at the project root under `api/`.
3. Set sensitive provider variables in the trusted production environment and deploy. Use separate credentials for trusted development if necessary.
4. Check `/studio` after a direct refresh, verify `GET /api/ai` and review a synthetic correction before accepting edits. [vercel.json](vercel.json) rewrites only the studio route. Vercel handles Git deployments independently of CI.

## Security and privacy

Your library is stored in the current browser profile. Back up important work before clearing site data or switching devices. Remote images are blocked by default. Confirming an AI request transmits the chosen content, instructions and matching protected glossary terms to the configured provider. Review the [security guide](SECURITY.md) before hosting a public instance.

### Known limitations

- TimeLens retains up to 30 snapshots per document. Multiple tabs do not reconcile simultaneous edits.
- DOCX and standalone HTML retain some math and diagrams as source. Use print or a separate diagram download for visual fidelity.
- Readability uses an English-language heuristic. Plain text and pasted HTML conversions are approximate.
- AI availability depends on provider capacity and credentials. Per-instance throttling does not enforce a global spending limit.

### Roadmap

Possible next steps include cross-tab conflict handling, richer visual exports and a shared usage counter for larger deployments.

## Contributing and licenses

See [Contributing](CONTRIBUTING.md), the [changelog](CHANGELOG.md) and [private reporting instructions](SECURITY.md). This repository does not specify a license for the application code. Dependencies and bundled fonts retain their own [licenses and notices](public/third-party-notices.txt).

---

<div align="center">
  <strong>LiveSyn</strong><br/>
  <em>Words, beautifully in sync.</em><br/>
  Crafted by <strong>RHLIVERSE</strong><br/>
  <a href="https://github.com/invalid-52/livesyn">GitHub</a> · <a href="https://livesyn.vercel.app/">Live demo</a>
</div>
