import { useContext } from 'react'
import { ChevronIcon, ExternalIcon } from './icons'
import { DesktopContext, desktopButton } from './settingsLayout'

// Settings rows in two layouts, picked by <SettingsLayout desktop>:
//
// Phone (#314): grouped list the way iOS Settings does it: a plain
// sentence-case label over a rounded group of rows, each row an icon, a
// title (and optional subtitle) and a trailing mark; the whole row is the tap.
//
// Desktop (#373): a desktop page like Digest and Library: section names in
// the display font beside their rows, hairline-separated rows, and a real
// button on the right of each row (`action`) instead of a chevron.

export function SettingsLayout({ desktop = false, children }) {
  return <DesktopContext.Provider value={desktop}>{children}</DesktopContext.Provider>
}

export function SettingsSection({ title, footer, children, ...rest }) {
  const desktop = useContext(DesktopContext)
  if (desktop) {
    return (
      <section data-settings-section className="grid grid-cols-[180px_minmax(0,1fr)] gap-x-8 py-3 border-t border-border first:border-t-0" {...rest}>
        {title && <h2 className="h-14 m-0 flex items-center font-display text-[19px] uppercase tracking-[0.03em] text-text">{title}</h2>}
        <div className="col-start-2 flex flex-col divide-y divide-border">{children}</div>
      </section>
    )
  }
  return (
    <section className="flex flex-col" {...rest}>
      {title && <h2 className="px-4 pb-1.5 font-sans text-[13px] font-semibold normal-case tracking-normal text-text-dim">{title}</h2>}
      <div data-settings-group className="rounded-xl bg-surface overflow-hidden divide-y divide-border">
        {children}
      </div>
      {footer && <p className="px-4 pt-1.5 text-[12px] leading-snug text-text-dim">{footer}</p>}
    </section>
  )
}

const rowBase = 'w-full flex items-center gap-3 min-h-12 px-4 py-2.5 text-left bg-transparent border-none rounded-none no-underline text-text hover:bg-hover active:bg-selected transition-colors duration-150 disabled:opacity-60 disabled:cursor-default'

function RowBody({ icon, title, subtitle, trailing, danger }) {
  return (
    <>
      {icon && <span className={`flex flex-shrink-0 w-6 justify-center ${danger ? 'text-red-400' : 'text-text-dim'}`}>{icon}</span>}
      <span className="flex-1 min-w-0 flex flex-col">
        <span className={`text-[15px] leading-tight truncate ${danger ? 'text-red-400' : 'text-text'}`}>{title}</span>
        {subtitle && <span className="text-[13px] leading-snug text-text-dim mt-0.5">{subtitle}</span>}
      </span>
      {trailing !== undefined
        ? trailing && <span className="flex flex-shrink-0 items-center text-text-dim">{trailing}</span>
        : null}
    </>
  )
}

// Desktop row: title and subtitle on the left, the control on the right.
export function DesktopRow({ title, subtitle, children }) {
  return (
    <div data-settings-row className="flex items-center gap-6 min-h-14 py-2">
      <span className="flex-1 min-w-0 flex flex-col">
        <span className="text-[15px] leading-tight text-text truncate">{title}</span>
        {subtitle && <span className="text-[13px] leading-snug text-text-dim mt-0.5">{subtitle}</span>}
      </span>
      {children && <span className="flex flex-shrink-0 items-center gap-2">{children}</span>}
    </div>
  )
}

// A row that does something: a button, or a link when `href` is given.
// On desktop the control is a button labelled `action` (the row's title is
// its accessible name).
export function SettingsRow({ icon, title, subtitle, trailing, danger, href, onClick, disabled, busy, action, ...rest }) {
  const desktop = useContext(DesktopContext)
  if (desktop) {
    const label = rest['aria-label'] ?? (typeof title === 'string' ? title : undefined)
    const cls = `${desktopButton} ${danger ? 'text-red-400 [@media(prefers-color-scheme:light)]:text-red-700' : 'text-text'}`
    return (
      <DesktopRow title={title} subtitle={subtitle}>
        {busy && trailing}
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={`${cls} bg-surface-2 border border-border rounded hover:border-hover-border`}>
            {action ?? 'Open'} <ExternalIcon size={12} />
          </a>
        ) : (
          <button type="button" aria-label={label} className={cls} onClick={onClick} disabled={disabled} aria-busy={busy ? 'true' : undefined}>
            {action ?? title}
          </button>
        )}
      </DesktopRow>
    )
  }
  const body = <RowBody icon={icon} title={title} subtitle={subtitle} trailing={trailing} danger={danger} />
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={rowBase} {...rest}>{body}</a>
    )
  }
  return (
    <button type="button" className={`${rowBase} cursor-pointer`} onClick={onClick} disabled={disabled} aria-busy={busy ? 'true' : undefined} {...rest}>
      {body}
    </button>
  )
}

// A row that only shows something (no tap). On desktop, `children` go on
// the right (e.g. Log out beside the signed-in email).
export function SettingsInfo({ icon, title, subtitle, trailing, children }) {
  const desktop = useContext(DesktopContext)
  if (desktop) return <DesktopRow title={title} subtitle={subtitle}>{children}</DesktopRow>
  return (
    <div className="flex items-center gap-3 min-h-12 px-4 py-2.5">
      <RowBody icon={icon} title={title} subtitle={subtitle} trailing={trailing} />
    </div>
  )
}

export function Chevron() {
  return <ChevronIcon size={13} />
}
