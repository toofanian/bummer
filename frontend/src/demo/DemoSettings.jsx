// The demo controls (Reset, Onboarding, Real login, Simulate) as a section at
// the top of Settings (#281), in the same list as the rest (#314, #373).
// Only rendered when __DEMO_MODE__ is on, so other builds drop it.

import { SIMULATIONS } from './simulate'
import { demoActions } from './install'
import { SettingsSection, SettingsRow, Chevron, DesktopRow } from '../components/SettingsList'

export default function DemoSettings({ actions = demoActions() }) {
  const select = (
    <select
      aria-label="Simulate a failure"
      title="Preview an error, offline or slow state"
      className="h-8 px-2.5 text-[13px] font-semibold text-text bg-surface-2 border border-border rounded cursor-pointer outline-none hover:border-hover-border"
      value={actions.simulation}
      onChange={e => actions.setSimulation(e.target.value)}
    >
      {SIMULATIONS.map(s => (
        <option key={s.id} value={s.id}>{s.label}</option>
      ))}
    </select>
  )
  return (
    <SettingsSection title="Demo data" data-demo-settings>
      <SettingsRow aria-label="Reset" title="Reset" subtitle="Start over with fresh demo data" action="Reset" trailing={<Chevron />} onClick={actions.reset} />
      <SettingsRow aria-label="Onboarding" title="Onboarding" subtitle="The Spotify setup a new user sees" action="Show" trailing={<Chevron />} onClick={actions.onboarding} />
      <SettingsRow aria-label="Real login" title="Real login" subtitle="Google and Spotify sign-in on this preview" action="Sign in" trailing={<Chevron />} onClick={actions.realLogin} />
      <DesktopRow title="Simulate">{select}</DesktopRow>
    </SettingsSection>
  )
}
