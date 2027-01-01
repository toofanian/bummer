import { useEffect, useState } from 'react'
import {
  FUNNEL, errorName, featureName, formatMs, screenName, shortRoute, stepName,
} from '../lib/healthLabels'
import { fetchHealth } from './fetchHealth.js'

// Public health totals at thedeathofshuffle.com/health (#508): how the app is
// going for everyone, from GET /public/health. Totals only: no ids, no one
// person's activity. A count of 1-4 people arrives as null and shows as "<5",
// and rows fewer than 5 people share never arrive at all.

const PERIODS = [
  [1, '24 hours'],
  [7, '7 days'],
  [30, '30 days'],
]
const SLOW_MS = 1500
const MIN = 5
const hidden = v => v === null
const n = v => (hidden(v) ? `<${MIN}` : Number.isFinite(v) ? v.toLocaleString() : '–')
const people = count => `${n(count)} ${count === 1 ? 'person' : 'people'}`
const pct = (part, whole) => (hidden(part) || hidden(whole) ? '' : whole > 0 ? ` · ${Math.round((part / whole) * 100)}%` : '')
// Bars for a hidden count get a sliver, never a guessed height.
const num = v => (Number.isFinite(v) ? v : 0)
const problemText = 'text-red-400 [@media(prefers-color-scheme:light)]:text-red-700'
const problemFill = 'bg-red-400 [@media(prefers-color-scheme:light)]:bg-red-700'

function Panel({ title, testId, wide = false, children }) {
  return (
    <section data-testid={testId} className={`flex flex-col gap-3 min-w-0 ${wide ? 'md:col-span-2' : ''}`}>
      <h2 className="m-0 font-display font-extrabold text-[15px] uppercase tracking-[0.06em] text-text-dim">{title}</h2>
      {children}
    </section>
  )
}

function Stat({ label, value, sub, problem = false, className = '' }) {
  return (
    <div className={`flex flex-col gap-0.5 min-w-0 p-3 rounded-lg bg-surface ${className}`}>
      <span className={`font-display font-extrabold text-[30px] leading-none tracking-[0.02em] ${problem ? problemText : 'text-text'}`}>{value}</span>
      <span className="text-[13px] leading-snug text-text-dim truncate">{label}</span>
      {sub && <span className="text-[12px] leading-snug text-text-dim truncate">{sub}</span>}
    </div>
  )
}

// A labelled horizontal bar: the bar is the share of `max`.
function BarRow({ label, detail, value, max, problem = false, mono = false }) {
  const width = max > 0 ? Math.max(2, (num(value) / max) * 100) : 0
  return (
    <div className="w-full flex flex-col gap-1 py-1.5">
      <span className="flex items-baseline justify-between gap-3 min-w-0 leading-snug">
        <span className={`truncate ${mono ? 'font-mono text-[13px]' : 'text-[15px]'}`}>{label}</span>
        <span className="flex-shrink-0 text-[13px] tabular-nums text-text-dim">{detail}</span>
      </span>
      <span className="block h-1.5 rounded-full bg-surface-2 overflow-hidden" aria-hidden="true">
        <span className={`block h-full rounded-full ${problem ? problemFill : 'bg-accent'}`} style={{ width: `${width}%` }} />
      </span>
    </div>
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
          className={`min-h-9 px-3 rounded-md border-none text-[14px] font-semibold cursor-pointer ${days === d ? 'bg-surface-2 text-text' : 'bg-transparent text-text-dim hover:text-text'}`}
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
  const maxActive = Math.max(1, ...daily.map(d => num(d.active)))
  const maxSignups = Math.max(1, ...daily.map(d => num(d.signups)))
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
            aria-label={`${label(d)}: ${n(d.active)} active, ${n(d.signups)} new`}
            onMouseEnter={() => setHover(i)}
            onClick={() => setHover(i)}
            className="flex-1 h-full flex items-end cursor-default"
          >
            <div
              className={`w-full rounded-t-[3px] bg-accent ${i === shown ? '' : 'opacity-70'}`}
              style={{ height: `${Math.max(2, (num(d.active) / maxActive) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="flex items-end gap-[2px] h-7" aria-hidden="true">
        {daily.map((d, i) => (
          <div key={d.date} className="flex-1 h-full flex items-end" onMouseEnter={() => setHover(i)}>
            <div
              className={`w-full rounded-t-[2px] bg-text-dim ${i === shown ? '' : 'opacity-50'}`}
              style={{ height: `${hidden(d.signups) ? 6 : Math.max(d.signups ? 6 : 0, (num(d.signups) / maxSignups) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-between text-[12px] text-text-dim">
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
    acc[name] = (acc[name] ?? 0) + num(count)
    return acc
  }, {})
  const stopList = Object.entries(stopRows).sort((a, b) => b[1] - a[1])
  const stopMax = Math.max(0, ...stopList.map(([, c]) => c))
  return (
    <>
      <div className="flex flex-col">
        {FUNNEL.map(([key, label]) => {
          const value = funnel?.[key] ?? 0
          return (
            <BarRow
              key={key}
              label={label}
              value={value}
              max={num(top)}
              detail={key === 'signed_up' ? n(top) : `${n(value)}${pct(value, top)}`}
            />
          )
        })}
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

function Problems({ data }) {
  const sync = data.sync ?? {}
  const conn = data.connections ?? {}
  const errors = data.errors ?? []
  const maxPeople = Math.max(0, ...errors.map(e => e.people))
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Need to reconnect Spotify" value={n(conn.reconnect_people)} problem={conn.reconnect_people !== 0} sub={`of ${n(conn.connected)} connected`} />
        <Stat label="Hit Spotify's rate limit" value={n(conn.rate_limited_people)} problem={conn.rate_limited_people !== 0} />
        <Stat label="Library syncs failed" value={n(sync.failed)} problem={num(sync.failed) > 0} sub={`of ${n(sync.runs)} runs`} />
        <Stat label="Library sync, typical" value={formatMs(sync.median_ms)} sub={`slowest 10%: ${formatMs(sync.p90_ms)}`} />
      </div>
      {errors.length === 0 ? (
        <p className="m-0 text-[15px] text-text-dim">No errors</p>
      ) : (
        <div className="flex flex-col">
          {errors.map(e => (
            <BarRow
              key={e.key}
              label={errorName(e.key)}
              value={e.people}
              max={maxPeople}
              problem
              detail={`${people(e.people)} · ${n(e.times)}×`}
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

function Features({ routes }) {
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
    <div className="flex flex-col">
      {merged.map(r => (
        <BarRow key={r.label} label={r.label} value={r.people} max={max} detail={`${people(r.people)} · ${n(r.calls)}×`} />
      ))}
    </div>
  )
}

function Screens({ screens }) {
  const rows = [...(screens ?? [])].sort((a, b) => b.people - a.people)
  const max = Math.max(0, ...rows.map(r => r.people))
  return (
    <div className="flex flex-col">
      {rows.map(r => (
        <BarRow key={r.screen} label={screenName(r.screen)} value={r.people} max={max} detail={`${people(r.people)} · ${n(r.opens)} opens`} />
      ))}
    </div>
  )
}

function Totals({ data }) {
  const signups = (data.daily ?? []).slice(-data.days).reduce((s, d) => s + num(d.signups), 0)
  const devices = data.devices ?? {}
  const deviceTotal = num(devices.phone) + num(devices.desktop)
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-10">
      <Panel title="People" testId="health-active" wide>
        <div className="grid gap-2 grid-cols-2 md:grid-cols-5">
          <Stat label="Active today" value={n(data.active?.day)} />
          <Stat label="Active this week" value={n(data.active?.week)} />
          <Stat label="Active this month" value={n(data.active?.month)} />
          <Stat label="Accounts" value={n(data.accounts)} sub={`${n(signups)} new`} />
          {deviceTotal > 0 && (
            <Stat
              label="On phone"
              value={hidden(devices.phone) ? n(null) : `${Math.round((num(devices.phone) / deviceTotal) * 100)}%`}
              sub={`${n(devices.desktop)} on desktop`}
              className="col-span-2 md:col-span-1"
            />
          )}
        </div>
        <Daily daily={data.daily ?? []} />
      </Panel>

      <Panel title="Setup" testId="health-setup">
        <Setup funnel={data.funnel} stops={data.setup_stops} />
      </Panel>

      <Panel title="Problems" testId="health-problems">
        <Problems data={data} />
      </Panel>

      <Panel title="Speed" testId="health-speed">
        <Speed routes={data.routes} />
      </Panel>

      <Panel title="Features" testId="health-features">
        <Features routes={data.routes} />
      </Panel>

      <Panel title="Screens" testId="health-screens">
        <Screens screens={data.screens} />
      </Panel>
    </div>
  )
}

export default function HealthStats({ load = fetchHealth }) {
  const [days, setDays] = useState(7)
  const [state, setState] = useState({ days: null, data: null, failed: false })

  useEffect(() => {
    let live = true
    load(days)
      .then(data => { if (live) setState({ days, data, failed: false }) })
      .catch(() => { if (live) setState(s => ({ ...s, days, failed: true })) })
    return () => { live = false }
  }, [days, load])

  const { data, failed } = state
  let body
  if (failed && !data) body = <p className="lp-lead">The numbers aren&apos;t available right now.</p>
  else if (!data) body = <p className="lp-lead" data-testid="health-loading">Loading…</p>
  else body = <Totals data={data} />

  return (
    <div className="flex flex-col gap-8 mt-8" data-testid="health-stats">
      <Period days={days} onChange={setDays} />
      {body}
      <p className="lp-fineprint">Anonymous totals. Anything fewer than {MIN} people share is left out or shown as &lt;{MIN}.</p>
    </div>
  )
}
