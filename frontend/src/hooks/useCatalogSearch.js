// Album search against the catalogue (#397), as you type: waits for a
// 500 ms pause and 2+ characters so typing costs one or two MusicBrainz
// requests. A search replaced by a newer one is ignored; a late answer for
// text that has since changed is dropped.

import { useEffect, useState } from 'react'
import { CatalogBusyError, SupersededError, musicbrainz } from '../lib/musicbrainz'

export const SEARCH_DELAY_MS = 500
const IDLE = { status: 'idle', albums: [] }

export function useCatalogSearch(text, { client = musicbrainz, delayMs = SEARCH_DELAY_MS } = {}) {
  const query = (text || '').trim()
  // The last answer, and the text it answers.
  const [answer, setAnswer] = useState({ query: '', status: 'idle', albums: [] })

  useEffect(() => {
    if (query.length < 2) return undefined
    let live = true
    const timer = setTimeout(() => {
      client.searchAlbums(query).then(
        albums => { if (live) setAnswer({ query, status: 'done', albums }) },
        err => {
          if (!live || err instanceof SupersededError) return
          setAnswer({ query, status: err instanceof CatalogBusyError ? 'busy' : 'error', albums: [] })
        },
      )
    }, delayMs)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query, client, delayMs])

  if (query.length < 2) return IDLE
  if (answer.query === query) return { status: answer.status, albums: answer.albums }
  // Still waiting for this text: keep the last results on screen, dimmed.
  return { status: 'loading', albums: answer.albums }
}
