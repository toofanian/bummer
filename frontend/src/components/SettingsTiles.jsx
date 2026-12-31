import { ExternalIcon } from './icons'

// Settings tiles (#493): each item is a tile with its amber icon at the top
// and its name in the display font at the bottom, in a grid under the cover
// header (two to a row on phone, four on desktop). The whole tile is the tap,
// on desktop too. A link tile shows the external mark in its top corner.

export function SettingsTiles({ desktop, children, ...rest }) {
  return (
    <div
      className={desktop ? 'grid grid-cols-4 gap-3 px-8 pt-2' : 'grid grid-cols-2 gap-2 px-4 pt-1'}
      {...rest}
    >
      {children}
    </div>
  )
}

const frame = 'relative flex flex-col justify-between gap-3 p-3.5 bg-surface text-left text-text no-underline rounded-none border-0'
const tapFrame = `${frame} cursor-pointer hover:bg-hover active:bg-selected transition-colors duration-150 disabled:opacity-60 disabled:cursor-default`
const size = desktop => (desktop ? 'min-h-[176px] p-5' : 'min-h-[108px]')

function TileIcon({ icon }) {
  return (
    <span data-settings-icon className="flex text-accent [&_svg]:w-6 [&_svg]:h-6">
      {icon}
    </span>
  )
}

function TileText({ title, subtitle, desktop }) {
  return (
    <span className="flex flex-col min-w-0">
      <span
        data-settings-title
        className={`font-display font-semibold leading-tight uppercase tracking-[0.03em] text-text ${desktop ? 'text-[22px]' : 'text-[17px]'}`}
      >
        {title}
      </span>
      {subtitle && <span className="text-[12px] leading-snug text-text-dim mt-0.5 line-clamp-2">{subtitle}</span>}
    </span>
  )
}

// A tile that does something: a button, or a link (new tab) when `href` is
// given. With `children` it is not a tap of its own: the children (buttons)
// take the place of the subtitle. `info` makes a tile that only shows its
// text.
export function SettingsTile({ icon, title, subtitle, href, onClick, disabled, desktop, info, children, ...rest }) {
  const cls = `${size(desktop)} ${children || info ? frame : tapFrame}`
  // The tile's name is its title; the subtitle is extra.
  const label = typeof title === 'string' ? title : undefined
  const body = (
    <>
      <TileIcon icon={icon} />
      {href && (
        <span className="absolute top-3.5 right-3.5 text-text-dim"><ExternalIcon size={12} /></span>
      )}
      <span className="flex flex-col gap-2">
        <TileText title={title} subtitle={children ? null : subtitle} desktop={desktop} />
        {children && <span className="flex flex-wrap items-center gap-2">{children}</span>}
      </span>
    </>
  )
  if (children || info) {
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
