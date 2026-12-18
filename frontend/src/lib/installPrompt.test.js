import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { listenForInstallPrompt, useInstallPrompt, resetInstallPromptForTests } from './installPrompt'

function fireBeforeInstall() {
  const e = new Event('beforeinstallprompt', { cancelable: true })
  e.prompt = vi.fn().mockResolvedValue(undefined)
  e.userChoice = Promise.resolve({ outcome: 'accepted' })
  window.dispatchEvent(e)
  return e
}

describe('install prompt (#373)', () => {
  beforeEach(() => resetInstallPromptForTests())

  it('is unavailable until the browser offers one', () => {
    listenForInstallPrompt()
    const { result } = renderHook(() => useInstallPrompt())
    expect(result.current.available).toBe(false)
  })

  it('keeps the browser prompt for later and offers it', () => {
    listenForInstallPrompt()
    const e = fireBeforeInstall()
    expect(e.defaultPrevented).toBe(true)
    const { result } = renderHook(() => useInstallPrompt())
    expect(result.current.available).toBe(true)
  })

  it('updates a mounted hook when the prompt arrives', () => {
    listenForInstallPrompt()
    const { result } = renderHook(() => useInstallPrompt())
    act(() => { fireBeforeInstall() })
    expect(result.current.available).toBe(true)
  })

  it('install() shows the browser prompt once, then it is gone', async () => {
    listenForInstallPrompt()
    const e = fireBeforeInstall()
    const { result } = renderHook(() => useInstallPrompt())
    await act(async () => { await result.current.install() })
    expect(e.prompt).toHaveBeenCalledTimes(1)
    expect(result.current.available).toBe(false)
  })

  it('is gone once the app is installed', () => {
    listenForInstallPrompt()
    fireBeforeInstall()
    const { result } = renderHook(() => useInstallPrompt())
    act(() => { window.dispatchEvent(new Event('appinstalled')) })
    expect(result.current.available).toBe(false)
  })
})
