import { useState } from 'react'
import { SCREENS, screenById } from './landing/screens.js'

// The public one-pager at thedeathofshuffle.com (#368). Plain sections, no
// scroll-driven effects: nothing listens to scroll and nothing animates in.

const APP_URL = 'https://app.thedeathofshuffle.com'
const REPO_URL = 'https://github.com/toofanian/bummer'
const LINKS = {
  bug: `${REPO_URL}/issues/new?template=bug.yml`,
  idea: `${REPO_URL}/discussions/categories/ideas`,
  backlog: 'https://github.com/users/toofanian/projects/3',
}

const NAV = [
  { href: '#ethos', label: 'Ethos' },
  { href: '#tour', label: 'Tour' },
  { href: '#commitments', label: 'Commitments' },
  { href: '#start', label: 'Get started' },
]

const PRINCIPLES = [
  {
    title: 'The album is the unit',
    body: 'Everything is organized by album, not by song.',
  },
  {
    title: 'Curated, not spoonfed',
    body: 'Bummer helps you find albums. You pick what plays.',
  },
  {
    title: 'Only albums you saved',
    body: 'Every list comes from your own library.',
  },
]

const TOUR = [
  { screen: 'home', label: 'Home', title: 'Four lists of your albums', body: 'Added, Played, Related and Lost.' },
  { screen: 'library', label: 'Library', title: 'Every saved album', body: 'Sort, filter and browse by artist or label.' },
  { screen: 'tags', label: 'Tags', title: 'Tags and folders', body: 'Tag albums your way and filter by any tag.' },
  { screen: 'album', label: 'Album and playback', title: 'Play the whole record', body: 'Plays on your phone, your Mac or a speaker.' },
  { screen: 'digest', label: 'Digest', title: 'What changed in your library', body: 'Albums added and removed, week by week.' },
]

const COMMITMENTS = [
  {
    title: 'No algorithmic feed',
    body: 'Only your albums, in an order you can see.',
  },
  {
    title: 'No ads, no tracking',
    body: 'No ad networks and no analytics scripts.',
  },
  {
    title: 'Your library stays put',
    body: 'Bummer stores only what you add: tags, rotation and plays.',
  },
  {
    title: 'Your password stays yours',
    body: 'Bummer never sees it.',
  },
  {
    title: 'Take your data with you',
    body: 'Export everything as CSV, any time.',
  },
  {
    title: 'Public code',
    body: 'The code and backlog are on GitHub.',
  },
]

const STEPS = [
  {
    title: 'Sign in',
    body: 'Open Bummer and sign in with Google.',
  },
  {
    title: 'Connect your streaming service',
    body: ['Spotify today', 'Apple Music soon'],
  },
  {
    title: 'Start listening',
    body: ['Your albums load', 'On iPhone, add it to your home screen'],
  },
]

const FAQ = [
  {
    q: 'Does Bummer replace my streaming service?',
    a: 'No. Bummer uses it to play your music.',
  },
  {
    q: 'Which services and plans work?',
    a: 'Spotify Premium today. Apple Music soon.',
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
export function Screen({ screen, className = '' }) {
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
    <figure className={frame} data-screen={screen.id} style={ratio}>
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

function SectionHead({ label, title, children }) {
  return (
    <header className="lp-section-head">
      <p className="lp-label">{label}</p>
      <h2 className="lp-h2">{title}</h2>
      {children && <p className="lp-lead">{children}</p>}
    </header>
  )
}

export default function LandingPage({ screens = SCREENS }) {
  const screen = id => screenById(screens, id)

  return (
    <div className="lp">
      <a href="#ethos" className="lp-skip">Skip to content</a>

      <header className="lp-topbar">
        <div className="lp-wrap lp-topbar-inner">
          <a href="#top" aria-label="Bummer, back to top"><Logo /></a>
          <nav aria-label="Sections" className="lp-nav">
            {NAV.map(n => <a key={n.href} href={n.href}>{n.label}</a>)}
          </nav>
          <OpenButton className="lp-button--small" />
        </div>
      </header>

      <main id="top">
        <div className="lp-hero">
          <div className="lp-wrap lp-hero-grid">
            <div className="lp-hero-text">
            <p className="lp-label">An album-first app for your music library</p>
            <h1 className="lp-h1">The death of shuffle.</h1>
            <p className="lp-hero-lead">
              Your streaming library as an album collection. Sort it, tag it, play it with intention.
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

        <section id="ethos" className="lp-section">
          <div className="lp-wrap">
            <SectionHead label="Ethos" title="Albums, with intention." />
            <div className="lp-manifesto">
              <p>
                Streaming apps are built for shuffle, autoplay and recommendations. Albums get skipped and forgotten.
              </p>
              <p>
                Bummer puts your albums first, and you choose what plays.
              </p>
            </div>
            <ol className="lp-principles">
              {PRINCIPLES.map((p, i) => (
                <li key={p.title}>
                  <span className="lp-num">{String(i + 1).padStart(2, '0')}</span>
                  <h3>{p.title}</h3>
                  <p>{p.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="tour" className="lp-section lp-section--alt">
          <div className="lp-wrap">
            <SectionHead label="Tour" title="The main screens.">
              Home, Library, Tags, the album page and Digest.
            </SectionHead>
            <div className="lp-tour">
              {TOUR.map((t, i) => {
                const s = screen(t.screen)
                return (
                  <article key={t.screen} className={`lp-feature ${i % 2 ? 'lp-feature--flip' : ''} lp-feature--${s.device}`}>
                    <div className="lp-feature-text">
                      <p className="lp-label">{t.label}</p>
                      <h3 className="lp-h3">{t.title}</h3>
                      <p>{t.body}</p>
                    </div>
                    <div className="lp-feature-media">
                      <Screen screen={s} />
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        </section>

        <section id="commitments" className="lp-section">
          <div className="lp-wrap">
            <SectionHead label="Commitments" title="What Bummer will and won’t do." />
            <ul className="lp-commitments">
              {COMMITMENTS.map(c => (
                <li key={c.title}>
                  <h3>{c.title}</h3>
                  <p>{c.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="start" className="lp-section lp-section--alt">
          <div className="lp-wrap">
            <SectionHead label="Get started" title="Set up in a few minutes.">
              You need a Google account and a streaming account.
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
            <div className="lp-actions lp-actions--center">
              <OpenButton />
            </div>
          </div>
        </section>

        <section id="faq" className="lp-section">
          <div className="lp-wrap lp-wrap--narrow">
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

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-inner">
          <div>
            <Logo />
            <p className="lp-footer-tag">The death of shuffle.</p>
          </div>
          <nav aria-label="Links" className="lp-footer-links">
            <a href={APP_URL}>Open Bummer</a>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer">GitHub</a>
            <a href={LINKS.bug} target="_blank" rel="noopener noreferrer">Report a bug</a>
            <a href={LINKS.idea} target="_blank" rel="noopener noreferrer">Suggest an idea</a>
            <a href={LINKS.backlog} target="_blank" rel="noopener noreferrer">Backlog</a>
          </nav>
        </div>
      </footer>
    </div>
  )
}
