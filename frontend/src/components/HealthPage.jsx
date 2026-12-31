import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiFetch } from '../api'
import PageBar from './PageBar'
import ErrorState from './ErrorState'
import { RowsSkeleton } from './ui/Skeleton'
import { useIsMobile } from '../hooks/useIsMobile'
import {
  FUNNEL, ago, errorName, featureName, formatMs, screenName, shortRoute, stepName,
} from '../lib/healthLabels'

// App health (#508): the owner's view of how the app is going for everyone.
// Only owners get here (Settings shows the row when /startup says owner, and
// the backend answers 404 to anyone else). Numbers are anonymous: people are
// random ids, routes are patterns.

const PERIODS = [
  [1, '24 hours'],
  [7, '7 days'],
  [30, '30 days'],
]
const SLOW_MS = 1500
const n = v => (Number.isFinite(v) ? v.toLocaleString() : '–')
const people = count => `${n(count)} ${count === 1 ? 'person' : 'people'}`
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0)
const problemText = 'text-red-400 [@media(prefers-color-scheme:light)]:text-red-700'
const problemFill = 'bg-red-400 [@media(prefers-color-scheme:light)]:bg-red-700'

function Panel({ title, testId, wide = false, children }) {
  return (
    <section data-testid={testId} className={`flex flex-col gap-3 min-w-0 ${wide ? 'md:col-span-2' : ''}`}>
      <h2 className="m-0 font-display font-normal text-[15px] uppercase tracking-[0.06em] text-text-dim">{title}</h2>
      {children}
    </section>
  )
}

function Stat({ label, value, sub, problem = false, className = '' }) {
  return (
    <div className={`flex flex-col gap-0.5 min-w-0 p-3 rounded-lg bg-surface ${className}`}>
      <span className={`font-display text-[30px] leading-none tracking-[0.02em] ${problem ? problemText : 'text-text'}`}>{value}</span>
      <span className="text-[13px] text-text-dim truncate">{label}</span>
      {sub && <span className="text-[12px] text-text-dim truncate">{sub}</span>}
    </div>
  )
}

// A labelled horizontal bar: the bar is the share of `max`.
function BarRow({ label, detail, value, max, problem = false, mono = false, onClick }) {
  const width = max > 0 ? Math.max(2, (value / max) * 100) : 0
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className="w-full flex flex-col gap-1 py-1.5 text-left bg-transparent border-none rounded-none p-0 text-text"
    >
      <span className="flex items-baseline justify-between gap-3 min-w-0">
        <span className={`truncate ${mono ? 'font-mono text-[12px]' : 'text-[14px]'}`}>{label}</span>
        <span className="flex-shrink-0 text-[13px] tabular-nums text-text-dim">{detail}</span>
      </span>
      <span className="block h-1.5 rounded-full bg-surface-2 overflow-hidden" aria-hidden="true">
        <span className={`block h-full rounded-full ${problem ? problemFill : 'bg-accent'}`} style={{ width: `${width}%` }} />
      </span>
    </Tag>
  )
}

function Period({ days, onChange }) {
  return (
    <div role="radiogroup" aria-label="Period" className="self-start inline-flex p-0.5 rounded-lg bg-surface">
      {PERIODS.map(([d, label]) => (
        <button
          key={d}
          type="button"
          role="radio"
          aria-checked={days === d}
          onClick={() => onChange(d)}
          className={`min-h-9 px-3 rounded-md border-none text-[13px] font-semibold cursor-pointer ${days === d ? 'bg-surface-2 text-text' : 'bg-transparent text-text-dim hover:bg-transparent hover:text-text'}`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

// Active people per day, 30 days. Sign-ups get their own row below: two
// measures, two scales, never one dual axis.
function Daily({ daily }) {
  const [hover, setHover] = useState(null)
  const maxActive = Math.max(1, ...daily.map(d => d.active))
  const maxSignups = Math.max(1, ...daily.map(d => d.signups))
  const shown = hover ?? daily.length - 1
  const day = daily[shown]
  const label = d => new Date(`${d.date}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return (
    <div className="flex flex-col gap-2" onMouseLeave={() => setHover(null)}>
      <div className="flex items-baseline justify-between text-[13px] text-text-dim">
        <span>{day ? label(day) : ''}</span>
        <span className="tabular-nums">
          <span className="text-text">{n(day?.active)}</span> active · <span className="text-text">{n(day?.signups)}</span> new
        </span>
      </div>
      <div className="flex items-end gap-[2px] h-24" role="list" aria-label="Active people per day">
        {daily.map((d, i) => (
          <div
            key={d.date}
            role="listitem"
            data-testid="health-day"
            aria-label={`${label(d)}: ${d.active} active, ${d.signups} new`}
            onMouseEnter={() => setHover(i)}
            onClick={() => setHover(i)}
            className="flex-1 h-full flex items-end cursor-default"
          >
            <div
              className={`w-full rounded-t-[3px] bg-accent ${i === shown ? '' : 'opacity-70'}`}
              style={{ height: `${Math.max(2, (d.active / maxActive) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="flex items-end gap-[2px] h-7" aria-hidden="true">
        {daily.map((d, i) => (
          <div key={d.date} className="flex-1 h-full flex items-end" onMouseEnter={() => setHover(i)}>
            <div
              className={`w-full rounded-t-[2px] bg-text-dim ${i === shown ? '' : 'opacity-50'}`}
              style={{ height: `${Math.max(d.signups ? 6 : 0, (d.signups / maxSignups) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-text-dim">
        <span>{daily[0] ? label(daily[0]) : ''}</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-[2px] bg-accent" aria-hidden="true" />Active</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-[2px] bg-text-dim" aria-hidden="true" />New</span>
        </span>
        <span>Today</span>
      </div>
    </div>
  )
}

function Setup({ funnel, stops }) {
  const top = funnel?.signed_up ?? 0
  const stopRows = Object.entries(stops ?? {}).reduce((acc, [step, count]) => {
    const name = stepName(step)
    acc[name] = (acc[name] ?? 0) + count
    return acc
  }, {})
  const stopList = Object.entries(stopRows).sort((a, b) => b[1] - a[1])
  const stopMax = Math.max(0, ...stopList.map(([, c]) => c))
  return (
    <>
      <div className="flex flex-col">
        {FUNNEL.map(([key, label]) => (
          <BarRow
            key={key}
            label={label}
            value={funnel?.[key] ?? 0}
            max={top}
            detail={key === 'signed_up' ? n(top) : `${n(funnel?.[key] ?? 0)} · ${pct(funnel?.[key] ?? 0, top)}%`}
          />
        ))}
      </div>
      {stopList.length > 0 && (
        <div className="flex flex-col pt-1">
          <h3 className="m-0 text-[13px] font-semibold text-text-dim">Stopped in Spotify setup</h3>
          {stopList.map(([label, count]) => (
            <BarRow key={label} label={label} value={count} max={stopMax} detail={n(count)} problem />
          ))}
        </div>
      )}
    </>
  )
}

function Problems({ data, now }) {
  const sync = data.sync ?? {}
  const conn = data.connections ?? {}
  const errors = data.errors ?? []
  const maxPeople = Math.max(0, ...errors.map(e => e.people))
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Need to reconnect Spotify" value={n(conn.reconnect_people)} problem={conn.reconnect_people > 0} sub={`of ${n(conn.connected)} connected`} />
        <Stat label="Hit Spotify's rate limit" value={n(conn.rate_limited_people)} problem={conn.rate_limited_people > 0} />
        <Stat label="Library syncs failed" value={n(sync.failed)} problem={sync.failed > 0} sub={`of ${n(sync.runs)} runs`} />
        <Stat label="Library sync, typical" value={formatMs(sync.median_ms)} sub={`slowest 10%: ${formatMs(sync.p90_ms)}`} />
      </div>
      {errors.length === 0 ? (
        <p className="m-0 text-[14px] text-text-dim">No errors</p>
      ) : (
        <div className="flex flex-col">
          {errors.map(e => (
            <BarRow
              key={e.key}
              label={errorName(e.key)}
              value={e.people}
              max={maxPeople}
              problem
              detail={`${people(e.people)} · ${n(e.times)}× · ${ago(e.last_at, now)}`}
            />
          ))}
        </div>
      )}
    </>
  )
}

function Speed({ routes }) {
  const rows = [...(routes ?? [])]
    .sort((a, b) => b.slow - a.slow || b.avg_ms - a.avg_ms)
    .slice(0, 10)
  const max = Math.max(SLOW_MS * 2, ...rows.map(r => r.avg_ms ?? 0))
  return (
    <div className="flex flex-col">
      {rows.map(r => (
        <BarRow
          key={r.route}
          mono
          label={shortRoute(r.route)}
          value={r.avg_ms ?? 0}
          max={max}
          problem={(r.avg_ms ?? 0) >= SLOW_MS}
          detail={`${formatMs(r.avg_ms)} · ${n(r.slow)} slow of ${n(r.calls)}`}
        />
      ))}
    </div>
  )
}

function Use({ routes, testId, title }) {
  const rows = (routes ?? [])
    .map(r => ({ ...r, label: featureName(r.route) }))
    .filter(r => r.label)
    .sort((a, b) => b.people - a.people)
  const merged = []
  for (const r of rows) {
    const same = merged.find(m => m.label === r.label)
    if (same) { same.people = Math.max(same.people, r.people); same.calls += r.calls } else merged.push({ ...r })
  }
  const max = Math.max(0, ...merged.map(r => r.people))
  return (
    <Panel title={title} testId={testId}>
      <div className="flex flex-col">
        {merged.map(r => (
          <BarRow key={r.label} label={r.label} value={r.people} max={max} detail={`${people(r.people)} · ${n(r.calls)}×`} />
        ))}
      </div>
    </Panel>
  )
}

function Screens({ screens }) {
  const rows = [...(screens ?? [])].filter(s => s.screen !== 'health').sort((a, b) => b.people - a.people)
  const max = Math.max(0, ...rows.map(r => r.people))
  return (
    <Panel title="Screens" testId="health-screens">
      <div className="flex flex-col">
        {rows.map(r => (
          <BarRow key={r.screen} label={screenName(r.screen)} value={r.people} max={max} detail={`${people(r.people)} · ${n(r.opens)} opens`} />
        ))}
      </div>
    </Panel>
  )
}

function People({ people: rows, now, onOpen }) {
  const people = rows
  if (!people?.length) return <p className="m-0 text-[14px] text-text-dim">No one hit a problem</p>
  return (
    <div className="flex flex-col">
      {people.map(p => (
        <button
          key={p.id}
          type="button"
          onClick={() => onOpen(p.id)}
          className="w-full flex items-center gap-3 min-h-12 py-2 px-0 text-left bg-transparent border-x-0 border-t-0 border-b border-border rounded-none text-text cursor-pointer hover:bg-hover"
        >
          <span className="font-mono text-[12px] text-text-dim w-[72px] flex-shrink-0">{p.id.slice(0, 8)}</span>
          <span className="flex-1 min-w-0 truncate text-[14px]">{errorName(p.last_key)}</span>
          <span className="flex-shrink-0 text-[13px] tabular-nums text-text-dim">
            <span className={problemText}>{n(p.problems)}</span> · {p.device ?? '–'} · {ago(p.last_at, now)}
          </span>
        </button>
      ))}
    </div>
  )
}

function describeStep(e) {
  switch (e.kind) {
    case 'open': return { text: 'Opened the app' }
    case 'view': return { text: screenName(e.name) }
    case 'calls': return { text: `${shortRoute(e.name)} ×${n(e.count)}`, detail: formatMs(e.count ? e.ms / e.count : null), mono: true, quiet: true }
    case 'crash': return { text: errorName(`crash:${e.name}`), detail: e.code, problem: true }
    case 'sync': return {
      text: e.code === 'ok' ? 'Library synced' : errorName('sync_failed'),
      detail: `${formatMs(e.ms)}${e.count != null ? ` · ~${n(e.count)} albums` : ''}`,
      problem: e.code !== 'ok',
    }
    case 'api': {
      const failed = e.status === 0 || e.status >= 400
      return {
        text: failed ? errorName(e.code ?? `http_${e.status}`) : 'Slow',
        detail: `${shortRoute(e.name)} · ${formatMs(e.ms)}`,
        problem: failed,
      }
    }
    default: return { text: e.kind }
  }
}

function PersonPath({ id, session, desktop, onClose }) {
  const [events, setEvents] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    apiFetch(`/admin/health/people/${encodeURIComponent(id)}`, {}, session)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error('failed'))))
      .then(rows => { if (live) setEvents(Array.isArray(rows) ? rows : []) })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [id, session])
  const first = events?.[0]
  const time = iso => new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })
  return (
    <div
      className="fixed inset-0 z-[700] flex justify-end bg-scrim"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Person ${id.slice(0, 8)}`}
        data-testid="health-path"
        className={`flex flex-col bg-bg border-l border-border h-full ${desktop ? 'w-[420px]' : 'w-full'}`}
      >
        <div className="flex items-center justify-between gap-3 h-12 px-4 border-b border-border flex-shrink-0 pt-[env(safe-area-inset-top)] box-content">
          <div className="flex flex-col min-w-0">
            <span className="font-mono text-[13px] text-text truncate">{id.slice(0, 8)}</span>
            {first && <span className="text-[12px] text-text-dim">{first.device ?? '–'} · {first.build ?? '–'}</span>}
          </div>
          <button type="button" onClick={onClose} className="min-h-9 px-3 rounded-lg border-none bg-surface-2 text-sm font-semibold text-text cursor-pointer">
            Close
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-y-contain px-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
          {failed && <ErrorState kind="server" fullScreen={false} />}
          {!events && !failed && <RowsSkeleton count={8} cover={0} />}
          {events?.length === 0 && <p className="py-6 text-[14px] text-text-dim">Nothing in the last 7 days</p>}
          <ol className="m-0 p-0 list-none">
            {events?.map((e, i) => {
              const s = describeStep(e)
              return (
                <li key={i} data-testid="health-step" className="flex gap-3 py-2 border-b border-border">
                  <span className="w-[86px] flex-shrink-0 text-[12px] tabular-nums text-text-dim pt-0.5">{time(e.at)}</span>
                  <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${s.problem ? problemFill : s.quiet ? 'bg-surface-2' : 'bg-accent'}`} aria-hidden="true" />
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className={`truncate ${s.mono ? 'font-mono text-[12px] text-text-dim' : 'text-[14px]'} ${s.problem ? problemText : s.mono ? '' : 'text-text'}`}>{s.text}</span>
                    {s.detail && <span className="text-[12px] text-text-dim truncate">{s.detail}</span>}
                  </span>
                </li>
              )
            })}
          </ol>
        </div>
      </div>
    </div>
  )
}

export default function HealthPage({ session, onClose }) {
  const desktop = !useIsMobile()
  const [days, setDays] = useState(7)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [person, setPerson] = useState(null)

  useEffect(() => {
    let live = true
    apiFetch(`/admin/health?days=${days}`, {}, session)
      .then(res => (res.ok ? res.json() : Promise.reject(Object.assign(new Error('failed'), { status: res.status }))))
      .then(body => { if (live) { setData(body); setError(null) } })
      .catch(err => { if (live) setError(err) })
    return () => { live = false }
  }, [days, session, attempt])

  const retry = useCallback(() => { setError(null); setAttempt(a => a + 1) }, [])
  // Times read against when the server built the numbers.
  const now = useMemo(() => Date.parse(data?.generated_at ?? '') || 0, [data])

  let body
  if (error && !data) {
    body = <ErrorState error={error} onRetry={retry} fullScreen={false} />
  } else if (!data) {
    body = <RowsSkeleton count={10} cover={0} testId="health-loading" />
  } else {
    const signups = (data.daily ?? []).slice(-data.days).reduce((s, d) => s + (d.signups ?? 0), 0)
    const devices = data.devices ?? {}
    const deviceTotal = (devices.phone ?? 0) + (devices.desktop ?? 0)
    body = (
      <div className={`grid gap-x-12 gap-y-8 ${desktop ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <Panel title="People" testId="health-active" wide>
          <div className={`grid gap-2 ${desktop ? 'grid-cols-5' : 'grid-cols-2'}`}>
            <Stat label="Active today" value={n(data.active?.day)} />
            <Stat label="Active this week" value={n(data.active?.week)} />
            <Stat label="Active this month" value={n(data.active?.month)} />
            <Stat label="Accounts" value={n(data.accounts)} sub={`${n(signups)} new`} />
            {deviceTotal > 0 && (
              <Stat label="On phone" value={`${pct(devices.phone ?? 0, deviceTotal)}%`} sub={`${n(devices.desktop ?? 0)} on desktop`} className={desktop ? '' : 'col-span-2'} />
            )}
          </div>
          <Daily daily={data.daily ?? []} />
        </Panel>

        <Panel title="Setup" testId="health-setup">
          <Setup funnel={data.funnel} stops={data.setup_stops} />
        </Panel>

        <Panel title="Problems" testId="health-problems">
          <Problems data={data} now={now} />
        </Panel>

        <Panel title="Speed" testId="health-speed">
          <Speed routes={data.routes} />
        </Panel>

        <Panel title="People with problems" testId="health-people">
          <People people={data.people} now={now} onOpen={setPerson} />
        </Panel>

        <Use routes={data.routes} testId="health-features" title="Features" />
        <Screens screens={data.screens} />
      </div>
    )
  }

  return (
    <div data-testid="health-page" className="w-full h-full flex flex-col bg-bg overflow-hidden">
      <PageBar title="Health" backLabel="Settings" onBack={onClose} />
      <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
        <div className={`flex flex-col gap-6 ${desktop ? 'px-8 pt-6 pb-12 max-w-[1200px]' : 'px-4 pt-4 pb-[calc(96px+env(safe-area-inset-bottom))]'}`}>
          <Period days={days} onChange={setDays} />
          {body}
        </div>
      </div>
      {person && <PersonPath id={person} session={session} desktop={desktop} onClose={() => setPerson(null)} />}
    </div>
  )
}
