import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useIsMobile } from '../../hooks/useIsMobile'
import { albumArtProps } from '../../lib/albumArt'
import { plural } from '../../lib/libraryGroups'
import BottomSheet from './BottomSheet'
import { albumSubject, artistNames } from '../../lib/sheetSubject'
import { CheckIcon, ChevronIcon, FolderIcon } from '../icons'
import { NO_FOLDER, withNoFolder } from '../../lib/tagTree'

const WIDTH = 300
const MAX_H = 420

// The tag tree as picker rows, in the Tags page's order: each folder as a
// heading, then its subfolders and tags, loose tags last under "No folder".
// Folders start closed; a tap opens one (openKeys). With a search, only
// matching tags and the folders they are in, all open.
function treeRows(tree, byId, q, openKeys) {
  const out = []
  const walk = (nodes, depth, path) => {
    for (const n of nodes) {
      const key = `${path}/${n.id}`
      if (n.kind === 'tag') {
        const c = byId.get(n.id)
        if (c && (!q || c.name.toLowerCase().includes(q))) out.push({ kind: 'tag', key, depth, c })
        continue
      }
      const at = out.length
      const open = !!q || openKeys.has(key)
      if (open) walk(n.children ?? [], depth + 1, key)
      if (out.length > at || !q) out.splice(at, 0, { kind: 'folder', key, depth, name: n.name, open })
    }
  }
  walk(withNoFolder(tree).folders, 0, '')
  return out
}

function Body({ album, collections, tree, memberIds, onToggle, onCreate, autoFocus, isMobile }) {
  const [query, setQuery] = useState('')
  const [naming, setNaming] = useState(false)
  const [newName, setNewName] = useState('')
  const q = query.trim().toLowerCase()
  const shown = useMemo(
    () => (q ? collections.filter(c => c.name.toLowerCase().includes(q)) : collections),
    [collections, q],
  )
  const exact = q && collections.some(c => c.name.toLowerCase() === q)
  const [openKeys, setOpenKeys] = useState(() => new Set())
  const toggleFolder = key => setOpenKeys(prev => {
    const next = new Set(prev)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  const rows = useMemo(() => {
    if (!tree) return shown.map(c => ({ kind: 'tag', key: c.id, depth: 0, c }))
    return treeRows(tree, new Map(collections.map(c => [c.id, c])), q, openKeys)
  }, [tree, shown, collections, q, openKeys])
  const indent = depth => ({ paddingLeft: `calc(${isMobile ? '1rem' : '0.75rem'} + ${depth * 16}px)` })
  const text = isMobile ? 'text-[15px]' : 'text-[13px]'
  // One side padding for every part of the picker, so everything lines up.
  const px = isMobile ? 'px-4' : 'px-3'

  function create(name) {
    if (!name.trim()) return
    onCreate(name.trim())
    // A new tag has no folder: open No folder so it shows, checked.
    setOpenKeys(prev => new Set(prev).add(`/${NO_FOLDER}`))
    setQuery('')
    setNewName('')
    setNaming(false)
  }

  return (
    <div className="flex flex-col min-h-0 h-full">
      {/* On the phone the sheet shows the album itself (#348). */}
      {!isMobile && <div className={`flex items-center gap-3 ${px} py-2.5 border-b border-border flex-shrink-0`}>
        {album.image_url
          ? <img {...albumArtProps(album.image_url, 40)} alt="" className="w-9 h-9 object-cover flex-shrink-0" />
          : <div className="w-9 h-9 bg-surface-2 flex-shrink-0" />}
        <div className="min-w-0 leading-tight">
          <div className={`truncate font-semibold text-text ${text}`}>{album.name}</div>
          <div className="text-xs text-text-dim">{plural(memberIds.size, 'tag')}</div>
        </div>
      </div>}
      <div className={`${px} pt-3 pb-2 flex-shrink-0`}>
        <input
          autoFocus={autoFocus}
          className={`w-full ${isMobile ? '!text-base' : ''}`}
          placeholder="Find a tag…"
          aria-label="Find a tag"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && q && !exact) create(query)
          }}
        />
      </div>
      <div data-testid="tag-picker-list" className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-1">
        {rows.map(row => {
          if (row.kind === 'folder') {
            return (
              <button
                key={row.key}
                type="button"
                data-testid="tag-picker-row"
                aria-expanded={row.open}
                aria-label={row.name}
                onClick={() => toggleFolder(row.key)}
                className={`w-full flex items-center gap-2 ${px} ${isMobile ? 'min-h-12' : 'min-h-8'} ${text} font-semibold text-text text-left bg-transparent border-none rounded-none hover:bg-hover active:bg-selected`}
                style={indent(row.depth)}
              >
                <span aria-hidden="true" className="flex text-accent"><FolderIcon size={isMobile ? 18 : 14} open={row.open} /></span>
                <span className="flex-1 min-w-0 truncate">{row.name}</span>
                <span aria-hidden="true" className="w-5 flex-shrink-0 flex justify-end text-text-dim"><ChevronIcon size={isMobile ? 12 : 10} direction={row.open ? 'down' : 'right'} /></span>
              </button>
            )
          }
          const c = row.c
          const checked = memberIds.has(c.id)
          return (
            <label
              key={row.key}
              data-testid="tag-picker-row"
              className={`relative flex items-center gap-3 ${px} cursor-pointer hover:bg-hover active:bg-selected ${isMobile ? 'min-h-12' : 'min-h-8'} ${text}`}
              style={tree ? indent(row.depth) : undefined}
            >
              {/* A real checkbox, invisible over the whole row, for taps, keyboard
                  and screen readers; the row shows a trailing amber check. */}
              <input
                type="checkbox"
                className="peer absolute inset-0 w-full h-full m-0 opacity-0 cursor-pointer"
                checked={checked}
                onChange={() => onToggle(c.id, !checked)}
                aria-label={c.name}
              />
              <span className={`flex-1 min-w-0 truncate ${checked ? 'text-text font-semibold' : 'text-text'}`}>{c.name}</span>
              {c.album_count != null && <span className="text-xs tabular-nums text-text-dim">{c.album_count}</span>}
              <span aria-hidden="true" className="w-5 flex-shrink-0 flex justify-end text-accent peer-focus-visible:outline peer-focus-visible:outline-1 peer-focus-visible:outline-accent">
                {checked && <CheckIcon size={isMobile ? 18 : 14} />}
              </span>
            </label>
          )
        })}
        {!rows.some(r => r.kind === 'tag') && <div className={`${px} py-2 text-[13px] text-text-dim`}>No tags match.</div>}
      </div>
      <div className={`border-t border-border ${px} ${isMobile ? 'py-3' : 'py-2'} flex-shrink-0`}>
        {naming ? (
          <input
            autoFocus
            className={`w-full ${isMobile ? '!text-base' : ''}`}
            placeholder="New tag name"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') create(newName)
              else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setNaming(false) }
            }}
          />
        ) : q && !exact ? (
          <button
            type="button"
            aria-label={`New tag “${query.trim()}”`}
            className={`bg-transparent border-none p-0 text-accent font-semibold truncate max-w-full hover:bg-transparent ${text}`}
            onClick={() => create(query)}
          >
            + New tag “{query.trim()}”
          </button>
        ) : (
          <button
            type="button"
            aria-label="New tag"
            className={`bg-transparent border-none p-0 text-accent font-semibold hover:bg-transparent ${text}`}
            onClick={() => setNaming(true)}
          >
            + New tag
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * Per-album tag picker (#263): check a tag to add the album to it, uncheck to
 * take it out, search, or make a new tag. A dropdown by the badge on desktop,
 * a bottom sheet on phone.
 */
export default function TagPicker({ album, collections, tree = null, albumCollectionMap = {}, anchorEl = null, onToggle, onCreate, onClose }) {
  const isMobile = useIsMobile()
  const memberIds = new Set(albumCollectionMap[album.service_id] ?? [])
  const [pos, setPos] = useState(null)
  const onCloseRef = useRef(onClose)
  useLayoutEffect(() => { onCloseRef.current = onClose })

  // Escape closes the desktop dropdown (the phone sheet handles its own).
  useEffect(() => {
    if (isMobile) return undefined
    function onKey(e) {
      if (e.key === 'Escape') onCloseRef.current?.()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [isMobile])

  useLayoutEffect(() => {
    if (isMobile) return
    const r = anchorEl?.getBoundingClientRect?.()
    const vw = window.innerWidth
    const vh = window.innerHeight
    if (!r || (!r.width && !r.height)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- positions the dropdown from the anchor's DOM rect
      setPos({ top: Math.max(16, (vh - MAX_H) / 2), left: Math.max(16, (vw - WIDTH) / 2) })
      return
    }
    const left = Math.min(Math.max(8, r.right - WIDTH), vw - WIDTH - 8)
    const below = vh - r.bottom - 8
    const top = below >= Math.min(MAX_H, 260) ? r.bottom + 4 : Math.max(8, r.top - 4 - Math.min(MAX_H, r.top - 12))
    setPos({ top, left, maxHeight: Math.min(MAX_H, below >= 260 ? below : r.top - 12) })
  }, [anchorEl, isMobile])

  const body = (
    <Body
      album={album}
      collections={collections}
      tree={tree}
      memberIds={memberIds}
      onToggle={onToggle}
      onCreate={onCreate}
      onClose={onClose}
      autoFocus={!isMobile}
      isMobile={isMobile}
    />
  )

  if (isMobile) {
    return (
      <BottomSheet title="Tags" subject={albumSubject(album, [artistNames(album), plural(memberIds.size, 'tag')].filter(Boolean).join(' · '))} grow onClose={onClose} className="h-[60dvh]">
        {body}
      </BottomSheet>
    )
  }

  return createPortal(
    <>
      <div data-testid="tag-picker-backdrop" className="fixed inset-0 z-[600]" onPointerDown={onClose} />
      <div
        role="dialog"
        aria-label={`Tags for ${album.name}`}
        className="fixed z-[601] flex flex-col bg-surface border border-border rounded shadow-[0_12px_32px_rgb(0_0_0/0.35)]"
        style={{ width: WIDTH, maxHeight: pos?.maxHeight ?? MAX_H, top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? 'visible' : 'hidden' }}
      >
        {body}
      </div>
    </>,
    document.body,
  )
}
