import { useContext } from 'react'
import { ChevronIcon, ExternalIcon } from './icons'
import { DesktopContext, desktopButton } from './settingsLayout'

// Settings rows (#273): each row is an amber icon, a title in the display
// font and an optional subtitle, over a hairline. Rows sit in one list under
// the cover header (one column on phone, two on desktop), so a section adds
// no box of its own: it only groups rows in the code, and shows a heading
// only when given a title (the demo controls).
//
// Phone: the whole row is the tap, with a chevron (or an external mark).
// Desktop (<SettingsLayout desktop>): a small button on the right of each
// row (`action`) instead.

export function SettingsLayout({ desktop = false, children }) {
  return <DesktopContext.Provider value={desktop}>{children}</DesktopContext.Provider>
}

export function SettingsSection({ title, children, ...rest }) {
  return (
    <div className="contents" {...rest}>
      {title && (
        <h2 className="col-span-full m-0 pt-5 pb-1 font-display font-normal text-[15px] uppercase tracking-[0.06em] text-text-dim">
          {title}
        </h2>
      )}
      {children}
    </div>
  )
}

const rowFrame = 'w-full flex items-center gap-4 min-h-[76px] py-3 border-b border-border'
const tapRow = `${rowFrame} px-0 text-left bg-transparent border-x-0 border-t-0 rounded-none no-underline text-text cursor-pointer hover:bg-hover active:bg-selected transition-colors duration-150 disabled:opacity-60 disabled:cursor-default`

function RowText({ icon, title, subtitle, danger }) {
  return (
    <>
      {icon && (
        <span data-settings-icon className={`flex flex-shrink-0 w-7 justify-center ${danger ? 'text-red-400 [@media(prefers-color-scheme:light)]:text-red-700' : 'text-accent'} [&_svg]:w-6 [&_svg]:h-6`}>
          {icon}
        </span>
      )}
      <span className="flex-1 min-w-0 flex flex-col">
        <span
          data-settings-title
          className={`font-display font-semibold text-[22px] leading-tight uppercase tracking-[0.03em] truncate ${danger ? 'text-red-400 [@media(prefers-color-scheme:light)]:text-red-700' : 'text-text'}`}
        >
          {title}
        </span>
        {subtitle && <span className="text-[13px] leading-snug text-text-dim mt-0.5">{subtitle}</span>}
      </span>
    </>
  )
}

// Desktop row: icon and text on the left, the control on the right.
export function DesktopRow({ icon, title, subtitle, danger, children, ...rest }) {
  return (
    <div data-settings-row className={rowFrame} {...rest}>
      <RowText icon={icon} title={title} subtitle={subtitle} danger={danger} />
      {children && <span className="flex flex-shrink-0 items-center gap-2">{children}</span>}
    </div>
  )
}

// A row that does something: a button, or a link when `href` is given.
// On desktop the control is a button labelled `action` (the row's title is
// its accessible name).
export function SettingsRow({ icon, title, subtitle, trailing, danger, href, onClick, disabled, busy, action, ...rest }) {
  const desktop = useContext(DesktopContext)
  const { 'aria-label': ariaLabel, ...attrs } = rest
  if (desktop) {
    const label = ariaLabel ?? (typeof title === 'string' ? title : undefined)
    const cls = `${desktopButton} ${danger ? 'text-red-400 [@media(prefers-color-scheme:light)]:text-red-700' : 'text-text'}`
    return (
      <DesktopRow icon={icon} title={title} subtitle={subtitle} danger={danger} {...attrs}>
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
  const body = (
    <>
      <RowText icon={icon} title={title} subtitle={subtitle} danger={danger} />
      {trailing && <span className="flex flex-shrink-0 items-center text-text-dim">{trailing}</span>}
    </>
  )
  if (href) {
    return (
      <a data-settings-row href={href} target="_blank" rel="noopener noreferrer" aria-label={ariaLabel} className={tapRow} {...attrs}>{body}</a>
    )
  }
  return (
    <button data-settings-row type="button" aria-label={ariaLabel} className={tapRow} onClick={onClick} disabled={disabled} aria-busy={busy ? 'true' : undefined} {...attrs}>
      {body}
    </button>
  )
}

// A row that only shows something (no tap). On desktop, `children` go on
// the right.
export function SettingsInfo({ icon, title, subtitle, children }) {
  return <DesktopRow icon={icon} title={title} subtitle={subtitle}>{children}</DesktopRow>
}

export function Chevron() {
  return <ChevronIcon size={13} />
}
