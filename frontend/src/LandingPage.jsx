import { useEffect, useRef, useState } from 'react'
import { SCREENS, screenById } from './landing/screens.js'
import { formatReleaseDate, groupByMajor, releaseCount, useReleaseNotes } from './lib/releaseNotes.js'
import { pageFor } from './landing/pageFor.js'
import HealthStats from './landing/HealthStats.jsx'

const RELEASES_PATH = '/releases'
const HEALTH_PATH = '/health'

// The public one-pager at thedeathofshuffle.com (#368). Plain sections, no
// scroll-driven effects: nothing listens to scroll and nothing animates in.

const APP_URL = 'https://app.thedeathofshuffle.com'
const REPO_URL = 'https://github.com/toofanian/bummer'
const LINKS = {
  bug: `${REPO_URL}/issues/new?template=bug.yml`,
  idea: `${REPO_URL}/discussions/categories/ideas`,
}

const NAV = [
  { href: '#tour', label: 'Tour' },
  { href: '#start', label: 'Get started' },
  { href: RELEASES_PATH, label: 'Release notes', page: 'releases' },
]

const TOUR = [
  { id: 'home', phone: 'home', desktop: 'home-desktop', label: 'Home', title: 'Four lists of your albums', body: 'Your recent albums, and ones related to them.' },
  { id: 'library', phone: 'library-phone', desktop: 'library', label: 'Library', title: 'Every saved album', body: 'Sort, filter and browse by artist or label.' },
  { id: 'tags', phone: 'tags-phone', desktop: 'tags', label: 'Tags', title: 'Tags and folders', body: 'Tag albums your way and filter by any tag.' },
  { id: 'digest', phone: 'digest-phone', desktop: 'digest', label: 'Digest', title: 'What changed in your library', body: 'Albums added and removed, week by week.' },
]
const DEVICES = [
  { value: 'phone', label: 'Mobile' },
  { value: 'desktop', label: 'Desktop' },
]
// Phones start on the mobile screens, everything else on desktop.
const startDevice = () => (window.matchMedia?.('(max-width: 767px)').matches ? 'phone' : 'desktop')

const STEPS = [
  {
    title: 'Sign in',
    body: 'Open Bummer and sign in with Google.',
  },
  {
    title: 'Save albums',
    body: ['Search any album and save it', 'Or connect Spotify to bring your library'],
  },
  {
    title: 'Start listening',
    body: ['Connect Spotify Premium to play', 'On iPhone, add it to your home screen'],
  },
]

const FAQ = [
  {
    q: 'Is Bummer a streaming service?',
    a: 'No. Bummer uses your streaming service to play your music.',
  },
  {
    q: 'Do I need a streaming service?',
    a: 'No. Save and sort albums without one. Connect one to bring in your library and to play.',
  },
  {
    q: 'What does Bummer keep about me?',
    a: 'Your Google email, what you add, your plays and, if you connect a service, a copy of your library. No ads, no outside trackers. Export it any time.',
  },
  {
    q: 'Which services and plans work?',
    a: 'For playing, Spotify Premium today, plus a free Spotify developer app (a few minutes to set up). Apple Music soon.',
  },
  {
    q: 'Which devices does it work on?',
    a: 'Any modern browser, made for iPhone and Mac.',
  },
  {
    q: 'Where do I send feedback?',
    a: (
      <>
        <a href={LINKS.bug} target="_blank" rel="noopener noreferrer">Report a bug</a> or{' '}
        <a href={LINKS.idea} target="_blank" rel="noopener noreferrer">suggest an idea</a> on GitHub.
      </>
    ),
  },
]

const VIDEO = /\.(mp4|webm)$/i

// One screenshot (or clip). Falls back to a labelled placeholder that says
// which file to add and at what size, until that file exists.
export function Screen({ screen, className = '', hidden = false }) {
  const [missing, setMissing] = useState(false)
  const src = `/screenshots/landing/${screen.file}`
  const frame = `lp-frame lp-frame--${screen.device} ${className}`
  const ratio = { aspectRatio: `${screen.width} / ${screen.height}` }

  let media
  if (missing) {
    media = (
      <div className="lp-slot" role="img" aria-label={screen.alt}>
        <span className="lp-slot-kicker">Screenshot</span>
        <span className="lp-slot-file">{screen.file}</span>
        <span className="lp-slot-size">{screen.width}×{screen.height}</span>
        <span className="lp-slot-shoot">{screen.shoot}</span>
      </div>
    )
  } else if (VIDEO.test(screen.file)) {
    media = (
      <video
        src={src}
        aria-label={screen.alt}
        muted
        loop
        autoPlay
        playsInline
        preload="metadata"
        onError={() => setMissing(true)}
      />
    )
  } else {
    media = <img src={src} alt={screen.alt} loading="lazy" decoding="async" onError={() => setMissing(true)} />
  }

  return (
    <figure className={frame} data-screen={screen.id} style={ratio} hidden={hidden}>
      {media}
    </figure>
  )
}

function Logo() {
  return <span className="lp-logo">Bummer</span>
}

function OpenButton({ className = '' }) {
  return <a href={APP_URL} className={`lp-button lp-button--primary ${className}`}>Open Bummer</a>
}

function SectionHead({ label, title, id, children }) {
  return (
    <header className="lp-section-head">
      <p className="lp-label">{label}</p>
      <h2 className="lp-h2" id={id}>{title}</h2>
      {children && <p className="lp-lead">{children}</p>}
    </header>
  )
}

// The tour as a slideshow: one screen at a time, picked with tabs, arrows or a
// swipe. The slides sit side by side in a native scroll-snap track, so a swipe
// follows the finger and settles on a slide. It never advances on its own.
function Tour({ screen }) {
  const [index, setIndex] = useState(0)
  const [device, setDevice] = useState(startDevice)
  // The screenshot shown large after a tap, or null.
  const [zoom, setZoom] = useState(null)
  const track = useRef(null)
  // While a tab or arrow scrolls the track, the slides it passes are not picks.
  const target = useRef(null)
  const go = i => {
    const next = (i + TOUR.length) % TOUR.length
    setIndex(next)
    const el = track.current
    const left = next * (el?.clientWidth ?? 0)
    if (!el?.scrollTo || Math.abs(el.scrollLeft - left) < 2) return
    target.current = next
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left, behavior: still ? 'auto' : 'smooth' })
  }
  const onKey = e => {
    if (e.key === 'ArrowRight') go(index + 1)
    else if (e.key === 'ArrowLeft') go(index - 1)
  }
  // A swipe selects whichever slide is mostly in view.
  const onScroll = () => {
    const el = track.current
    if (!el?.clientWidth) return
    const i = Math.min(TOUR.length - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth)))
    if (target.current !== null) {
      if (i === target.current) target.current = null
      return
    }
    if (i !== index) setIndex(i)
  }

  // The Mobile / Desktop switch. Desktop shows it in the bar; phones show the
  // copy beside each slide's counter, under the screenshot.
  const picker = className => (
    <div role="radiogroup" aria-label="Device" className={className}>
      {DEVICES.map(d => (
        <button
          key={d.value}
          type="button"
          role="radio"
          aria-checked={d.value === device}
          onClick={() => setDevice(d.value)}
        >
          {d.label}
        </button>
      ))}
    </div>
  )

  return (
    <div className="lp-show">
      <div className="lp-show-bar">
        <div role="tablist" aria-label="Screens" className="lp-show-tabs" onKeyDown={onKey}>
          {TOUR.map((t, i) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`lp-tab-${t.id}`}
              aria-selected={i === index}
              aria-controls={`lp-slide-${t.id}`}
              tabIndex={i === index ? 0 : -1}
              onClick={() => go(i)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="lp-show-tools">
        {picker('lp-show-device')}
        <div className="lp-show-arrows">
          <button type="button" aria-label="Previous screen" onClick={() => go(index - 1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <button type="button" aria-label="Next screen" onClick={() => go(index + 1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </button>
        </div>
        </div>
      </div>
      <div className="lp-show-stage">
        <div className="lp-show-track" ref={track} onScroll={onScroll}>
          {TOUR.map((t, i) => (
            <div
              key={t.id}
              role="tabpanel"
              id={`lp-slide-${t.id}`}
              aria-labelledby={`lp-tab-${t.id}`}
              inert={i !== index}
              className="lp-slide"
            >
              <button
                type="button"
                className="lp-slide-media"
                aria-label="Enlarge screenshot"
                onClick={() => setZoom(screen(t[device]))}
              >
                {DEVICES.map(d => (
                  <Screen key={d.value} screen={screen(t[d.value])} hidden={d.value !== device} />
                ))}
              </button>
            </div>
          ))}
        </div>
        {/* Only the screenshots slide; the words swap in place. */}
        <div className="lp-show-text" aria-live="polite">
          <h3 className="lp-h3">{TOUR[index].title}</h3>
          <p>{TOUR[index].body}</p>
          <div className="lp-slide-count-row">
            <p className="lp-slide-count">{index + 1} / {TOUR.length}</p>
            {picker('lp-show-device lp-slide-device')}
          </div>
        </div>
      </div>
      {zoom && <Zoom screen={zoom} onClose={() => setZoom(null)} />}
    </div>
  )
}

// A tapped tour screenshot, as large as the window allows.
function Zoom({ screen, onClose }) {
  const close = useRef(null)
  useEffect(() => {
    close.current?.focus()
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const root = document.documentElement
    const overflow = root.style.overflow
    root.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      root.style.overflow = overflow
    }
  }, [onClose])
  return (
    <div className="lp-zoom" role="dialog" aria-modal="true" aria-label={screen.alt} onClick={onClose}>
      <img
        className={`lp-zoom-img lp-zoom-img--${screen.device}`}
        src={`/screenshots/landing/${screen.file}`}
        alt={screen.alt}
      />
      <button type="button" className="lp-zoom-close" aria-label="Close" ref={close} onClick={onClose}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  )
}

// Release notes (#382): one entry per ship, newest first. Written by the
// Release workflow on every ship to production, served by GET /release-notes.
function ReleaseGroups({ release }) {
  return (
    <div className="lp-release-body">
      {[['New', release.new], ['Improved', release.improved], ['Fixed', release.fixed]].filter(([, items]) => items.length).map(([label, items]) => (
        <div key={label}>
          <p className="lp-label">{label}</p>
          <ul className="lp-bullets">{items.map(item => <li key={item}>{item}</li>)}</ul>
        </div>
      ))}
    </div>
  )
}

function ReleaseNotes() {
  const { releases, roadmap, beta, failed } = useReleaseNotes()
  const [tab, setTab] = useState('prod')
  if (releases === null) return <p className="lp-lead">Loading…</p>
  if (failed) {
    return (
      <p className="lp-lead">
        Couldn&apos;t load release notes.{' '}
        <a href={`${REPO_URL}/releases`} target="_blank" rel="noopener noreferrer">See them on GitHub</a>.
      </p>
    )
  }
  const groups = groupByMajor(releases)
  const prod = releases.length === 0 ? <p className="lp-lead">No releases yet.</p> : (
    <ol className="lp-releases">
      {groups.current.map(r => <ReleaseEntry key={r.version} release={r} />)}
      {groups.older.map(g => (
        <li key={g.major}>
          <details className="lp-release-older">
            <summary>
              <span className="lp-release-older-version">v{g.major}.x</span>
              <span className="lp-release-older-count">{releaseCount(g.releases.length)}</span>
            </summary>
            <ol className="lp-releases">
              {g.releases.map(r => <ReleaseEntry key={r.version} release={r} />)}
            </ol>
          </details>
        </li>
      ))}
    </ol>
  )
  const betaBody = beta
    ? <div className="lp-release lp-release--beta"><ReleaseGroups release={beta} /></div>
    : <p className="lp-lead">Nothing on beta that prod doesn&apos;t have.</p>
  const roadmapBody = roadmap.length === 0 ? <p className="lp-lead">Nothing planned yet.</p> : (
    <div className="lp-roadmap">
      {roadmap.map(m => (
        <div key={m.title} className="lp-roadmap-item">
          <div className="lp-roadmap-head">
            {m.label && <span className="lp-roadmap-tag">{m.label}</span>}
            <h2 className="lp-roadmap-title">{m.title}</h2>
          </div>
          {m.items.length > 0 && <ul className="lp-roadmap-list">{m.items.map(item => <li key={item}>{item}</li>)}</ul>}
        </div>
      ))}
    </div>
  )
  return (
    <div className="lp-releases-wrap">
      <div role="tablist" aria-label="Release notes" className="lp-show-tabs lp-notes-tabs">
        {[['prod', 'Prod'], ['beta', 'Beta'], ['roadmap', 'Roadmap']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'beta' ? betaBody : tab === 'roadmap' ? roadmapBody : prod}
    </div>
  )
}

function ReleaseEntry({ release: r }) {
  return (
    <li className="lp-release">
      <div className="lp-release-head">
        <h2 className="lp-h3">{r.version}</h2>
        {r.date && <time dateTime={r.date}>{formatReleaseDate(r.date)}</time>}
      </div>
      <ReleaseGroups release={r} />
    </li>
  )
}

export default function LandingPage({ screens = SCREENS, page = pageFor(window.location.pathname) }) {
  const screen = id => screenById(screens, id)
  const home = page === 'home'
  const mainId = home ? 'tour' : page
  // Section links only work on the home page; elsewhere they go back to it.
  const navHref = n => (n.href.startsWith('#') && !home ? `/${n.href}` : n.href)

  return (
    <div className="lp">
      <a href={`#${mainId}`} className="lp-skip">Skip to content</a>

      <header className="lp-topbar">
        <div className="lp-wrap lp-topbar-inner">
          <a href={home ? '#top' : '/'} aria-label={home ? 'Bummer, back to top' : 'Bummer home'}><Logo /></a>
          <nav aria-label="Sections" className="lp-nav">
            {NAV.map(n => (
              <a key={n.href} href={navHref(n)} aria-current={n.page && n.page === page ? 'page' : undefined}>{n.label}</a>
            ))}
          </nav>
          <OpenButton className="lp-button--small" />
        </div>
      </header>

      {home ? (
        <main id="top">
          <div className="lp-hero">
            <div className="lp-wrap lp-hero-grid">
              <div className="lp-hero-text">
              <p className="lp-label">An album-first app for your music library</p>
              <h1 className="lp-h1">The death of shuffle.</h1>
              <p className="lp-hero-lead">
                Your music as an album collection. Save it, sort it, tag it, play it with intention.
              </p>
              <div className="lp-actions">
                <OpenButton />
                <a href="#tour" className="lp-button lp-button--ghost">See how it works</a>
              </div>
              <p className="lp-fineprint">For iPhone and Mac. Spotify today, Apple Music soon.</p>
              </div>
              <div className="lp-hero-media">
                <Screen screen={screen('hero-desktop')} />
                <Screen screen={screen('hero-phone')} className="lp-hero-phone" />
              </div>
            </div>
          </div>

          <section id="tour" aria-labelledby="lp-tour-title" className="lp-section lp-section--alt">
            <div className="lp-wrap">
              <SectionHead label="Tour" title="Built around the album." id="lp-tour-title" />
              <Tour screen={screen} />
            </div>
          </section>

          <section id="start" className="lp-section">
            <div className="lp-wrap">
              <SectionHead label="Get started" title="Set up in a few minutes.">
                You only need a Google account.
              </SectionHead>
              <ol className="lp-steps">
                {STEPS.map((s, i) => (
                  <li key={s.title}>
                    <span className="lp-step-num">{i + 1}</span>
                    <h3>{s.title}</h3>
                    {Array.isArray(s.body) ? <ul className="lp-bullets">{s.body.map(b => <li key={b}>{b}</li>)}</ul> : <p>{s.body}</p>}
                  </li>
                ))}
              </ol>
              <div className="lp-actions lp-actions--after">
                <OpenButton />
              </div>
            </div>
          </section>

          <section id="faq" className="lp-section lp-section--alt">
            <div className="lp-wrap lp-split">
              <SectionHead label="Questions" title="Good to know." />
              <div className="lp-faq">
                {FAQ.map(f => (
                  <details key={f.q}>
                    <summary>{f.q}</summary>
                    <p>{f.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        </main>
      ) : page === 'health' ? (
        <main id="health" className="lp-section lp-section--first">
          <div className="lp-wrap">
            <header className="lp-section-head">
              <p className="lp-label">How it&apos;s going</p>
              <h1 className="lp-h2">Health</h1>
            </header>
            <HealthStats />
          </div>
        </main>
      ) : (
        <main id="releases" className="lp-section lp-section--first">
          <div className="lp-wrap lp-split">
            <header className="lp-section-head">
              <p className="lp-label">What&apos;s new</p>
              <h1 className="lp-h2">Release notes</h1>
            </header>
            <ReleaseNotes />
          </div>
        </main>
      )}

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-inner">
          <div>
            <Logo />
            <p className="lp-footer-tag">The death of shuffle.</p>
            <p className="lp-footer-note">Not affiliated with Spotify or Apple.</p>
          </div>
          <nav aria-label="Links" className="lp-footer-links">
            <a href={APP_URL}>Open Bummer</a>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer">GitHub</a>
            <a href={LINKS.bug} target="_blank" rel="noopener noreferrer">Report a bug</a>
            <a href={LINKS.idea} target="_blank" rel="noopener noreferrer">Suggest an idea</a>
            <a href={RELEASES_PATH}>Release notes</a>
            <a href={HEALTH_PATH}>Health</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
        </div>
      </footer>
    </div>
  )
}
