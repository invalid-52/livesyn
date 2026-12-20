# Changelog

LiveSyn follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses semantic versions.

## [1.0.0] — 2026-12-20

### Added

- Compose Markdown in CodeMirror with synchronized preview, an outline, templates, keyboard commands and a distraction-free view.
- Customize a document with six StyleForge presets, typography controls and portable JSON themes.
- Compare TimeLens snapshots, restore revisions and transfer a workspace through a JSON backup.
- Preview Mermaid diagrams, KaTeX equations, tables and JSON charts. Download diagrams as PNG or SVG.
- Review optional Groq edits for a passage or document and accept individual changes.
- Export Markdown, plain text, standalone HTML and DOCX, print to PDF or convert a batch to a ZIP.

### Changed

- Load the editor, diagram engine, math renderer and document exporters on demand.
- Use locally hosted fonts and compressed WebP artwork.
- Run formatting, linting, type checks, unit tests, builds and browser checks on GitHub Actions.

### Fixed

- Preserve pending writes when changing documents and separate undo histories.
- Retain local documents and snapshots during backup import.
- Keep diagram and equation source intact through sanitization.
- Respect keyboard navigation, reduced motion and compact screens.

### Security

- Keep provider credentials server-side. Validate requests and bound body size, response length, time and per-instance usage.
- Require consent before AI transmission. Reject incomplete responses and stale proposals.
- Escape raw HTML, sanitize rendered content, block remote images by default and isolate replacement searches in a worker.
- Update the build, testing and rendering dependencies flagged by the initial audit.

### Known limitations

Browser storage is local to an origin and profile. Large backups must be split into individual document exports. Static exports retain some visual blocks as source. Rate limits are per running instance.

[1.0.0]: https://github.com/invalid-52/livesyn/tree/v1.0.0
