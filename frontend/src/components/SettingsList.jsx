import { ChevronIcon } from './icons'

// Grouped settings list (#314), the way iOS Settings and most pro apps do it:
// a plain sentence-case label over a rounded group of rows, each row an icon,
// a title (and optional subtitle) and a trailing mark.

export function SettingsSection({ title, footer, children, ...rest }) {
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

// A row that does something: a button, or a link when `href` is given.
export function SettingsRow({ icon, title, subtitle, trailing, danger, href, onClick, disabled, busy, ...rest }) {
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

// A row that only shows something (no tap).
export function SettingsInfo({ icon, title, subtitle, trailing }) {
  return (
    <div className="flex items-center gap-3 min-h-12 px-4 py-2.5">
      <RowBody icon={icon} title={title} subtitle={subtitle} trailing={trailing} />
    </div>
  )
}

export function Chevron() {
  return <ChevronIcon size={13} />
}
