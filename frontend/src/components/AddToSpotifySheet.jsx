import { useState } from 'react'
import BottomSheet from './library/BottomSheet'
import DesktopPanel from './DesktopPanel'

// Asked once, right after connecting Spotify (#397): add the albums saved in
// Bummer without it to the Spotify library too. Albums Spotify lacks stay in
// Bummer. onAdd resolves to { added, kept } or null; the sheet closes then.
export default function AddToSpotifySheet({ count, desktop, onAdd, onClose }) {
  const [adding, setAdding] = useState(false)
  const albums = `${count} saved ${count === 1 ? 'album' : 'albums'}`
  async function add() {
    setAdding(true)
    await onAdd()
    onClose()
  }
  const body = (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-[15px] leading-snug text-text">Add your {albums} to your Spotify library too?</p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={adding}
          onClick={add}
          className="flex-1 min-h-11 rounded-full border-none bg-accent text-on-accent font-semibold text-sm cursor-pointer hover:brightness-110 active:scale-95 transition disabled:opacity-60 disabled:cursor-default"
        >
          {adding ? 'Adding…' : 'Add'}
        </button>
        <button
          type="button"
          disabled={adding}
          onClick={onClose}
          className="flex-1 min-h-11 rounded-full border border-solid border-border bg-transparent text-text font-semibold text-sm cursor-pointer hover:bg-hover active:scale-95 transition disabled:opacity-60"
        >
          Not now
        </button>
      </div>
    </div>
  )
  if (desktop) return <DesktopPanel title="Spotify" closeLabel="Close" open onClose={onClose}>{body}</DesktopPanel>
  return (
    <BottomSheet title="Spotify" onClose={adding ? () => {} : onClose}>
      <div className="px-3 pt-3 pb-4">{body}</div>
    </BottomSheet>
  )
}
