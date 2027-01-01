import { Children } from 'react'
import { ExternalIcon } from './icons'

// Settings tiles (#493): each item is a rounded tile with its amber icon at
// the top and its name in the display font right under it, so every
// headline starts at the same spot. Each group is its own rounded panel
// with its tiles inside, a shade lighter, and a clear gap between panels (no
// headings). Two tiles to a row on phone, four on desktop. The whole tile is the tap, on desktop too. A link
// tile shows the external mark in its top corner.

// The groups share the screen below the header: each grows by its number of
// tile rows and its rows share its height, so the tiles fill the screen
// without scrolling. A tile never shrinks below its content, so on a short
// screen the page scrolls instead.
export function SettingsTiles({ desktop, children, ...rest }) {
  return (
    <div className={`flex-1 flex flex-col ${desktop ? 'gap-4 px-8 pt-1' : 'gap-3 px-4 pt-1'}`} {...rest}>
      {children}
    </div>
  )
}

export function SettingsGroup({ desktop, children }) {
  const count = Children.toArray(children).filter(Boolean).length
  const rows = Math.max(1, Math.ceil(count / (desktop ? 4 : 2)))
  return (
    <div
      data-testid="settings-group"
      className={`grid rounded-2xl bg-surface ${desktop ? 'grid-cols-4 gap-3 p-3' : 'grid-cols-2 gap-2 p-2'}`}
      style={{ flex: `${rows} 1 0px`, gridTemplateRows: `repeat(${rows}, 1fr)` }}
    >
      {children}
    </div>
  )
}

const frame = 'relative flex flex-col items-start bg-surface-2 text-left text-text no-underline rounded-xl border-0'
const tapFrame = `${frame} cursor-pointer hover:bg-hover active:bg-selected transition-colors duration-150 disabled:opacity-60 disabled:cursor-default`
const dangerText = 'text-red-400 [@media(prefers-color-scheme:light)]:text-red-700'
// Phone tiles stay short so all of Settings fits one iPhone screen.
const size = desktop => (desktop ? 'gap-3 p-4' : 'gap-2 p-3')

function TileIcon({ icon, danger, desktop }) {
  return (
    <span data-settings-icon className={`flex ${danger ? dangerText : 'text-accent'} ${desktop ? '[&_svg]:w-6 [&_svg]:h-6' : '[&_svg]:w-5 [&_svg]:h-5'}`}>
      {icon}
    </span>
  )
}

function TileTitle({ title, desktop, danger }) {
  return (
    <span
      data-settings-title
      className={`font-display font-semibold leading-tight uppercase tracking-[0.03em] ${danger ? dangerText : 'text-text'} ${desktop ? 'text-[22px]' : 'text-[16px]'}`}
    >
      {title}
    </span>
  )
}

// A tile that does something: a button, or a link (new tab) when `href` is
// given. With `children` it is not a tap of its own: the children (buttons)
// go under the title. A `subtitle` that isn't text (the service logo) is
// shown as it is.
export function SettingsTile({ icon, title, subtitle, href, onClick, disabled, desktop, danger, children, ...rest }) {
  const cls = `${size(desktop)} ${children ? frame : tapFrame}`
  // The tile's name is its title; the subtitle is extra.
  const label = typeof title === 'string' ? title : undefined
  const body = (
    <>
      <TileIcon icon={icon} danger={danger} desktop={desktop} />
      <span className="flex flex-col min-w-0 w-full">
        <TileTitle title={title} desktop={desktop} danger={danger} />
        {typeof subtitle === 'string'
          ? <span className={`text-[12px] leading-snug text-text-dim mt-0.5 ${desktop ? 'line-clamp-2' : 'line-clamp-1'}`}>{subtitle}</span>
          : subtitle && <span className="flex mt-1">{subtitle}</span>}
        {children && <span className="flex flex-wrap items-center gap-2 mt-2">{children}</span>}
      </span>
      {href && (
        <span className={`absolute text-text-dim ${desktop ? 'top-4 right-4' : 'top-3 right-3'}`}><ExternalIcon size={12} /></span>
      )}
    </>
  )
  if (children) {
    return <div data-settings-tile className={cls} {...rest}>{body}</div>
  }
  if (href) {
    return (
      <a data-settings-tile aria-label={label} href={href} target="_blank" rel="noopener noreferrer" className={cls} {...rest}>{body}</a>
    )
  }
  return (
    <button data-settings-tile aria-label={label} type="button" className={cls} onClick={onClick} disabled={disabled} {...rest}>{body}</button>
  )
}
