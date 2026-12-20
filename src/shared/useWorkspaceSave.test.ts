import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRevisionSnapshot, saveDocumentToDb } from '../features/documents/storage'
import { useWorkspaceSave } from './useWorkspaceSave'
import type { DocumentRecord } from './types'

vi.mock('../features/documents/storage', () => ({
  createRevisionSnapshot: vi.fn(),
  saveDocumentToDb: vi.fn(),
}))

const original: DocumentRecord = {
  id: 'a',
  title: 'Draft',
  themeId: 'editorial-atelier',
  content: '# Original',
  createdAt: 1,
  updatedAt: 1,
}
const edited = { ...original, content: '# Edited', updatedAt: 2 }

describe('Workspace autosave', () => {
  const notify = vi.fn()
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetAllMocks()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('retains the latest edit when switching before the debounce expires', async () => {
    const { result, rerender } = renderHook((id) => useWorkspaceSave(id, notify), {
      initialProps: 'a',
    })
    act(() => {
      result.current.autosave(original)
      result.current.autosave(edited)
    })
    expect(result.current.saveState).toBe('saving')
    rerender('b')
    expect(saveDocumentToDb).toHaveBeenCalledWith(edited)
    await act(async () => {
      result.current.autosave({ ...original, id: 'b' })
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(saveDocumentToDb).toHaveBeenCalledTimes(2)
    expect(result.current.saveState).toBe('saved')
  })

  it('preserves the prior text before a restore and cancels obsolete delayed writes', async () => {
    const { result } = renderHook(() => useWorkspaceSave('a', notify))
    await act(async () => {
      result.current.autosave(original)
      await result.current.saveNow(edited, 'restore', original)
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(saveDocumentToDb).toHaveBeenCalledExactlyOnceWith(edited)
    expect(createRevisionSnapshot).toHaveBeenNthCalledWith(1, original, 'autosave')
    expect(createRevisionSnapshot).toHaveBeenNthCalledWith(2, edited, 'restore')
    expect(result.current.revisionVersion).toBe(1)
  })

  it('begins writing before pagehide and reports failures until a successful retry', async () => {
    vi.mocked(saveDocumentToDb).mockRejectedValueOnce(new Error('quota'))
    const { result } = renderHook(() => useWorkspaceSave('a', notify))
    await act(async () => {
      result.current.autosave(edited)
      window.dispatchEvent(new Event('pagehide'))
      expect(saveDocumentToDb).toHaveBeenCalledWith(edited)
      expect(await result.current.flush()).toBe(false)
    })
    expect(result.current.saveState).toBe('error')
    expect(notify).toHaveBeenCalledOnce()
    await act(async () => {
      expect(await result.current.saveNow(edited, 'manual')).toBe(true)
    })
    expect(result.current.saveState).toBe('saved')
  })
})
