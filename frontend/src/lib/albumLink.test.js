import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { albumLink, copyAlbumLink } from './albumLink'
import { NOTICE_EVENT } from '../notices'

describe('albumLink', () => {
  it("is the album's page on its streaming service", () => {
    expect(albumLink({ service_id: '1A2GTWGtFfWp7KSQTwWOyo' })).toBe('https://open.spotify.com/album/1A2GTWGtFfWp7KSQTwWOyo')
  })

  it('is null without an id', () => {
    expect(albumLink({})).toBeNull()
    expect(albumLink(null)).toBeNull()
  })
})

describe('copyAlbumLink', () => {
  let notices
  const onNotice = e => notices.push(e.detail.text)
  const realClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

  beforeEach(() => {
    notices = []
    window.addEventListener(NOTICE_EVENT, onNotice)
  })
  afterEach(() => {
    window.removeEventListener(NOTICE_EVENT, onNotice)
    if (realClipboard) Object.defineProperty(navigator, 'clipboard', realClipboard)
    else delete navigator.clipboard
  })

  function stubClipboard(writeText) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  }

  it('copies the link quietly: the button itself shows it worked (#393)', async () => {
    const writeText = vi.fn().mockResolvedValue()
    stubClipboard(writeText)
    expect(await copyAlbumLink({ service_id: 'a1' })).toBe(true)
    expect(writeText).toHaveBeenCalledWith('https://open.spotify.com/album/a1')
    expect(notices).toEqual([])
  })

  it('says when the clipboard refuses', async () => {
    stubClipboard(vi.fn().mockRejectedValue(new Error('denied')))
    expect(await copyAlbumLink({ service_id: 'a1' })).toBe(false)
    expect(notices).toEqual(["Couldn't copy link"])
  })

  it('says so when there is no clipboard', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    expect(await copyAlbumLink({ service_id: 'a1' })).toBe(false)
    expect(notices).toEqual(["Couldn't copy link"])
  })
})
