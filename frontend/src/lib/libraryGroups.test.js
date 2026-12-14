import { describe, it, expect } from 'vitest'
import { sortGroups, GROUP_SORTS } from './libraryGroups'

const g = (name, kind, albums) => ({ key: name, name, kind, albums })
const al = (id, year, added) => ({ service_id: id, name: id, release_date: year, added_at: added })

describe('sortGroups', () => {
  const groups = [
    g('Single-album artists', 'singletons', [al('s', '1950', '2020')]),
    g('Beta', 'artist', [al('b1', '1990', '2024-05-01')]),
    g('Alpha', 'artist', [al('a1', '2000', '2024-01-01'), al('a2', '2001', '2024-02-01')]),
  ]

  it('offers the same sorts for every section', () => {
    expect(GROUP_SORTS.map(s => s.value)).toEqual(['albums', 'plays', 'recent', 'az', 'era'])
  })

  it.each([
    ['albums', {}, ['Alpha', 'Beta']],
    ['plays', { b1: 3 }, ['Beta', 'Alpha']],
    ['recent', {}, ['Beta', 'Alpha']],
    ['az', {}, ['Alpha', 'Beta']],
    ['era', {}, ['Beta', 'Alpha']],
  ])('%s keeps special groups last', (sort, counts, expected) => {
    expect(sortGroups(groups, sort, counts).map(x => x.name)).toEqual([...expected, 'Single-album artists'])
  })
})
