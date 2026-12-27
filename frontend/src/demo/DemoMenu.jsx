// The secret demo menu (secretMenu.js): the Demo data controls on a page of
// their own over Settings, with Back to Settings, and the live album search
// test page (CatalogProbe.jsx).

import { useState } from 'react'
import PageBar from '../components/PageBar'
import { SettingsLayout, SettingsSection, SettingsRow, Chevron } from '../components/SettingsList'
import { useIsMobile } from '../hooks/useIsMobile'
import DemoSettings from './DemoSettings'
import CatalogProbe from './CatalogProbe'

export default function DemoMenu({ onClose, actions, catalogClient, saved = null }) {
  const desktop = !useIsMobile()
  const [probe, setProbe] = useState(false)
  if (probe) {
    return catalogClient
      ? <CatalogProbe client={catalogClient} saved={saved} onClose={() => setProbe(false)} />
      : <CatalogProbe saved={saved} onClose={() => setProbe(false)} />
  }
  return (
    <div data-demo-menu className="absolute inset-0 z-[40] bg-bg text-text flex flex-col overflow-hidden">
      <PageBar title="Demo data" backLabel="Settings" onBack={onClose} />
      <SettingsLayout desktop={desktop}>
        <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
          {/* Same rows as Settings (#273); the bar already says Demo data. */}
          <div className={desktop ? 'grid grid-cols-2 gap-x-12 px-8 pt-2 pb-10' : 'flex flex-col px-4 pt-1 pb-10'}>
            {actions
              ? <DemoSettings actions={actions} title={null} />
              : <DemoSettings title={null} />}
            {/* Live MusicBrainz search (#397), to try it on a real phone. */}
            <SettingsSection title={null}>
              <SettingsRow aria-label="Album search" title="Album search" subtitle="Live MusicBrainz search" action="Open" trailing={<Chevron />} onClick={() => setProbe(true)} />
            </SettingsSection>
          </div>
        </div>
      </SettingsLayout>
    </div>
  )
}
