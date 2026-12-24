import { memo, useMemo } from 'react'

// The top of Settings (#273): the newest added covers as a dimmed wall,
// fading into the page, with the signed-in email and library counts over it.
// Before the library loads there are no covers, only the text.

const COLS = { desktop: 12, phone: 6 }
const ROWS = { desktop: 3, phone: 3 }

function newestCovers(albums, n) {
  return (albums ?? [])
    .filter(a => a.image_url)
    .sort((a, b) => (b.added_at ?? '').localeCompare(a.added_at ?? ''))
    .slice(0, n)
    .map(a => a.image_url)
}

function Stat({ n, label, desktop }) {
  return (
    <span className="flex flex-col">
      <span className={`font-display font-semibold uppercase leading-none text-text ${desktop ? 'text-[44px]' : 'text-[24px]'}`}>
        {n.toLocaleString()}
      </span>
      <span className={`font-mono font-bold uppercase tracking-[0.08em] text-text-dim ${desktop ? 'text-[11px] mt-1' : 'text-[10px] mt-0.5'}`}>{label}</span>
    </span>
  )
}

function SettingsHeader({ albums, tagCount, folderCount, email, desktop }) {
  const cols = desktop ? COLS.desktop : COLS.phone
  const covers = useMemo(
    () => newestCovers(albums, cols * (desktop ? ROWS.desktop : ROWS.phone)),
    [albums, cols, desktop],
  )
  return (
    <div
      data-testid="settings-header"
      className="relative overflow-hidden flex-shrink-0"
      style={{ height: desktop ? 300 : 150 }}
    >
      {covers.length > 0 && (
        <div
          className="absolute inset-x-0 top-0 grid gap-[3px] opacity-45"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {covers.map((src, i) => (
            <img key={i} src={src} alt="" loading="lazy" decoding="async" className="block w-full aspect-square object-cover" />
          ))}
        </div>
      )}
      <div
        className="absolute inset-0"
        style={{ background: 'linear-gradient(to bottom, color-mix(in srgb, var(--color-bg) 10%, transparent), var(--color-bg) 96%)' }}
      />
      <div className={`absolute inset-x-0 bottom-0 flex items-end justify-between ${desktop ? 'gap-6 px-8 pb-6' : 'gap-4 px-4 pb-3'}`}>
        <div className="flex flex-col min-w-0">
          <span className={`font-display font-semibold uppercase tracking-[0.03em] leading-none text-text ${desktop ? 'text-[44px]' : 'text-[30px]'}`}>
            Your library
          </span>
          {email && <span className={`text-text-dim truncate ${desktop ? 'text-[13px] mt-1.5' : 'text-[12px] mt-1'}`}>{email}</span>}
        </div>
        <div className={`flex flex-shrink-0 ${desktop ? 'gap-10' : 'gap-4'}`}>
          <Stat n={albums?.length ?? 0} label="Albums" desktop={desktop} />
          <Stat n={tagCount} label="Tags" desktop={desktop} />
          <Stat n={folderCount} label="Folders" desktop={desktop} />
        </div>
      </div>
    </div>
  )
}

export default memo(SettingsHeader)
