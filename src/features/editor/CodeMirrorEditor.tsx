import { useEffect, useImperativeHandle, useLayoutEffect, useRef, forwardRef } from 'react'
import { Annotation, EditorState, Compartment } from '@codemirror/state'
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  placeholder as cmPlaceholder,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, undo, redo } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { HighlightStyle, bracketMatching, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { search, searchKeymap, openSearchPanel } from '@codemirror/search'
import type { AppThemeMode } from '../../shared/types'

export interface EditorHandle {
  focus: () => void
  getSelection: () => { from: number; to: number; text: string }
  wrapSelection: (prefix: string, suffix: string, fallbackPlaceholder?: string) => void
  formatHeading: (level: 1 | 2) => void
  insertAtCursor: (snippet: string) => void
  replaceRange: (from: number, to: number, text: string) => void
  scrollToLine: (line: number) => void
  openFindReplace: () => void
  triggerUndo: () => void
  triggerRedo: () => void
}

interface CodeMirrorEditorProps {
  value: string
  onChange: (nextValue: string) => void
  onSelectionChange?: (
    selectedText: string,
    from: number,
    to: number,
    coords?: { top: number; left: number } | null
  ) => void
  onScrollLine?: (line: number) => void
  onSlashTrigger?: (coords: { top: number; left: number } | null, cursorPos: number) => void
  appTheme: AppThemeMode
  showLineNumbers: boolean
  wordWrap: boolean
  placeholderText?: string
}

const fromWorkspace = Annotation.define<boolean>()

const atelierLightHighlight = HighlightStyle.define([
  { tag: tags.heading, color: '#9C3926', fontWeight: '600' },
  { tag: tags.strong, color: '#252820', fontWeight: '700' },
  { tag: tags.emphasis, color: '#252820', fontStyle: 'italic' },
  { tag: tags.quote, color: '#42664C', fontStyle: 'italic' },
  { tag: tags.link, color: '#A63B23', textDecoration: 'underline' },
  { tag: tags.url, color: '#686C60' },
  { tag: tags.monospace, color: '#344A39' },
  { tag: tags.processingInstruction, color: '#A63B23' },
  { tag: tags.meta, color: '#686C60' },
])

const atelierDarkHighlight = HighlightStyle.define([
  { tag: tags.heading, color: '#EF937C', fontWeight: '600' },
  { tag: tags.strong, color: '#F6F2E9', fontWeight: '700' },
  { tag: tags.emphasis, color: '#F6F2E9', fontStyle: 'italic' },
  { tag: tags.quote, color: '#A7B6A0', fontStyle: 'italic' },
  { tag: tags.link, color: '#EF937C', textDecoration: 'underline' },
  { tag: tags.url, color: '#BDC2B2' },
  { tag: tags.monospace, color: '#A7B6A0' },
  { tag: tags.processingInstruction, color: '#EF937C' },
  { tag: tags.meta, color: '#BDC2B2' },
])

const atelierLightTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#FFFCF6',
      color: '#252820',
      height: '100%',
      fontSize: '14.5px',
      fontFamily: '"DM Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    },
    '.cm-scroller': {
      overflow: 'auto',
      lineHeight: '1.85',
      padding: '18px 0',
    },
    '.cm-content': {
      padding: '0 22px',
      caretColor: '#A63B23',
    },
    '.cm-gutters': {
      backgroundColor: '#FFFCF6',
      color: '#686C60',
      borderRight: '1px solid #EAE4D8',
      paddingRight: '8px',
      fontSize: '11.5px',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#F6F2E9',
      color: '#A63B23',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(232, 223, 208, 0.35)',
    },
    '&.cm-focused .cm-selectionBackground, ::selection': {
      backgroundColor: '#F3E4C9',
    },
    '.cm-cursor': {
      borderLeftColor: '#A63B23',
      borderLeftWidth: '2px',
    },
  },
  { dark: false }
)

const atelierDarkTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#2A3128',
      color: '#F6F2E9',
      height: '100%',
      fontSize: '14.5px',
      fontFamily: '"DM Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    },
    '.cm-scroller': {
      overflow: 'auto',
      lineHeight: '1.85',
      padding: '18px 0',
    },
    '.cm-content': {
      padding: '0 22px',
      caretColor: '#EF937C',
    },
    '.cm-gutters': {
      backgroundColor: '#2A3128',
      color: '#BDC2B2',
      borderRight: '1px solid #3D463B',
      paddingRight: '8px',
      fontSize: '11.5px',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#222820',
      color: '#EF937C',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(167, 182, 160, 0.08)',
    },
    '&.cm-focused .cm-selectionBackground, ::selection': {
      backgroundColor: 'rgba(239, 147, 124, 0.25)',
    },
    '.cm-cursor': {
      borderLeftColor: '#EF937C',
      borderLeftWidth: '2px',
    },
  },
  { dark: true }
)

export const CodeMirrorEditor = forwardRef<EditorHandle, CodeMirrorEditorProps>(
  function CodeMirrorEditor(
    {
      value,
      onChange,
      onSelectionChange,
      onScrollLine,
      onSlashTrigger,
      appTheme,
      showLineNumbers,
      wordWrap,
      placeholderText = 'Start writing in Markdown… Type / for blocks',
    },
    ref
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null)
    const viewRef = useRef<EditorView | null>(null)
    const onChangeRef = useRef(onChange)
    const onSelectionRef = useRef(onSelectionChange)
    const onScrollLineRef = useRef(onScrollLine)
    const onSlashRef = useRef(onSlashTrigger)

    useLayoutEffect(() => {
      onChangeRef.current = onChange
      onSelectionRef.current = onSelectionChange
      onScrollLineRef.current = onScrollLine
      onSlashRef.current = onSlashTrigger
    })

    const themeComp = useRef(new Compartment()).current
    const lineNumComp = useRef(new Compartment()).current
    const wrapComp = useRef(new Compartment()).current

    const getThemeExt = (mode: AppThemeMode) =>
      mode === 'dark'
        ? [syntaxHighlighting(atelierDarkHighlight), atelierDarkTheme]
        : [syntaxHighlighting(atelierLightHighlight), atelierLightTheme]

    useEffect(() => {
      if (!hostRef.current) return

      const state = EditorState.create({
        doc: value,
        extensions: [
          history(),
          EditorView.contentAttributes.of({ 'aria-label': 'Markdown code editor' }),
          bracketMatching(),
          highlightActiveLine(),
          markdown(),
          search({ top: true }),
          cmPlaceholder(placeholderText),
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
          themeComp.of(getThemeExt(appTheme)),
          lineNumComp.of(showLineNumbers ? lineNumbers() : []),
          wrapComp.of(wordWrap ? EditorView.lineWrapping : []),
          EditorView.updateListener.of((update) => {
            if (update.docChanged || update.selectionSet) {
              onSlashRef.current?.(null, 0)
            }
            if (
              update.docChanged &&
              !update.transactions.some((tr) => tr.annotation(fromWorkspace))
            ) {
              const next = update.state.doc.toString()
              onChangeRef.current(next)

              if (
                onSlashRef.current &&
                update.transactions.some((tr) => tr.isUserEvent('input.type'))
              ) {
                const head = update.state.selection.main.head
                if (head >= 1) {
                  const charBefore = update.state.doc.sliceString(head - 1, head)
                  const prevChar =
                    head >= 2 ? update.state.doc.sliceString(head - 2, head - 1) : '\n'
                  if (charBefore === '/' && (prevChar === '\n' || prevChar === ' ')) {
                    const coords = update.view.coordsAtPos(head)
                    if (coords) {
                      onSlashRef.current({ top: coords.bottom + 6, left: coords.left }, head)
                    }
                  }
                }
              }
            }
            if ((update.selectionSet || update.docChanged) && onSelectionRef.current) {
              const sel = update.state.selection.main
              const selected = update.state.doc.sliceString(sel.from, sel.to)
              const coords = selected ? update.view.coordsAtPos(sel.from) : null
              onSelectionRef.current(
                selected,
                sel.from,
                sel.to,
                coords ? { top: coords.top, left: coords.left } : null
              )
            }
          }),
          EditorView.domEventHandlers({
            scroll: (_event, view) => {
              if (!onScrollLineRef.current) return
              const topBlock = view.lineBlockAtHeight(view.scrollDOM.scrollTop)
              const line = view.state.doc.lineAt(topBlock.from).number
              onScrollLineRef.current(line)
            },
          }),
        ],
      })

      const view = new EditorView({
        state,
        parent: hostRef.current,
      })
      view.scrollDOM.tabIndex = 0
      view.scrollDOM.setAttribute('role', 'region')
      view.scrollDOM.setAttribute('aria-label', 'Markdown source')
      viewRef.current = view

      return () => {
        view.destroy()
        viewRef.current = null
      }
    }, [])

    useEffect(() => {
      const view = viewRef.current
      if (!view) return
      const current = view.state.doc.toString()
      if (value !== current) {
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value },
          selection: { anchor: 0 },
          annotations: fromWorkspace.of(true),
        })
      }
    }, [value])

    useEffect(() => {
      const view = viewRef.current
      if (!view) return
      view.dispatch({
        effects: themeComp.reconfigure(getThemeExt(appTheme)),
      })
    }, [appTheme, themeComp])

    useEffect(() => {
      const view = viewRef.current
      if (!view) return
      view.dispatch({
        effects: lineNumComp.reconfigure(showLineNumbers ? lineNumbers() : []),
      })
    }, [showLineNumbers, lineNumComp])

    useEffect(() => {
      const view = viewRef.current
      if (!view) return
      view.dispatch({
        effects: wrapComp.reconfigure(wordWrap ? EditorView.lineWrapping : []),
      })
    }, [wordWrap, wrapComp])

    useImperativeHandle(ref, () => ({
      focus: () => viewRef.current?.focus(),
      getSelection: () => {
        const view = viewRef.current
        if (!view) return { from: 0, to: 0, text: '' }
        const sel = view.state.selection.main
        return {
          from: sel.from,
          to: sel.to,
          text: view.state.doc.sliceString(sel.from, sel.to),
        }
      },
      wrapSelection: (prefix: string, suffix: string, fallbackPlaceholder = 'text') => {
        const view = viewRef.current
        if (!view) return
        const sel = view.state.selection.main
        const selected = view.state.doc.sliceString(sel.from, sel.to)
        const inner = selected || fallbackPlaceholder
        const insert = `${prefix}${inner}${suffix}`
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert },
          selection: {
            anchor: sel.from + prefix.length,
            head: sel.from + prefix.length + inner.length,
          },
        })
        view.focus()
      },
      formatHeading: (level) => {
        const view = viewRef.current
        if (!view) return
        const line = view.state.doc.lineAt(view.state.selection.main.from)
        const existing = line.text.match(/^#{1,6}\s+/)?.[0] ?? ''
        const prefix = '#'.repeat(level) + ' '
        view.dispatch({
          changes: {
            from: line.from,
            to: line.from + existing.length,
            insert: existing === prefix ? '' : prefix,
          },
        })
        view.focus()
      },
      insertAtCursor: (snippet: string) => {
        const view = viewRef.current
        if (!view) return
        const sel = view.state.selection.main
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: snippet },
          selection: { anchor: sel.from + snippet.length },
        })
        view.focus()
      },
      replaceRange: (from: number, to: number, text: string) => {
        const view = viewRef.current
        if (!view || from < 0 || from > to || to > view.state.doc.length) return
        const insert = view.state.toText(text)
        view.dispatch({
          changes: { from, to, insert },
          selection: { anchor: from + insert.length },
        })
        view.focus()
      },
      scrollToLine: (line: number) => {
        const view = viewRef.current
        if (!view) return
        const safeLine = Math.max(1, Math.min(view.state.doc.lines, line))
        const lineInfo = view.state.doc.line(safeLine)
        view.dispatch({
          effects: EditorView.scrollIntoView(lineInfo.from, { y: 'start' }),
        })
      },
      openFindReplace: () => {
        const view = viewRef.current
        if (!view) return
        openSearchPanel(view)
      },
      triggerUndo: () => {
        const view = viewRef.current
        if (view) undo(view)
      },
      triggerRedo: () => {
        const view = viewRef.current
        if (view) redo(view)
      },
    }))

    return <div ref={hostRef} className="ls-cm-host" />
  }
)
