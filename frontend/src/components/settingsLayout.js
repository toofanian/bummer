import { createContext, useContext } from 'react'

// Which Settings layout the rows render in (#373): phone grouped list, or the
// desktop page. Set by <SettingsLayout desktop> in SettingsList.jsx.
export const DesktopContext = createContext(false)

export function useSettingsDesktop() {
  return useContext(DesktopContext)
}

// The small button on the right of a desktop Settings row.
export const desktopButton = 'h-8 px-3.5 text-[13px] font-semibold whitespace-nowrap no-underline inline-flex items-center gap-1.5 disabled:opacity-60 disabled:cursor-default'
