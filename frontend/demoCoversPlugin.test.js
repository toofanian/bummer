import { describe, it, expect } from 'vitest'
import { demoCoversPlugin } from './demoCoversPlugin.js'

const COVER = '/repo/frontend/src/demo/covers/00388d66c87c2c0033849bfd.jpg?url'

// The demo's 1000 bundled covers (#378) must not ship in rc/production
// builds: Vite emits an imported image even when the code using it is dropped.
describe('demoCoversPlugin', () => {
  it('stubs demo covers out of non-demo builds', () => {
    expect(demoCoversPlugin(false).load(COVER)).toBe('export default ""')
  })

  it('leaves them alone in demo builds', () => {
    expect(demoCoversPlugin(true).load(COVER)).toBeUndefined()
  })

  it('leaves other images alone', () => {
    expect(demoCoversPlugin(false).load('/repo/frontend/src/assets/logo.jpg?url')).toBeUndefined()
  })
})
