// "In your library · 3 | All on Spotify · 8" above an artist's or label's
// albums (#365). The Spotify count shows once it has loaded.
export default function ScopeSwitch({ value, onChange, libraryCount, spotifyCount = null }) {
  const options = [
    { value: 'library', label: `In your library · ${libraryCount}` },
    { value: 'spotify', label: spotifyCount == null ? 'All on Spotify' : `All on Spotify · ${spotifyCount}` },
  ]
  return (
    <div role="radiogroup" aria-label="Show albums" className="inline-flex rounded-md border border-border overflow-hidden">
      {options.map((o, i) => {
        const on = value === o.value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`min-h-9 px-3 text-sm rounded-none border-0 cursor-pointer whitespace-nowrap ${i > 0 ? 'border-l border-solid border-border' : ''} ${
              on ? 'bg-text text-bg font-semibold hover:bg-text' : 'bg-transparent text-text-dim hover:bg-hover hover:text-text'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
