// The demo controls (Reset, Onboarding, Real login, Simulate; on beta, the
// switch to the demo account and back, #418), styled like the
// Settings rows (#273). Shown in the secret menu (DemoMenu.jsx).
// Only rendered when __DEMO_MODE__ is on, so other builds drop it.

import { SIMULATIONS } from './simulate'
import { demoActions } from './install'
import { SettingsSection, SettingsRow, Chevron, DesktopRow } from '../components/SettingsList'

export default function DemoSettings({ actions = demoActions(), title = 'Demo data' }) {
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
  if (actions.beta && !actions.active) {
    return (
      <SettingsSection title={title} data-demo-settings>
        <SettingsRow aria-label="Demo account" title="Demo account" subtitle="Seeded data; your account is set aside" action="Switch" trailing={<Chevron />} onClick={actions.enterDemo} />
      </SettingsSection>
    )
  }
  return (
    <SettingsSection title={title} data-demo-settings>
      <SettingsRow aria-label="Reset" title="Reset" subtitle="Start over with fresh demo data" action="Reset" trailing={<Chevron />} onClick={actions.reset} />
      <SettingsRow aria-label="Onboarding" title="Onboarding" subtitle="The Spotify setup a new user sees" action="Show" trailing={<Chevron />} onClick={actions.onboarding} />
      {actions.connectApp && (
        <SettingsRow aria-label="Connect an app" title="Connect an app" subtitle="The screen an AI app sends you to" action="Show" trailing={<Chevron />} onClick={actions.connectApp} />
      )}
      {actions.beta
        ? <SettingsRow aria-label="Your account" title="Your account" subtitle="Leave the demo" action="Switch" trailing={<Chevron />} onClick={actions.exitDemo} />
        : <SettingsRow aria-label="Real login" title="Real login" subtitle="Google and Spotify sign-in on this preview" action="Sign in" trailing={<Chevron />} onClick={actions.realLogin} />}
      <DesktopRow title="Simulate">{select}</DesktopRow>
    </SettingsSection>
  )
}
