// A record label's logo (#277) on a plain tile: light for colour/black logos,
// dark for white ones. Logos come from Wikidata/Commons or fanart.tv.
export default function LabelLogo({ logo, size, className = '' }) {
  const dark = !!logo.dark
  const style = size ? { width: size, height: size } : undefined
  return (
    <div
      data-testid="label-logo"
      data-tone={dark ? 'dark' : 'light'}
      className={`album-cover flex items-center justify-center flex-shrink-0 w-full h-full overflow-hidden ${dark ? 'bg-[#16161a]' : 'bg-[#f4f2ee]'} ${className}`}
      style={{ ...style, padding: '12%' }}
    >
      <img
        src={logo.url}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className="block max-w-full max-h-full w-auto h-auto object-contain"
      />
    </div>
  )
}
