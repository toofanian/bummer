// The demo controls (Reset, Onboarding, Real login, Simulate) as a section at
// the top of Settings (#281). They used to float over the top bar as a badge.
// Only rendered when __DEMO_MODE__ is on, so other builds drop it.

import { SIMULATIONS } from './simulate'
import { demoActions } from './install'

const heading = 'font-mono text-[11px] font-semibold text-text-dim uppercase tracking-[0.14em] pb-1 border-b border-accent'
const button = 'text-sm text-text bg-surface-2 border border-border rounded-[3px] px-3 py-2.5 cursor-pointer hover:bg-hover transition-colors duration-150'

export default function DemoSettings({ actions = demoActions() }) {
  return (
    <section className="flex flex-col gap-2" data-demo-settings>
      <h2 className={heading}>Demo data</h2>
      <p className="text-sm text-text-dim">This preview runs on made-up data. Changes stay in this browser.</p>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" className={button} title="Throw away changes and start over with fresh demo data" onClick={actions.reset}>Reset</button>
        <button type="button" className={button} title="Walk through the Spotify setup wizard a new user sees" onClick={actions.onboarding}>Onboarding</button>
        <button type="button" className={button} title="Use the real Google and Spotify login on this preview" onClick={actions.realLogin}>Real login</button>
      </div>
      <select
        aria-label="Simulate a failure"
        title="Preview an error, offline or slow state"
        className={`${button} text-left`}
        value={actions.simulation}
        onChange={e => actions.setSimulation(e.target.value)}
      >
        {SIMULATIONS.map(s => (
          <option key={s.id} value={s.id}>{s.id === 'none' ? 'Simulate: nothing' : `Simulate: ${s.label}`}</option>
        ))}
      </select>
    </section>
  )
}
