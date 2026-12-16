// The demo controls (Reset, Onboarding, Real login, Simulate) as a section at
// the top of Settings (#281), in the same grouped list as the rest (#314).
// Only rendered when __DEMO_MODE__ is on, so other builds drop it.

import { SIMULATIONS } from './simulate'
import { demoActions } from './install'
import { SettingsSection, SettingsRow, Chevron } from '../components/SettingsList'

export default function DemoSettings({ actions = demoActions() }) {
  return (
    <SettingsSection
      title="Demo data"
      footer="This preview runs on made-up data. Changes stay in this browser."
      data-demo-settings
    >
      <SettingsRow aria-label="Reset" title="Reset" subtitle="Start over with fresh demo data" trailing={<Chevron />} onClick={actions.reset} />
      <SettingsRow aria-label="Onboarding" title="Onboarding" subtitle="The Spotify setup a new user sees" trailing={<Chevron />} onClick={actions.onboarding} />
      <SettingsRow aria-label="Real login" title="Real login" subtitle="Google and Spotify sign-in on this preview" trailing={<Chevron />} onClick={actions.realLogin} />
      <label className="flex items-center gap-3 min-h-12 px-4 py-2.5">
        <span className="flex-1 text-[15px] text-text">Simulate</span>
        <select
          aria-label="Simulate a failure"
          title="Preview an error, offline or slow state"
          className="max-w-[60%] text-[15px] text-text-dim bg-transparent border-none text-right cursor-pointer outline-none"
          value={actions.simulation}
          onChange={e => actions.setSimulation(e.target.value)}
        >
          {SIMULATIONS.map(s => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      </label>
    </SettingsSection>
  )
}
