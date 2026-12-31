import { useState } from 'react'
import { formatReleaseDate, groupByMajor, releaseCount } from '../lib/releaseNotes'
import Spinner from './ui/Spinner'
import BottomSheet from './library/BottomSheet'
import DesktopPanel from './DesktopPanel'
import { ChevronIcon } from './icons'
import TabBar from './TabBar'
import { useScrollPager } from '../hooks/useScrollPager'

// Release notes from Settings (#382): the app's bottom sheet on phones
// (slides up, swipe down to close), a centered panel on desktop. `releases`
// is null while loading. Three tabs (#458): Prod (open first: every release of
// the current major version, then one row per older major version that opens
// to its releases), Beta (what's on beta but not yet released, `beta`, null
// when none) and Roadmap (open milestones).
export default function ReleaseNotesDialog({ releases, roadmap = [], beta = null, failed, desktop, onClose }) {
  const [tab, setTab] = useState('prod')
  const swipeRef = useScrollPager({ tabs: TAB_IDS, activeTab: tab, onChange: setTab })
  let body
  if (releases === null) {
    body = <div className="flex justify-center py-10 px-3"><Spinner size={18} label="Loading release notes" /></div>
  } else if (failed) {
    body = <p className="py-10 text-center text-sm text-text-dim">Couldn&apos;t load release notes.</p>
  } else {
    const { current, older } = groupByMajor(releases)
    const prod = releases.length === 0 ? (
      <p className="py-6 text-center text-sm text-text-dim">No releases yet.</p>
    ) : (
      <div className="flex flex-col gap-3">
        <ol className="m-0 p-0 list-none flex flex-col gap-3">
          {current.map((r, i) => <ReleaseCard key={r.version} release={r} latest={i === 0} />)}
        </ol>
        {older.length > 0 && (
          <ol className="m-0 mt-1 p-0 list-none rounded-xl bg-surface-2 divide-y divide-border overflow-hidden">
            {older.map(g => <OlderMajor key={g.major} group={g} />)}
          </ol>
        )}
      </div>
    )
    const betaBody = beta ? (
      <div className="rounded-xl bg-surface-2 px-4 pt-0.5 pb-4"><ReleaseGroups release={beta} /></div>
    ) : (
      <p className="py-6 text-center text-sm text-text-dim">Nothing on beta that prod doesn&apos;t have.</p>
    )
    const roadmapBody = roadmap.length > 0
      ? <Roadmap roadmap={roadmap} />
      : <p className="py-6 text-center text-sm text-text-dim">Nothing planned yet.</p>
    const panes = { prod, beta: betaBody, roadmap: roadmapBody }
    body = (
      <>
        <TabBar tabs={TABS} activeTab={tab} onTabChange={setTab} ariaLabel="Release notes" />
        {/* Swipe between the tabs (#458): the app's paged scroller, as in the Library filter. */}
        <div ref={swipeRef} className="flex-1 min-h-0 flex overflow-x-auto overflow-y-hidden snap-x snap-mandatory overscroll-x-contain">
          {TABS.map(t => {
            const active = t.id === tab
            return (
              <div
                key={t.id}
                data-tab={t.id}
                inert={!active}
                aria-hidden={active ? undefined : 'true'}
                className={`w-full flex-shrink-0 snap-start snap-always min-h-0 overflow-y-auto overscroll-y-contain px-3 pt-4 pb-4 ${active ? '' : 'pointer-events-none'}`}
              >
                {panes[t.id]}
              </div>
            )
          })}
        </div>
      </>
    )
  }

  // One height for every tab (#458): nearly full height on the phone, like the
  // Library filter; a fixed height on desktop. Each tab scrolls on its own.
  if (!desktop) {
    return (
      <BottomSheet title="Release notes" tall top="calc(var(--app-top-inset, 0px) + 12px)" onClose={onClose}>
        <div data-testid="release-notes-body" className="h-full flex flex-col">{body}</div>
      </BottomSheet>
    )
  }
  return (
    <DesktopPanel title="Release notes" onClose={onClose}>
      <div data-testid="release-notes-body" className="h-[min(64vh,620px)] -mx-3 -mb-4 flex flex-col">{body}</div>
    </DesktopPanel>
  )
}

const TABS = [{ id: 'prod', label: 'Prod' }, { id: 'beta', label: 'Beta' }, { id: 'roadmap', label: 'Roadmap' }]
const TAB_IDS = TABS.map(t => t.id)

// What's coming: open milestones, in order.
function Roadmap({ roadmap }) {
  return (
    <div className="flex flex-col gap-2">
      {roadmap.map(m => (
        <div key={m.title} className="rounded-xl border border-dashed border-border px-4 pt-3 pb-3.5">
          <div className="flex items-center gap-2">
            {m.label && (
              <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-text-dim">{m.label}</span>
            )}
            <h3 className="m-0 font-display text-[20px] leading-tight font-bold normal-case tracking-[0.01em] text-text">{m.title}</h3>
          </div>
          {m.items.length > 0 && (
            <ul className="m-0 mt-2 p-0 list-none flex flex-col gap-1">
              {m.items.map(item => (
                <li key={item} className="relative pl-4 text-[14px] leading-snug text-text-dim">
                  <span aria-hidden="true" className="absolute left-0.5 top-[0.5em] h-1.5 w-1.5 rounded-full border border-text-dim" />
                  {item}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  )
}

function ReleaseGroups({ release }) {
  return (
    <>
      <ReleaseItems label="New" items={release.new} />
      <ReleaseItems label="Improved" items={release.improved} />
      <ReleaseItems label="Fixed" items={release.fixed} />
    </>
  )
}

function ReleaseCard({ release, latest = false, small = false }) {
  return (
    <li className={small ? 'rounded-xl bg-surface px-4 pt-3 pb-3.5' : 'rounded-xl bg-surface-2 px-4 pt-3.5 pb-4'}>
      <div className="flex items-baseline gap-2.5">
        <h3 className={`m-0 font-display leading-none font-bold normal-case tracking-[0.01em] text-text ${small ? 'text-[20px]' : 'text-[26px]'}`}>{release.version}</h3>
        {latest && (
          <span className="self-center rounded-full bg-accent px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-on-accent">Latest</span>
        )}
        <span className="ml-auto text-[13px] text-text-dim whitespace-nowrap">{formatReleaseDate(release.date)}</span>
      </div>
      <ReleaseGroups release={release} />
    </li>
  )
}

// An older major version: one row (v1.x, release count) that opens to its releases.
function OlderMajor({ group }) {
  const [open, setOpen] = useState(false)
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 min-h-12 px-4 py-2.5 text-left bg-transparent border-none rounded-none text-text hover:bg-hover active:bg-selected"
      >
        <span className="font-display text-[18px] leading-none font-bold normal-case tracking-[0.01em]">v{group.major}.x</span>
        <span className="ml-auto text-[13px] text-text-dim whitespace-nowrap">{releaseCount(group.releases.length)}</span>
        <span className="flex text-text-dim transition-transform duration-200" style={{ transform: open ? 'rotate(90deg)' : 'none' }}>
          <ChevronIcon size={12} />
        </span>
      </button>
      {open && (
        <ol className="m-0 px-2 pb-2 list-none flex flex-col gap-2">
          {group.releases.map(r => <ReleaseCard key={r.version} release={r} small />)}
        </ol>
      )}
    </li>
  )
}

function ReleaseItems({ label, items }) {
  if (!items.length) return null
  return (
    <div className="mt-3.5">
      <p className="m-0 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-accent [@media(prefers-color-scheme:light)]:text-[#8a5300]">{label}</p>
      <ul className="m-0 mt-1.5 p-0 list-none flex flex-col gap-1.5">
        {items.map(item => (
          <li key={item} className="relative pl-4 text-[15px] leading-snug text-text">
            <span aria-hidden="true" className="absolute left-0 top-[0.55em] h-1.5 w-1.5 rounded-full bg-accent" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}
