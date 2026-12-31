import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createIdleWriter } from './idleWrite'

describe('createIdleWriter (#496)', () => {
  let runIdle
  const idle = fn => { runIdle = fn; return () => { runIdle = null } }

  beforeEach(() => {
    localStorage.clear()
    runIdle = null
  })

  it('writes nothing until the browser is idle', () => {
    const w = createIdleWriter('k', { idle })
    w.write(() => [1])
    expect(localStorage.getItem('k')).toBeNull()
    runIdle()
    expect(JSON.parse(localStorage.getItem('k'))).toEqual([1])
  })

  it('writes once, with the latest value, for several writes before idle', () => {
    const first = vi.fn(() => [1])
    const second = vi.fn(() => [1, 2])
    const w = createIdleWriter('k', { idle })
    w.write(first)
    w.write(second)
    runIdle()
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
    expect(JSON.parse(localStorage.getItem('k'))).toEqual([1, 2])
  })

  it('flush writes a pending value at once and cancels the idle write', () => {
    const w = createIdleWriter('k', { idle })
    w.write(() => ({ a: 1 }))
    w.flush()
    expect(JSON.parse(localStorage.getItem('k'))).toEqual({ a: 1 })
    expect(runIdle).toBeNull()
  })

  it('cancel drops a pending write', () => {
    const w = createIdleWriter('k', { idle })
    w.write(() => [1])
    w.cancel()
    expect(runIdle).toBeNull()
    w.flush()
    expect(localStorage.getItem('k')).toBeNull()
  })

  it('flush with nothing pending leaves storage alone', () => {
    localStorage.setItem('k', '"kept"')
    const w = createIdleWriter('k', { idle })
    w.flush()
    expect(localStorage.getItem('k')).toBe('"kept"')
  })
})
