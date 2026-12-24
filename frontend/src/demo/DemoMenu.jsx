// The secret demo menu (secretMenu.js): the Demo data controls on a page of
// their own over Settings, with Back to Settings.

import PageBar from '../components/PageBar'
import { SettingsLayout } from '../components/SettingsList'
import { useIsMobile } from '../hooks/useIsMobile'
import DemoSettings from './DemoSettings'

export default function DemoMenu({ onClose, actions }) {
  const desktop = !useIsMobile()
  return (
    <div data-demo-menu className="absolute inset-0 z-[40] bg-bg text-text flex flex-col overflow-hidden">
      <PageBar title="Demo data" backLabel="Settings" onBack={onClose} />
      <SettingsLayout desktop={desktop}>
        <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
          <div className={desktop ? 'max-w-[860px] px-4 pt-1 pb-10 flex flex-col' : 'max-w-lg mx-auto px-4 pt-5 pb-10 flex flex-col gap-7'}>
            {/* The bar already says Demo data; the desktop grid keeps its title column. */}
            {actions
              ? <DemoSettings actions={actions} title={desktop ? 'Demo data' : null} />
              : <DemoSettings title={desktop ? 'Demo data' : null} />}
          </div>
        </div>
      </SettingsLayout>
    </div>
  )
}
