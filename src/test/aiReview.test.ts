import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SynapseAiPanel } from '../features/ai/SynapseAiPanel'
import { applyAcceptedHunks, buildProposalHunks } from '../features/ai/aiClient'

const status = {
  configured: true,
  providerHost: 'api.groq.com',
  model: 'test-model',
  maxInputChars: 24000,
}

function setupPanel(result = 'Revised') {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json(status))
    .mockResolvedValueOnce(Response.json({ result }))
  vi.stubGlobal('fetch', fetcher)
  const props = {
    markdown: 'Draft and confidential material',
    selectedText: 'Draft',
    selectionRange: { from: 0, to: 5 },
    glossary: ['Draft', 'confidential'].map((term) => ({
      id: term,
      term,
      preferred: term,
      caseSensitive: true,
      protected: true,
    })),
    onApplyDocumentChange: vi.fn(),
    onReplaceSelection: vi.fn(),
    onNotify: vi.fn(),
  }
  const panel = render(createElement(SynapseAiPanel, props))
  return { props, panel, fetcher }
}
const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => fireEvent.click(button(name))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Synapse AI consent and review', () => {
  it('limits the request and approved edit to the confirmed selection', async () => {
    const { props, fetcher } = setupPanel('Revised <script>unsafe</script>')
    await screen.findByText(/Ready/)
    fireEvent.change(screen.getByLabelText('Action'), { target: { value: 'translate' } })
    fireEvent.change(screen.getByLabelText('Target language'), { target: { value: 'German' } })
    click('Run Synapse AI')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('region', { name: 'AI transmission consent' })).not.toHaveTextContent(
      'confidential'
    )
    click('Send & Review')
    await screen.findByText(/Review Proposal/)
    const posted = JSON.parse(fetcher.mock.calls[1][1].body)
    expect(posted).toEqual({
      text: 'Draft',
      action: 'translate',
      targetLanguage: 'German',
      stream: true,
      protectedTerms: ['Draft'],
    })
    expect(document.querySelector('script')).toBeNull()
    expect(props.onReplaceSelection).not.toHaveBeenCalled()
    click('Reject')
    expect(button('Apply Accepted')).toBeDisabled()
    click('Accept')
    click('Apply Accepted')
    expect(props.onReplaceSelection).toHaveBeenCalledWith(0, 5, 'Revised <script>unsafe</script>')
    expect(props.onApplyDocumentChange).not.toHaveBeenCalled()
  })

  it('blocks stale consent and never switches an empty selection to the full document', async () => {
    const { props, fetcher, panel } = setupPanel()
    await screen.findByText(/Ready/)
    click('Run Synapse AI')
    panel.rerender(createElement(SynapseAiPanel, { ...props, selectedText: '' }))
    expect(button('Send & Review')).toBeDisabled()
    click('Cancel')
    expect(button('Run Synapse AI')).toBeDisabled()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('blocks proposal application after changes and supports discarding', async () => {
    const { props, panel } = setupPanel()
    await screen.findByText(/Ready/)
    fireEvent.click(screen.getByRole('radio', { name: /Current doc/ }))
    click('Run Synapse AI')
    click('Send & Review')
    await screen.findByText(/Review Proposal/)
    panel.rerender(createElement(SynapseAiPanel, { ...props, markdown: props.markdown + '!' }))
    expect(button('Accept All')).toBeDisabled()
    click('Discard')
    expect(screen.queryByText(/Review Proposal/)).toBeNull()
    expect(props.onApplyDocumentChange).not.toHaveBeenCalled()
  })

  it('requires new confirmation on retry after an error', async () => {
    const { fetcher } = setupPanel('')
    await screen.findByText(/Ready/)
    click('Run Synapse AI')
    click('Send & Review')
    await screen.findByRole('alert')
    click('Retry')
    expect(button('Send & Review')).toBeEnabled()
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('cancels pending provider requests when the panel unmounts', async () => {
    const { fetcher, panel } = setupPanel()
    await screen.findByText(/Ready/)
    fetcher
      .mockReset()
      .mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) =>
            init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
          )
      )
    click('Run Synapse AI')
    click('Send & Review')
    const signal = fetcher.mock.calls[0][1].signal
    expect(signal.aborted).toBe(false)
    panel.unmount()
    expect(signal.aborted).toBe(true)
  })

  it('keeps large rewrites reviewable as a single edit', () => {
    const before = 'Before\n'.repeat(600)
    const after = 'After\n'.repeat(600)
    const hunks = buildProposalHunks(before, after)
    expect(hunks).toHaveLength(1)
    expect(applyAcceptedHunks(before, after, hunks)).toBe(before)
    hunks[0].status = 'accepted'
    expect(applyAcceptedHunks(before, after, hunks)).toBe(after)
  })
})
