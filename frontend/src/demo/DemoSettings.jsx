// The demo controls (Reset, Onboarding, Real login, Simulate), styled like the
// Settings list (#281, #314, #373). Shown in the secret menu (DemoMenu.jsx).
// Only rendered when __DEMO_MODE__ is on, so other builds drop it.

import { SIMULATIONS } from './simulate'
import { demoActions } from './install'
import { SettingsSection, SettingsRow, Chevron, DesktopRow } from '../components/SettingsList'
import { useSettingsDesktop } from '../components/settingsLayout'

export default function DemoSettings({ actions = demoActions(), title = 'Demo data' }) {
  const desktop = useSettingsDesktop()
  const select = (
    <select
      aria-label="Simulate a failure"
      title="Preview an error, offline or slow state"
      className={desktop
        ? 'h-8 px-2.5 text-[13px] font-semibold text-text bg-surface-2 border border-border rounded cursor-pointer outline-none hover:border-hover-border'
        : 'max-w-[60%] text-[15px] text-text-dim bg-transparent border-none text-right cursor-pointer outline-none'}
      value={actions.simulation}
      onChange={e => actions.setSimulation(e.target.value)}
    >
      {SIMULATIONS.map(s => (
        <option key={s.id} value={s.id}>{s.label}</option>
      ))}
    </select>
  )
  return (
    <SettingsSection title={title} data-demo-settings>
      <SettingsRow aria-label="Reset" title="Reset" subtitle="Start over with fresh demo data" action="Reset" trailing={<Chevron />} onClick={actions.reset} />
      <SettingsRow aria-label="Onboarding" title="Onboarding" subtitle="The Spotify setup a new user sees" action="Show" trailing={<Chevron />} onClick={actions.onboarding} />
      <SettingsRow aria-label="Real login" title="Real login" subtitle="Google and Spotify sign-in on this preview" action="Sign in" trailing={<Chevron />} onClick={actions.realLogin} />
      {desktop ? (
        <DesktopRow title="Simulate">{select}</DesktopRow>
      ) : (
        <label className="flex items-center gap-3 min-h-12 px-4 py-2.5">
          <span className="flex-1 text-[15px] text-text">Simulate</span>
          {select}
        </label>
      )}
    </SettingsSection>
  )
}
