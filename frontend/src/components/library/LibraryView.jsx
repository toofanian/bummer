import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useStoredState } from '../../hooks/useStoredState'
import { ORGANIZE_OPTIONS, isOrganizeMode, organizeAlbums } from '../../lib/organize'
import { buildTagTree } from '../../lib/tagTree'
import { builtInFilters, facetCounts, filterLabel, filterLibraryAlbums, isFilterTab, livePicks, togglePick } from '../../lib/libraryFilter'
import { GROUP_ORGANIZE_OPTIONS, buildArtistRows, buildLabelRows, isGroupOrganizeMode, organizeGroupRows } from '../../lib/libraryBrowse'
import { filterAlbums } from '../../filterAlbums'
import { ChevronIcon, GridIcon, ListIcon, FilterIcon, CheckIcon, SortIcon, SearchIcon } from '../icons'
import BottomSheet from './BottomSheet'
import { albumSubject } from '../../lib/sheetSubject'
import TabBar from '../TabBar'
import { scrollTabToTop } from '../../lib/scrollToTop'
import { useScrollPager } from '../../hooks/useScrollPager'
import { TabStack, TabPane } from '../TabPanes'
import LibraryFilter, { ActivePicks } from './LibraryFilter'
import LibraryAlbumList from './LibraryAlbumList'
import LibraryGroupList from './LibraryGroupList'
import { RotationOptions, RotationPopover } from './RotationMenu'
import { groupByLabel } from '../../lib/labels'
import { useCatalog } from '../catalog/CatalogContext'
import CatalogSearchResults from '../catalog/CatalogSearchResults'

// "Your library | All music" under the search (#365, #397): what the search looks in.
function SearchScope({ value, onChange, className = '' }) {
  return (
    <div role="radiogroup" aria-label="Search in" className={`flex gap-1.5 ${className}`}>
      {[['library', 'Your library'], ['spotify', 'All music']].map(([v, label]) => {
        const on = value === v
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(v)}
            className={`min-h-7 px-3 py-1 rounded-full text-xs border border-solid cursor-pointer ${
              on ? 'bg-text text-bg border-text font-semibold hover:bg-text' : 'bg-transparent border-border text-text-dim hover:text-text hover:bg-hover'
            }`}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}


const VIEW_MODES = [
  { value: 'list', label: 'List view', icon: ListIcon },
  { value: 'grid', label: 'Grid view', icon: GridIcon },
]
const isViewMode = v => v === 'list' || v === 'grid'

// Small control and section labels: body type, sentence case (#314).
const smallCaps = 'text-[13px] font-semibold'

function ViewToggle({ value, onChange, size = 16 }) {
  return (
    <div role="radiogroup" aria-label="View" className="flex items-center gap-1">
      {VIEW_MODES.map(({ value: v, label, icon: Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          aria-label={label}
          title={label}
          className={`tap-target w-7 h-7 p-0 flex items-center justify-center bg-transparent border-none rounded hover:bg-transparent ${value === v ? 'text-accent' : 'text-text-dim hover:text-text'}`}
          onClick={() => onChange(v)}
        >
          <Icon size={size} />
        </button>
      ))}
    </div>
  )
}

const LIBRARY_TABS = [
  { id: 'albums', label: 'Albums' },
  { id: 'artists', label: 'Artists' },
  { id: 'labels', label: 'Labels' },
]
const LIBRARY_TAB_IDS = LIBRARY_TABS.map(t => t.id)

function LibraryTabs({ value, onChange, isMobile }) {
  // Phone: the same tab bar as Home (full-width underline).
  if (isMobile) return <TabBar tabs={LIBRARY_TABS} activeTab={value} onTabChange={onChange} ariaLabel="Library view" />
  return (
    <div role="tablist" aria-label="Library view" className={isMobile ? 'flex border-b border-border flex-shrink-0' : 'flex items-stretch gap-6 h-full'}>
      {LIBRARY_TABS.map(t => {
        const active = value === t.id
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`relative bg-transparent border-none rounded-none p-0 font-display uppercase tracking-[0.03em] leading-none hover:bg-transparent ${
              isMobile ? 'flex-1 h-11 text-[15px]' : 'text-[18px]'
            } ${active ? 'text-text' : 'text-text-dim hover:text-text'}`}
            onClick={e => {
              // Clicked again while open: back to the top of the list (#343).
              if (active) scrollTabToTop(e.currentTarget, t.id)
              onChange(t.id)
            }}
          >
            {t.label}
            {active && <span aria-hidden="true" className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent" />}
          </button>
        )
      })}
    </div>
  )
}

function OrganizeTabs({ value, onChange, options }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex text-text-dim" title="Organize by"><SortIcon size={15} /></span>
      <div role="radiogroup" aria-label="Organize by" className="flex items-center gap-1">
        {options.map(o => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            title={o.description}
            className={`${smallCaps} px-1.5 py-1 bg-transparent border-none rounded-none hover:bg-transparent ${
              value === o.value ? 'text-text underline decoration-accent decoration-2 underline-offset-[5px]' : 'text-text-dim hover:text-text'
            }`}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}


const EMPTY = {}

function OrganizeSheetBody({ options, value, onPick }) {
  return (
    <div role="radiogroup" aria-label="Organize by" className="py-2">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className="w-full flex items-center gap-3 px-6 py-2.5 bg-transparent border-none rounded-none text-left hover:bg-transparent active:bg-hover"
          onClick={() => onPick(o.value)}
        >
          <span className="flex-1 min-w-0">
            <span className={`block text-[15px] font-semibold ${value === o.value ? 'text-accent' : 'text-text'}`}>{o.label}</span>
            <span className="block text-[13px] text-text-dim">{o.description}</span>
          </span>
          {value === o.value && <span className="text-accent flex"><CheckIcon size={16} /></span>}
        </button>
      ))}
    </div>
  )
}

/**
 * Library (#263): Albums / Artists / Labels over one filter. The filter
 * (All albums, a tag or folder, or a built-in genre or decade) picks albums;
 * artists and labels show when they have albums that pass it. "Organize by"
 * groups and sorts, and each tab shows as dense rows or a grid.
 */
function LibraryView({
  tab = 'albums',
  onTabChange,
  albums,
  folders = [],
  collections = [],
  collectionFoldersMap = EMPTY,
  albumCollectionMap = EMPTY,
  listenCounts = EMPTY,
  artistGenres = EMPTY,
  labelAliases = EMPTY,
  artistImages = EMPTY,
  labelLogos = null,
  // Rotation (#312): { service_id: level }, and onSetRotation(id, level|null).
  rotationMap = EMPTY,
  onSetRotation,
  search = '',
  emptyMessage = 'No albums found.',
  playingId = null,
  playbackPaused = false,
  onOpenAlbum,
  onArtistClick,
  onLabelClick,
  onOpenArtist,
  onOpenLabel,
  onEditTags,
  // Long press (or right click) on a grid tile (#348): onAlbumMenu(album, tileEl).
  onAlbumMenu,
  onCreateTag,
  onCreateFolder,
  onManageFolders,
  onRenameTag,
  onDeleteTag,
  onTreeDrop,
  // Controlled filter (App keeps it across screens for the session); without
  // onFilterChange the view keeps its own.
  filter: filterProp,
  onFilterChange,
  tagsError = false,
  onRetryTags,
  // Search lives in the view's own rows (#281): a box on desktop; on the
  // phone an icon that turns the control row into a search bar (#292).
  onSearchChange,
}) {
  const isMobile = useIsMobile()
  // Phone: swipe the list left/right for the next/previous tab (#326).
  const swipeRef = useScrollPager({ tabs: LIBRARY_TAB_IDS, activeTab: tab, onChange: onTabChange, enabled: isMobile && !!onTabChange })
  const [ownFilter, setOwnFilter] = useState(null)
  const filterState = onFilterChange ? (filterProp ?? null) : ownFilter
  const [albumMode, setAlbumMode] = useStoredState('library_organize', isOrganizeMode, 'none')
  const [artistMode, setArtistMode] = useStoredState('library_artists_organize', isGroupOrganizeMode, 'none')
  const [labelMode, setLabelMode] = useStoredState('library_labels_organize', isGroupOrganizeMode, 'none')
  const [viewMode, setViewMode] = useStoredState('library_view_mode', isViewMode, 'list')
  const [sheet, setSheet] = useState(null) // 'filter' | 'organize' | null
  // False once a pick is made: the sheet shows the pick, then slides away.
  const [sheetOpen, setSheetOpen] = useState(true)
  // The Filter sheet's open tab (#439), kept for next time.
  const [filterTab, setFilterTab] = useStoredState('library_filter_tab', isFilterTab, 'tags')
  const rowRef = useRef(null)
  // Phone: the search bar replaces the control row while open. It stays open
  // when the view comes back with search text.
  const [searchOpen, setSearchOpen] = useState(() => !!search)
  function closeSearch() {
    setSearchOpen(false)
    setSearchScope('library')
    onSearchChange?.('')
  }
  // Search all music instead of the library (#365, #397), when the catalog is there.
  const catalog = useCatalog()
  const [searchScope, setSearchScope] = useState('library')
  const showScope = !!catalog && !!onSearchChange && (isMobile ? searchOpen : !!search.trim())
  const searchingSpotify = showScope && searchScope === 'spotify'
  const libraryLabels = useMemo(
    () => (searchingSpotify ? groupByLabel(albums, labelAliases).filter(g => g.kind === 'label').map(g => g.name) : []),
    [searchingSpotify, albums, labelAliases],
  )
  // Your own matches show at once while the catalogue answers (#397).
  const libraryMatches = useMemo(() => (searchingSpotify && search.trim() ? filterAlbums(albums, search) : []), [searchingSpotify, albums, search])
  const spotifyResults = searchingSpotify ? <CatalogSearchResults query={search} labels={libraryLabels} libraryMatches={libraryMatches} /> : null

  const builtIn = useMemo(() => builtInFilters(albums, artistGenres), [albums, artistGenres])
  const ctx = useMemo(
    () => ({ folders, collections, collectionFoldersMap, albumCollectionMap, builtIn, rotationMap }),
    [folders, collections, collectionFoldersMap, albumCollectionMap, builtIn, rotationMap],
  )
  // The picks in force (#439), one per filter tab. A pick whose tag, folder,
  // genre or decade is gone drops out.
  const picks = useMemo(() => livePicks(filterState, ctx), [filterState, ctx])
  const filter = picks.length ? picks : null
  // A single pick, for messages that name what it is.
  const only = picks.length === 1 ? picks[0] : null
  const filterKey = picks.map(p => `${p.kind}:${p.id}`).join('|')
  function setFilter(next) {
    const value = next?.length ? next : null
    if (onFilterChange) onFilterChange(value)
    else setOwnFilter(value)
  }
  const labelOf = useCallback(p => filterLabel(p, ctx), [ctx])

  const tree = useMemo(() => buildTagTree(folders, collections, collectionFoldersMap), [folders, collections, collectionFoldersMap])
  const shown = useMemo(() => {
    const filtered = filterLibraryAlbums(albums, picks, ctx)
    return filterAlbums(filtered, search)
  }, [albums, picks, ctx, search])
  const counts = useMemo(() => facetCounts(albums, picks, ctx), [albums, picks, ctx])

  // The Rotation menu for one row (#312): a popover on desktop, a sheet on the phone.
  const [rotationMenu, setRotationMenu] = useState(null) // { album, anchor }
  const [rotationSheetOpen, setRotationSheetOpen] = useState(true)
  const openRotationMenu = useCallback((album, el) => {
    setRotationSheetOpen(true)
    setRotationMenu({ album, anchor: el?.getBoundingClientRect?.() ?? null })
  }, [])
  const closeRotationMenu = useCallback(() => setRotationMenu(null), [])
  function pickRotation(level) {
    if (!rotationMenu) return
    onSetRotation?.(rotationMenu.album.service_id, level)
    if (isMobile) setRotationSheetOpen(false)
    else setRotationMenu(null)
  }
  const currentRotation = rotationMenu ? (rotationMap[rotationMenu.album.service_id] ?? null) : null

  const isAlbums = tab === 'albums'
  const mode = tab === 'artists' ? artistMode : tab === 'labels' ? labelMode : albumMode
  const setMode = tab === 'artists' ? setArtistMode : tab === 'labels' ? setLabelMode : setAlbumMode
  const options = isAlbums ? ORGANIZE_OPTIONS : GROUP_ORGANIZE_OPTIONS

  // On the phone every tab's list is built (Albums, Artists, Labels), each in
  // its own pane, so a swipe slides the next list in already drawn (#326).
  // Desktop builds only the open tab's.
  const builtTabs = isMobile ? LIBRARY_TAB_IDS : [tab]
  const buildAlbums = builtTabs.includes('albums')
  const buildArtists = builtTabs.includes('artists')
  const buildLabels = builtTabs.includes('labels')
  const albumGroups = useMemo(
    () => (buildAlbums ? organizeAlbums(shown, albumMode, listenCounts) : []),
    [buildAlbums, shown, albumMode, listenCounts],
  )
  const artistRows = useMemo(
    () => (buildArtists ? buildArtistRows(albums, shown, listenCounts, labelAliases) : []),
    [buildArtists, albums, shown, listenCounts, labelAliases],
  )
  const labelRows = useMemo(
    () => (buildLabels ? buildLabelRows(albums, shown, listenCounts, labelAliases) : []),
    [buildLabels, albums, shown, listenCounts, labelAliases],
  )
  const artistGroups = useMemo(() => organizeGroupRows(artistRows, artistMode), [artistRows, artistMode])
  const labelGroups = useMemo(() => organizeGroupRows(labelRows, labelMode), [labelRows, labelMode])

  // One pick: its name. Several: how many (#439).
  const name = picks.length > 1 ? `${picks.length} filters` : filterLabel(filter, ctx)
  const modeLabel = options.find(o => o.value === mode)?.label
  const narrowed = !!filter || !!search

  function openSheet(which) {
    setSheetOpen(true)
    setSheet(which)
  }

  function emptyFor(id) {
    if (!albums.length) return emptyMessage
    if (id === 'albums') {
      if (shown.length) return null
      if (search) return `No albums match “${search}”.`
      if (only?.kind === 'folder') return 'No albums in this folder yet.'
      if (only?.kind === 'tag') return 'No albums with this tag yet.'
      if (only?.kind === 'rotation') return only.id === 'none' ? 'Every album has a rotation.' : 'No albums at this rotation yet.'
      return 'No albums here.'
    }
    const rows = id === 'artists' ? artistRows : labelRows
    if (rows.length) return null
    return search ? `No ${id} match “${search}”.` : `No ${id} here.`
  }

  function renderList(id) {
    const empty = emptyFor(id)
    if (empty) return <p className="px-1 py-6 text-sm text-text-dim">{empty}</p>
    const idMode = id === 'artists' ? artistMode : id === 'labels' ? labelMode : albumMode
    const resetKey = `${id}:${idMode}:${filterKey}:${search}`
    const scrollKey = `library-${id}:${filterKey || 'all'}`
    if (id === 'albums') {
      return (
        <LibraryAlbumList
          groups={albumGroups}
          mode={albumMode}
          viewMode={viewMode}
          isMobile={isMobile}
          albumCollectionMap={albumCollectionMap}
          listenCounts={listenCounts}
          playingId={playingId}
          playbackPaused={playbackPaused}
          onOpenAlbum={onOpenAlbum}
          onArtistClick={onArtistClick}
          onLabelClick={onLabelClick}
          onEditTags={onEditTags}
          rotationMap={rotationMap}
          onRotationClick={onSetRotation ? openRotationMenu : undefined}
          onTileMenu={onAlbumMenu}
          resetKey={resetKey}
          scrollKey={scrollKey}
        />
      )
    }
    return (
      <LibraryGroupList
        groups={id === 'artists' ? artistGroups : labelGroups}
        kind={id === 'artists' ? 'artist' : 'label'}
        mode={idMode}
        viewMode={viewMode}
        isMobile={isMobile}
        filtered={narrowed}
        artistImages={artistImages}
        labelLogos={labelLogos}
        onOpen={row => (id === 'artists' ? onOpenArtist?.(row) : onOpenLabel?.(row))}
        resetKey={resetKey}
        scrollKey={scrollKey}
      />
    )
  }

  const filterProps = {
    tree,
    builtIn,
    selected: picks,
    scope: ctx,
    onSelect: setFilter,
    counts,
    labelOf,
    tab: filterTab,
    onTabChange: setFilterTab,
    showRotation: !!rotationMap,
    onCreateTag,
    onCreateFolder,
    onManageFolders,
    onRenameTag,
    onDeleteTag,
    onTreeDrop,
    tagsError,
    onRetryTags,
  }

  if (isMobile) {
    return (
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <LibraryTabs value={tab} onChange={onTabChange} isMobile />
        {searchOpen ? (
          <div ref={rowRef} className="flex items-center gap-2 h-11 px-3 border-b border-border flex-shrink-0">
            {/* The filter stays in the bar, so an active filter is visible while searching. */}
            <button
              type="button"
              aria-label={`Filter: ${name}`}
              title={`Filter: ${name}`}
              onClick={() => openSheet('filter')}
              className={`w-9 h-9 -ml-1 p-0 flex items-center justify-center bg-transparent border-none rounded-none hover:bg-transparent ${filter ? 'text-accent' : 'text-text-dim'}`}
            >
              <FilterIcon size={16} />
            </button>
            <input
              aria-label="Search…"
              placeholder="Search…"
              autoFocus
              enterKeyHint="search"
              value={search}
              onChange={e => onSearchChange?.(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') closeSearch() }}
              className="flex-1 min-w-0 h-8 bg-transparent text-text border-none px-1 text-base focus:outline-none"
            />
            <button
              type="button"
              onClick={closeSearch}
              className="h-9 px-1 -mr-1 bg-transparent border-none rounded-none text-sm font-medium text-accent hover:bg-transparent"
            >
              Cancel
            </button>
          </div>
        ) : (
          <div ref={rowRef} className="flex items-center gap-2 h-11 px-3 border-b border-border flex-shrink-0">
            <button
              type="button"
              aria-label={`Filter: ${name}`}
              data-tour="library-filter"
              className={`${smallCaps} flex items-center gap-1.5 min-w-0 h-9 px-1 bg-transparent border-none rounded-none hover:bg-transparent ${filter ? 'text-accent' : 'text-text'}`}
              onClick={() => openSheet('filter')}
            >
              <span className={`flex ${filter ? '' : 'text-text-dim'}`}><FilterIcon size={15} /></span>
              <span className="truncate">{filter ? name : 'Filter'}</span>
              <span className="flex text-text-dim"><ChevronIcon size={10} direction="down" /></span>
            </button>
            <div className="flex-1" />
            <button
              type="button"
              aria-label={`Organize by ${modeLabel}`}
              className={`${smallCaps} flex items-center gap-1.5 h-9 px-1 bg-transparent border-none rounded-none text-text-dim whitespace-nowrap hover:bg-transparent`}
              onClick={() => openSheet('organize')}
            >
              <span className="flex"><SortIcon size={15} /></span>
              <span className="text-text">{mode === 'none' ? 'Sort' : modeLabel}</span>
              <ChevronIcon size={10} direction="down" />
            </button>
            <ViewToggle value={viewMode} onChange={setViewMode} size={17} />
            {onSearchChange && (
              <button
                type="button"
                aria-label="Search"
                title="Search"
                onClick={() => setSearchOpen(true)}
                className="w-9 h-9 -mr-1 p-0 flex items-center justify-center bg-transparent border-none rounded-none text-text-dim hover:bg-transparent hover:text-text"
              >
                <SearchIcon size={18} />
              </button>
            )}
          </div>
        )}
        {showScope && (
          <SearchScope value={searchScope} onChange={setSearchScope} className="px-3 py-2 border-b border-border flex-shrink-0" />
        )}
        {spotifyResults && (
          <div data-testid="spotify-search-scroll" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain px-4">
            {spotifyResults}
          </div>
        )}
        {/* One pane per tab, all built, so a swipe slides the next list in drawn (#326). */}
        <TabStack ref={swipeRef} paged className={`flex-1${spotifyResults ? ' hidden' : ''}`}>
          {LIBRARY_TAB_IDS.map(id => (
            <TabPane key={id} tabId={id} paged active={tab === id} className="overflow-y-auto overflow-x-hidden overscroll-y-contain px-2">
              {renderList(id)}
            </TabPane>
          ))}
        </TabStack>
        {sheet === 'filter' && (
          // Nearly full height (#439): the tag tree and its editing need the room.
          <BottomSheet title="Filter" tall top="calc(var(--app-top-inset, 0px) + 12px)" open={sheetOpen} onClose={() => setSheet(null)}>
            <LibraryFilter
              {...filterProps}
              variant="sheet"
              total={shown.length}
              onDone={() => setSheetOpen(false)}
              onManageFolders={onManageFolders && (() => { setSheet(null); onManageFolders() })}
            />
          </BottomSheet>
        )}
        {rotationMenu && (
          <BottomSheet title="Rotation" subject={albumSubject(rotationMenu.album)} open={rotationSheetOpen} onClose={closeRotationMenu}>
            <div role="menu" aria-label="Rotation" className="py-2">
              <RotationOptions sheet value={currentRotation} onPick={pickRotation} />
            </div>
          </BottomSheet>
        )}
        {sheet === 'organize' && (
          <BottomSheet title="Organize by" open={sheetOpen} onClose={() => setSheet(null)}>
            <OrganizeSheetBody options={options} value={mode} onPick={v => { setMode(v); setSheetOpen(false) }} />
          </BottomSheet>
        )}
      </div>
    )
  }

  return (
    <div className="flex-1 flex min-h-0">
      {/* Header rows sit above their scroll panes, not sticky inside them, so a
          trackpad bounce can't drag them down (#291). */}
      <aside aria-label="Filter" data-tour="library-filter" className="w-[272px] flex-shrink-0 border-r border-border flex flex-col min-h-0">
        <LibraryFilter {...filterProps} variant="sidebar" />
      </aside>
      <div className="flex-1 min-w-0 flex flex-col min-h-0">
        <div className="flex-shrink-0 mx-6 flex items-stretch gap-4 h-12 border-b border-border">
          <LibraryTabs value={tab} onChange={onTabChange} />
          <div className="flex-1" />
          <div className="flex items-center gap-4">
            <OrganizeTabs value={mode} onChange={setMode} options={options} />
            <div className="w-px h-4 bg-border" />
            <ViewToggle value={viewMode} onChange={setViewMode} />
            {onSearchChange && (
              <input
                aria-label="Search…"
                placeholder="Search…"
                value={search}
                onChange={e => onSearchChange(e.target.value)}
                className="w-48 bg-surface text-text border border-border rounded px-2.5 py-1 text-sm"
              />
            )}
          </div>
        </div>
        {/* What filters the list, always in view (#439). */}
        {picks.length > 0 && (
          <div className="flex-shrink-0 mx-6 pt-3 flex items-center gap-3">
            <ActivePicks picks={picks} labelOf={labelOf} size="bar" onRemove={p => setFilter(togglePick(picks, p))} />
            <button
              type="button"
              aria-label="Clear filters"
              className={`${smallCaps} flex-shrink-0 h-7 px-1 bg-transparent border-none rounded-none text-text-dim hover:text-text hover:bg-transparent`}
              onClick={() => setFilter([])}
            >
              Clear
            </button>
          </div>
        )}
        {rotationMenu && (
          <RotationPopover anchor={rotationMenu.anchor} value={currentRotation} onPick={pickRotation} onClose={closeRotationMenu} />
        )}
        {showScope && <SearchScope value={searchScope} onChange={setSearchScope} className="flex-shrink-0 mx-6 py-2 border-b border-border" />}
        <div data-testid="library-list-scroll" data-tab={tab} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain px-6 pt-2 pb-6">
          {spotifyResults ?? renderList(tab)}
        </div>
      </div>
    </div>
  )
}

// Memoized (#317): the app re-renders often for things this screen doesn't
// show (the playback bar, pickers); it re-renders only when its props change.
export default memo(LibraryView)
