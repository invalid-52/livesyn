import { useState } from 'react'
import { BrandMark } from '../../shared/BrandMark'
import { parseMarkdown } from '../preview/markdownEngine'

interface HeroViewProps {
  onOpenStudio: () => void
  onTrySample: () => void
  onOpenPrivacy: () => void
}

const MINI_SAMPLE = `# Morning *notes*\n\nWrite in plain text. **Publish** with quiet confidence.\n\n> Good writing deserves good form.`

export function HeroView({ onOpenStudio, onTrySample, onOpenPrivacy }: HeroViewProps) {
  const [miniSource, setMiniSource] = useState(MINI_SAMPLE)
  const miniHtml = parseMarkdown(miniSource).html

  return (
    <div className="ls-atelier-shell">
      <header className="ls-atelier-top">
        <div className="ls-brand-lockup">
          <span className="ls-brand-mark">
            <BrandMark size={30} />
          </span>
          <span className="ls-brand-word">LiveSyn</span>
        </div>

        <nav className="ls-atelier-nav" aria-label="Primary">
          <button type="button" className="ls-nav-link" onClick={onOpenStudio}>
            Studio
          </button>
          <a href="#atelier-features" className="ls-nav-link">
            Features
          </a>
          <button type="button" className="ls-nav-link" onClick={onOpenPrivacy}>
            Privacy
          </button>
        </nav>

        <button type="button" className="ls-btn-forest" onClick={onOpenStudio}>
          Open studio <span aria-hidden="true">↗</span>
        </button>
      </header>

      <main>
        <section className="ls-atelier-hero">
          <div className="ls-hero-copy ls-anim-enter-1">
            <div className="ls-eyebrow">Markdown, reimagined.</div>
            <h1 className="ls-atelier-h1">
              Words,
              <br />
              beautifully
              <br />
              <em>in sync.</em>
            </h1>
            <p className="ls-atelier-intro">
              A considered space to write, refine and publish. Turn plain Markdown into something
              worth sharing.
            </p>
            <div className="ls-hero-actions">
              <button type="button" className="ls-btn-terracotta" onClick={onOpenStudio}>
                Start writing <span aria-hidden="true">→</span>
              </button>
              <button type="button" className="ls-btn-outline" onClick={onTrySample}>
                Explore the studio
              </button>
            </div>
            <p className="ls-product-note">Local-first writing. Optional AI. Yours by design.</p>
          </div>

          <figure className="ls-hero-figure ls-anim-enter-2">
            <div className="ls-art-frame">
              <img
                src="/assets/editorial-paper-hero.webp"
                fetchPriority="high"
                width={1536}
                height={1024}
                alt="Sculptural folded cream paper resting on warm sandstone beside amber and deep forest glass"
              />
            </div>
            <figcaption className="ls-art-caption">
              <span>From raw syntax to refined form.</span>
              <span>LiveSyn</span>
            </figcaption>
          </figure>
        </section>

        {/* Under-the-fold live interactive sample */}
        <section
          className="ls-hero-demo ls-anim-enter-3"
          aria-label="Interactive Markdown preview sample"
        >
          <div className="ls-demo-head">
            <span className="ls-eyebrow" style={{ margin: 0 }}>
              Live Synchronization
            </span>
            <span className="ls-help-text">Edit the source to see the paper update.</span>
          </div>
          <div className="ls-demo-grid">
            <textarea
              className="ls-demo-source"
              value={miniSource}
              onChange={(e) => setMiniSource(e.target.value)}
              rows={6}
              aria-label="Interactive Markdown sample input"
            />
            <div
              className="ls-demo-sheet ls-paper-body"
              dangerouslySetInnerHTML={{ __html: miniHtml }}
              aria-label="Interactive sample preview"
            />
          </div>
        </section>

        <section className="ls-feature-strip ls-anim-enter-3" id="atelier-features">
          <div className="ls-feature-col">
            <span className="ls-feature-sym" aria-hidden="true">
              Aa
            </span>
            <div>
              <h2>Write with clarity</h2>
              <p>Live Markdown, elegant previews and a canvas that stays out of your way.</p>
            </div>
          </div>
          <div className="ls-feature-col">
            <span className="ls-feature-sym" aria-hidden="true">
              ✳
            </span>
            <div>
              <h2>Refine with intention</h2>
              <p>Word-level transforms, custom styles and AI suggestions you control.</p>
            </div>
          </div>
          <div className="ls-feature-col">
            <span className="ls-feature-sym" aria-hidden="true">
              ↗
            </span>
            <div>
              <h2>Publish beautifully</h2>
              <p>Turn your work into polished documents in the format you need.</p>
            </div>
          </div>
        </section>
      </main>

      <footer className="ls-atelier-footer">
        <span>
          Crafted by <b>RHLIVERSE</b>
        </span>
        <span>LiveSyn · Intelligent Markdown Studio</span>
      </footer>
    </div>
  )
}
