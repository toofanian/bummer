// Collections and folders, end to end through the real App and the demo
// backend: create, rename, delete, add albums and file in folders, including
// what the UI does when the server refuses a change.
import { configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, beforeEach, afterEach, describe, it, expect } from 'vitest'
import { installDemoFetch } from './test/demoHarness'

const demo = vi.hoisted(() => ({ backend: null }))

vi.mock('./supabaseClient', async () => {
  const { createDemoBackend } = await import('./demo/backend')
  const { createDemoSupabase } = await import('./demo/install')
  demo.backend = createDemoBackend({ storage: null })
  return { default: createDemoSupabase({ backend: demo.backend, reload: () => {} }) }
})

import App from './App'

// Each test drives the whole App. On a busy CI runner one can take several
// seconds, so give them room instead of failing at the 5 s / 1 s defaults.
vi.setConfig({ testTimeout: 20_000 })
configure({ asyncUtilTimeout: 3000 })

let harness

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  localStorage.clear()
  localStorage.setItem('spotify_client_id', 'demo-client-id')
  harness = installDemoFetch(demo.backend)
})

afterEach(() => {
  harness.restore()
  vi.restoreAllMocks()
  localStorage.clear()
})

const state = () => demo.backend.state
const collectionNamed = name => state().collections.find(c => c.name === name)
const albumNamed = name => state().albums.find(a => a.name === name)
const membersOf = name => {
  const c = collectionNamed(name)
  return c ? (state().collectionAlbums[c.id] || []) : []
}

// Role queries over the whole App walk every row of every mounted tab and
// take seconds each on a CI runner (#340), so look inside the part of the
// page under test: the side rail, the Library's filter pane, the folder page.
const nav = () => within(document.querySelector('nav[aria-label="Main"]'))
const filter = () => within(screen.getByTestId('library-filter-sidebar'))

async function goTo(tab) {
  const user = userEvent.setup()
  await waitFor(() => expect(document.querySelector('nav[aria-label="Main"]')).not.toBeNull(), { timeout: 3000 })
  await user.click(nav().getByRole('button', { name: tab }))
  return user
}

async function openLibraryAndFind(title) {
  const user = await goTo('Library')
  await user.type(screen.getByPlaceholderText('Search…'), title)
  const row = await screen.findByTestId(`library-row-${albumNamed(title).service_id}`, {}, { timeout: 3000 })
  return { user, row }
}

// Tags and folders live in the Library filter sidebar (#263).
async function openCollections() {
  const user = await goTo('Library')
  await within(await screen.findByTestId('library-filter-sidebar')).findByRole('button', { name: 'Expand Moods' }, { timeout: 3000 })
  return user
}

// The filter row for a tag, or null.
function card(name) {
  const pane = screen.queryByTestId('library-filter-sidebar')
  return (pane ? within(pane).queryAllByRole('treeitem') : []).find(el => el.querySelector('.truncate')?.textContent === name) ?? null
}

describe('tag picker', () => {
  it('"New tag" in the picker makes the tag and adds the album to it', async () => {
    render(<App />)
    const { user, row } = await openLibraryAndFind('Bootleg')
    await user.click(within(row).getByRole('button', { name: 'Add tag' }))
    const picker = await screen.findByRole('dialog', { name: 'Tags for Bootleg' })
    await user.type(within(picker).getByPlaceholderText('Find a tag…'), 'Late night drives')
    await user.click(within(picker).getByRole('button', { name: 'New tag “Late night drives”' }))

    await waitFor(() => expect(collectionNamed('Late night drives')).toBeTruthy())
    await waitFor(() => expect(membersOf('Late night drives')).toEqual([albumNamed('Bootleg').service_id]))
    await waitFor(() => expect(within(row).getByRole('button', { name: '1 tag' })).toBeInTheDocument())
  })
})

async function newFromMenu(user, kind, name) {
  await user.click(filter().getByRole('button', { name: 'Add tag or folder' }))
  await user.click(filter().getByRole('menuitem', { name: kind === 'folder' ? 'New folder' : 'New tag' }))
  // Pasted, not typed key by key: each key re-renders the whole App, which
  // took this past the timeout on busy CI runners.
  await user.click(filter().getByPlaceholderText(kind === 'folder' ? 'New folder name' : 'New tag name'))
  await user.paste(name)
  await user.keyboard('{Enter}')
}

describe('creating collections', () => {
  it('creates a collection at the root', async () => {
    render(<App />)
    const user = await openCollections()
    await newFromMenu(user, 'collection', 'Sunday morning')
    await waitFor(() => expect(card('Sunday morning')).toBeInTheDocument())
    await waitFor(() => expect(collectionNamed('Sunday morning')).toBeTruthy())
    expect(harness.callsTo('PUT', '/collections/[^/]+/folders')).toHaveLength(0)
  })

  it('creating inside a folder files the new collection in that folder', async () => {
    render(<App />)
    const user = await openCollections()
    // With the Moods folder picked in the filter, a new tag goes in it.
    await user.click(card('Moods') ?? filter().getAllByRole('treeitem').find(el => el.textContent.includes('Moods')))
    await newFromMenu(user, 'collection', 'Rainy day')
    const moods = state().tags.find(t => t.name === 'Moods')
    await waitFor(() => {
      const created = collectionNamed('Rainy day')
      expect(state().collectionTags).toContainEqual({ collection_id: created.id, tag_id: moods.id })
    })
  })

  it('takes the new collection back out when the server refuses it', async () => {
    harness.fail('POST', '/collections')
    render(<App />)
    const user = await openCollections()
    await newFromMenu(user, 'collection', 'Doomed')
    await waitFor(() => expect(harness.callsTo('POST', '/collections')).toHaveLength(1))
    await waitFor(() => expect(card('Doomed')).not.toBeInTheDocument())
    expect(collectionNamed('Doomed')).toBeUndefined()
  })

  it('takes it back out when the network is down', async () => {
    harness.fail('POST', '/collections', 'network')
    render(<App />)
    const user = await openCollections()
    await newFromMenu(user, 'collection', 'Offline')
    await waitFor(() => expect(harness.callsTo('POST', '/collections')).toHaveLength(1))
    await waitFor(() => expect(card('Offline')).not.toBeInTheDocument())
  })
})

describe('renaming a tag (#283)', () => {
  async function rename(user, from, to) {
    await user.click(filter().getByRole('button', { name: 'Edit tags' }))
    await user.click(card(from).querySelector('.truncate'))
    const input = filter().getByRole('textbox', { name: `Rename ${from}` })
    await user.clear(input)
    await user.type(input, `${to}{Enter}`)
  }

  it('renames it in the filter Edit mode', async () => {
    render(<App />)
    const user = await openCollections()
    await rename(user, 'Car', 'Road trip')
    await waitFor(() => expect(collectionNamed('Road trip')).toBeTruthy())
    expect(card('Road trip')).toBeInTheDocument()
    expect(card('Car')).toBeNull()
  })

  it('puts the old name back when the rename fails', async () => {
    harness.fail('PATCH', '/collections/[^/]+')
    render(<App />)
    const user = await openCollections()
    await rename(user, 'Car', 'Road trip')
    await waitFor(() => expect(harness.callsTo('PATCH', '/collections/[^/]+')).toHaveLength(1))
    await waitFor(() => expect(card('Car')).toBeInTheDocument())
    expect(card('Road trip')).toBeNull()
    expect(collectionNamed('Car')).toBeTruthy()
  })
})

describe('tag links (#283, #354)', () => {
  it('a tag on the album page opens that tag in the Tags section', async () => {
    render(<App />)
    const { user, row } = await openLibraryAndFind('Cumbia del Sol')
    row.focus()
    await user.keyboard('{Enter}')
    const page = await screen.findByTestId('album-page')
    await user.click(within(page).getByRole('button', { name: 'Just one' }))
    await waitFor(() => expect(screen.queryByTestId('album-page')).toBeNull())
    expect(nav().getByRole('button', { name: 'Tags' }).className).toContain('text-accent')
    const pane = await screen.findByTestId('tag-albums')
    expect(within(pane).getByRole('heading', { name: 'Just one' })).toBeInTheDocument()
    expect(within(pane).getByText('1 album')).toBeInTheDocument()
    expect(harness.callsTo('GET', '/collections/[^/]+/albums')).toHaveLength(0)
  })
})

describe('Tags section (#354)', () => {
  const tagsTree = () => screen.getByRole('tree', { name: 'Tags' })
  const tagRowIn = name => within(tagsTree()).getAllByRole('treeitem').find(el => el.querySelector('.font-semibold')?.textContent === name)

  it('the Tags tab shows the tag tree; a tag opens as its own page', async () => {
    render(<App />)
    const user = await goTo('Tags')
    await screen.findByRole('heading', { name: 'Tags' })
    await waitFor(() => expect(tagRowIn('No folder')).toBeTruthy())
    await user.click(tagRowIn('No folder'))
    await user.click(tagRowIn('Everything I love'))
    const pane = screen.getByTestId('tag-albums')
    expect(screen.queryByRole('tree', { name: 'Tags' })).toBeNull()
    expect(within(pane).getByRole('heading', { name: 'Everything I love' })).toBeInTheDocument()
    expect(within(pane).getByText(`${membersOf('Everything I love').length} albums`)).toBeInTheDocument()
  })

  it('Back from an album opened in a tag returns to that tag', async () => {
    render(<App />)
    const user = await goTo('Tags')
    await waitFor(() => expect(tagRowIn('No folder')).toBeTruthy())
    await user.click(tagRowIn('No folder'))
    await user.click(tagRowIn('Car'))
    const pane = screen.getByTestId('tag-albums')
    const tile = await waitFor(() => {
      const el = pane.querySelector('[data-testid^="library-tile-"]')
      expect(el).toBeTruthy()
      return el
    })
    await user.click(tile)
    const page = await screen.findByTestId('album-page')
    await user.click(within(page).getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(screen.queryByTestId('album-page')).toBeNull())
    expect(within(screen.getByTestId('tag-albums')).getByRole('heading', { name: 'Car' })).toBeInTheDocument()
  })

  it('a new tag made in the Tags section is saved and listed', async () => {
    render(<App />)
    const user = await goTo('Tags')
    await screen.findByRole('heading', { name: 'Tags' })
    await user.click(screen.getByRole('button', { name: 'Add tag or folder' }))
    await user.click(screen.getByRole('menuitem', { name: 'New tag' }))
    await user.type(screen.getByPlaceholderText('New tag name'), 'Road trip{Enter}')
    await waitFor(() => expect(collectionNamed('Road trip')).toBeTruthy())
    await user.click(tagRowIn('No folder'))
    await waitFor(() => expect(tagRowIn('Road trip')).toBeTruthy())
  })
})

describe('deleting a collection', () => {
  async function deleteFromList(user, name) {
    await user.click(await filter().findByRole('button', { name: `More for ${name}` }))
    await user.click(filter().getByRole('menuitem', { name: 'Delete tag' }))
    await user.click(filter().getByRole('menuitem', { name: `Delete “${name}”?` }))
  }

  it('removes it and its album memberships', async () => {
    render(<App />)
    const user = await openCollections()
    const members = membersOf('Gifts to buy on vinyl')
    expect(members.length).toBeGreaterThan(0)
    await deleteFromList(user, 'Gifts to buy on vinyl')
    await waitFor(() => expect(card('Gifts to buy on vinyl')).toBeNull())
    await waitFor(() => expect(collectionNamed('Gifts to buy on vinyl')).toBeUndefined())
  })

  it('brings it back when the delete fails', async () => {
    harness.fail('DELETE', '/collections/[^/]+')
    render(<App />)
    const user = await openCollections()
    await deleteFromList(user, 'Gifts to buy on vinyl')
    await waitFor(() => expect(harness.callsTo('DELETE', '/collections/[^/]+')).toHaveLength(1))
    await waitFor(() => expect(card('Gifts to buy on vinyl')).not.toBeNull())
    expect(collectionNamed('Gifts to buy on vinyl')).toBeTruthy()
  })
})

describe('adding albums', () => {
  it('checking a tag in the picker adds the album to it', async () => {
    render(<App />)
    const { user, row } = await openLibraryAndFind('Bootleg')
    await user.click(within(row).getByRole('button', { name: 'Add tag' }))
    const picker = await screen.findByRole('dialog', { name: 'Tags for Bootleg' })
    // Folders start closed (#354); a search opens the one holding Car.
    await user.type(within(picker).getByRole('textbox', { name: 'Find a tag' }), 'Car')
    await user.click(within(picker).getByRole('checkbox', { name: 'Car' }))
    await waitFor(() => expect(membersOf('Car')).toContain(albumNamed('Bootleg').service_id))
    expect(within(row).getByRole('button', { name: '1 tag' })).toBeInTheDocument()
    expect(within(picker).getByRole('checkbox', { name: 'Car' })).toBeChecked()
  })

  it('unchecking a tag takes the album out of it', async () => {
    render(<App />)
    const car = collectionNamed('Car')
    const id = membersOf('Car')[0]
    const name = state().albums.find(a => a.service_id === id).name
    const { user, row } = await openLibraryAndFind(name)
    const badge = within(row).getByRole('button', { name: /\d+ tags?/ })
    const before = Number(badge.textContent)
    await user.click(badge)
    const picker = await screen.findByRole('dialog', { name: `Tags for ${name}` })
    // Folders start closed (#354); a search opens the one holding Car.
    await user.type(within(picker).getByRole('textbox', { name: 'Find a tag' }), 'Car')
    await user.click(within(picker).getByRole('checkbox', { name: 'Car' }))
    await waitFor(() => expect(membersOf('Car')).not.toContain(id))
    expect(car).toBeTruthy()
    expect(within(row).queryByRole('button', { name: before - 1 === 0 ? 'Add tag' : `${before - 1} tag${before - 1 === 1 ? '' : 's'}` })).toBeInTheDocument()
  })

  it('leaves the album out of the tag when the save fails', async () => {
    harness.fail('POST', '/collections/[^/]+/albums')
    render(<App />)
    const { user, row } = await openLibraryAndFind('Bootleg')
    await user.click(within(row).getByRole('button', { name: 'Add tag' }))
    const picker = await screen.findByRole('dialog', { name: 'Tags for Bootleg' })
    // Folders start closed (#354); a search opens the one holding Car.
    await user.type(within(picker).getByRole('textbox', { name: 'Find a tag' }), 'Car')
    await user.click(within(picker).getByRole('checkbox', { name: 'Car' }))
    await waitFor(() => expect(harness.callsTo('POST', '/collections/[^/]+/albums')).toHaveLength(1))
    expect(membersOf('Car')).not.toContain(albumNamed('Bootleg').service_id)
    expect(within(row).getByRole('button', { name: 'Add tag' })).toBeInTheDocument()
  })

  it('has no multi-select', async () => {
    render(<App />)
    const { row } = await openLibraryAndFind('Bootleg')
    expect(within(row).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear selection' })).not.toBeInTheDocument()
  })
})

describe('folders (tag manager)', () => {
  async function openFolderManager(user) {
    await user.click(filter().getByRole('button', { name: 'Add tag or folder' }))
    await user.click(filter().getByRole('menuitem', { name: 'Manage folders' }))
    const heading = await screen.findByRole('heading', { name: 'Folders' })
    return within(heading.closest('.h-full'))
  }
  const tagNamed = name => state().tags.find(t => t.name === name)

  it('creates a root folder from the browser menu', async () => {
    render(<App />)
    const user = await openCollections()
    await newFromMenu(user, 'folder', 'Seasonal')
    // Looked up in the tag tree only: a role query over the whole App is slow.
    const tree = filter().getByRole('tree', { name: 'Tags' })
    expect(await within(tree).findByRole('button', { name: 'Expand Seasonal' })).toBeInTheDocument()
    expect(tagNamed('Seasonal').parent_tag_id ?? null).toBeNull()
  })

  it('creates, renames and deletes folders in the folder manager', async () => {
    render(<App />)
    const user = await openCollections()
    const manager = await openFolderManager(user)

    await user.click(manager.getByRole('button', { name: '+ New Folder' }))
    await user.type(screen.getByPlaceholderText('New folder name'), 'Decades{Enter}')
    await waitFor(() => expect(tagNamed('Decades')).toBeTruthy())

    const row = await screen.findByTestId(`folder-row-${tagNamed('Decades').id}`)
    await user.click(within(row).getAllByRole('button', { name: 'Add subfolder' })[0])
    await user.type(screen.getByPlaceholderText('New subfolder name'), '1970s{Enter}')
    await waitFor(() => expect(tagNamed('1970s')?.parent_tag_id).toBe(tagNamed('Decades').id))

    await user.click(await screen.findByText('1970s'))
    const renameInput = screen.getByDisplayValue('1970s')
    await user.clear(renameInput)
    await user.type(renameInput, 'Seventies{Enter}')
    await waitFor(() => expect(tagNamed('Seventies')).toBeTruthy())

    const decadesId = tagNamed('Decades').id
    const decadesRow = screen.getByTestId(`folder-row-${decadesId}`)
    await user.click(within(decadesRow).getAllByRole('button', { name: 'Delete' })[0])
    await user.click(within(decadesRow).getByRole('button', { name: 'Confirm delete' }))
    await waitFor(() => expect(tagNamed('Decades')).toBeUndefined())
    // Children go with their parent.
    expect(tagNamed('Seventies')).toBeUndefined()
    // (The hidden Library's built-in Decades filter section stays mounted, #295.)
    await waitFor(() => expect(screen.queryByTestId(`folder-row-${decadesId}`)).not.toBeInTheDocument())
  })

  it('deleting a folder frees its collections back to the root', async () => {
    render(<App />)
    const user = await openCollections()
    const archive = tagNamed('Archive')
    const filed = state().collectionTags.filter(r => r.tag_id === archive.id).map(r => r.collection_id)
    expect(filed.length).toBeGreaterThan(0)
    await openFolderManager(user)
    const row = screen.getByTestId(`folder-row-${archive.id}`)
    await user.click(within(row).getAllByRole('button', { name: 'Delete' })[0])
    await user.click(within(row).getByRole('button', { name: 'Confirm delete' }))
    await waitFor(() => expect(tagNamed('Archive')).toBeUndefined())
    expect(state().collectionTags.filter(r => r.tag_id === archive.id)).toEqual([])
  })
})

describe('tags on the album page (#407)', () => {
  it('the add button opens the tag sheet; a tag picked there shows on the page and is saved', async () => {
    render(<App />)
    const album = albumNamed('Cumbia del Sol')
    const tag = state().collections.find(c => !membersOf(c.name).includes(album.service_id))
    const { user, row } = await openLibraryAndFind('Cumbia del Sol')
    row.focus()
    await user.keyboard('{Enter}')
    const page = await screen.findByTestId('album-page')
    expect(within(page).queryByRole('button', { name: tag.name })).toBeNull()
    await user.click(within(page).getByRole('button', { name: 'Add tags' }))
    const find = await screen.findByPlaceholderText('Find a tag…')
    // Folders start closed (#354); a search opens the one holding the tag.
    await user.type(find, tag.name)
    await user.click(screen.getByRole('checkbox', { name: tag.name }))
    await within(page).findByRole('button', { name: tag.name })
    await waitFor(() => expect(membersOf(tag.name)).toContain(album.service_id))
    // Still on the album page.
    expect(screen.getByTestId('album-page')).toBeInTheDocument()
  })
})
