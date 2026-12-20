import React, { useRef, useState } from 'react'
import { Download, Upload, Plus } from 'lucide-react'
import type { DocumentThemeConfig } from '../../shared/types'
import { BUILTIN_THEMES, validateThemeJson } from '../../themes/presets'
import { downloadBlob, ensureExtension } from '../export/exportEngine'

interface StyleForgePanelProps {
  activeTheme: DocumentThemeConfig
  customThemes: DocumentThemeConfig[]
  onSelectTheme: (themeId: string) => void
  onUpdateCustomTheme: (theme: DocumentThemeConfig) => void
  onSaveAsPreset: (theme: DocumentThemeConfig) => void
  onNotify: (msg: string) => void
}

export function StyleForgePanel({
  activeTheme,
  customThemes,
  onSelectTheme,
  onUpdateCustomTheme,
  onSaveAsPreset,
  onNotify,
}: StyleForgePanelProps) {
  const [presetName, setPresetName] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const allThemes = [...BUILTIN_THEMES, ...customThemes]

  const patch = (partial: Partial<DocumentThemeConfig>) => {
    const updated: DocumentThemeConfig = {
      ...activeTheme,
      ...partial,
      id: activeTheme.isCustom ? activeTheme.id : `custom-${Date.now()}`,
      name: activeTheme.isCustom ? activeTheme.name : `${activeTheme.name} (Custom)`,
      isCustom: true,
    }
    onUpdateCustomTheme(updated)
  }

  const handleSavePreset = () => {
    const name = presetName.trim() || `${activeTheme.name} Copy`
    const saved: DocumentThemeConfig = {
      ...activeTheme,
      id: `custom-${Date.now()}`,
      name,
      isCustom: true,
    }
    onSaveAsPreset(saved)
    setPresetName('')
    onNotify(`Saved theme "${name}"`)
  }

  const handleExportJson = () => {
    const json = JSON.stringify(activeTheme, null, 2)
    downloadBlob(
      new Blob([json], { type: 'application/json' }),
      ensureExtension(activeTheme.name, 'json')
    )
    onNotify('Exported StyleForge theme JSON')
  }

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 64 * 1024 || !/\.json$/i.test(file.name)) {
      onNotify('Choose a theme JSON file up to 64 KB.')
      return
    }
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const res = validateThemeJson(parsed)
      if (!res.valid || !res.theme) {
        onNotify(res.error || 'Invalid theme JSON')
        return
      }
      onSaveAsPreset({ ...res.theme, id: `custom-${Date.now()}` })
      onNotify(`Imported theme "${res.theme.name}"`)
    } catch {
      onNotify('Failed to parse theme JSON file')
    }
  }

  return (
    <div className="ls-panel-stack">
      <div className="ls-field">
        <label htmlFor="sf-theme">Document theme</label>
        <select
          id="sf-theme"
          value={activeTheme.id}
          onChange={(e) => onSelectTheme(e.target.value)}
        >
          {allThemes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      <div className="ls-field-grid">
        <div className="ls-field">
          <label htmlFor="sf-font">Typeface</label>
          <select
            id="sf-font"
            value={activeTheme.fontFamily}
            onChange={(e) =>
              patch({ fontFamily: e.target.value as DocumentThemeConfig['fontFamily'] })
            }
          >
            <option value="serif">Serif (Editorial)</option>
            <option value="sans">Sans (Clean)</option>
            <option value="mono">Mono (Technical)</option>
          </select>
        </div>

        <div className="ls-field">
          <label htmlFor="sf-size">Text size ({activeTheme.fontSizePx}px)</label>
          <input
            id="sf-size"
            type="range"
            min={12}
            max={26}
            value={activeTheme.fontSizePx}
            onChange={(e) => patch({ fontSizePx: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="ls-field-grid">
        <div className="ls-field">
          <label htmlFor="sf-lh">Line height ({activeTheme.lineHeight})</label>
          <input
            id="sf-lh"
            type="range"
            min={1.2}
            max={2.4}
            step={0.01}
            value={activeTheme.lineHeight}
            onChange={(e) => patch({ lineHeight: Number(e.target.value) })}
          />
        </div>

        <div className="ls-field">
          <label htmlFor="sf-width">Width ({activeTheme.maxWidthPx}px)</label>
          <input
            id="sf-width"
            type="range"
            min={480}
            max={1100}
            step={20}
            value={activeTheme.maxWidthPx}
            onChange={(e) => patch({ maxWidthPx: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="ls-field-grid">
        <div className="ls-field">
          <label htmlFor="sf-margin">Margin ({activeTheme.pageMarginPx}px)</label>
          <input
            id="sf-margin"
            type="range"
            min={16}
            max={96}
            step={2}
            value={activeTheme.pageMarginPx}
            onChange={(e) => patch({ pageMarginPx: Number(e.target.value) })}
          />
        </div>

        <div className="ls-field">
          <label htmlFor="sf-hscale">Heading scale ({activeTheme.headingScale}×)</label>
          <input
            id="sf-hscale"
            type="range"
            min={0.85}
            max={1.4}
            step={0.01}
            value={activeTheme.headingScale}
            onChange={(e) => patch({ headingScale: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="ls-field-grid">
        <div className="ls-field">
          <label htmlFor="sf-accent">Accent</label>
          <input
            id="sf-accent"
            type="color"
            value={activeTheme.accentColor}
            onChange={(e) => patch({ accentColor: e.target.value })}
          />
        </div>

        <div className="ls-field">
          <label htmlFor="sf-page">Page size</label>
          <select
            id="sf-page"
            value={activeTheme.pageSize}
            onChange={(e) => patch({ pageSize: e.target.value as 'A4' | 'Letter' })}
          >
            <option value="A4">A4</option>
            <option value="Letter">Letter</option>
          </select>
        </div>
      </div>

      <div className="ls-field-grid">
        <div className="ls-field">
          <label htmlFor="sf-link">Link style</label>
          <select
            id="sf-link"
            value={activeTheme.linkStyle}
            onChange={(e) =>
              patch({ linkStyle: e.target.value as DocumentThemeConfig['linkStyle'] })
            }
          >
            <option value="underline">Underline</option>
            <option value="accent">Accent</option>
            <option value="subtle">Subtle</option>
          </select>
        </div>

        <div className="ls-field">
          <label htmlFor="sf-quote">Blockquote</label>
          <select
            id="sf-quote"
            value={activeTheme.blockquoteStyle}
            onChange={(e) =>
              patch({ blockquoteStyle: e.target.value as DocumentThemeConfig['blockquoteStyle'] })
            }
          >
            <option value="synaptic">Synaptic</option>
            <option value="bordered">Bordered</option>
            <option value="minimal">Minimal</option>
          </select>
        </div>
      </div>

      <label className="ls-checkbox">
        <input
          type="checkbox"
          checked={activeTheme.showPageBreaks}
          onChange={(e) => patch({ showPageBreaks: e.target.checked })}
        />
        <span>Show print page break guides</span>
      </label>

      <div className="ls-divider" />

      <div className="ls-field">
        <label htmlFor="sf-preset-name">Save custom preset</label>
        <div className="ls-inline-row">
          <input
            id="sf-preset-name"
            maxLength={48}
            type="text"
            placeholder="Preset name..."
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
          />
          <button type="button" className="ls-btn-primary ls-btn-sm" onClick={handleSavePreset}>
            <Plus size={14} /> Save
          </button>
        </div>
      </div>

      <div className="ls-inline-row">
        <button type="button" className="ls-btn-secondary ls-btn-sm" onClick={handleExportJson}>
          <Download size={14} /> Export JSON
        </button>
        <button
          type="button"
          className="ls-btn-secondary ls-btn-sm"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={14} /> Import JSON
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={handleImportJson}
        />
      </div>
    </div>
  )
}
