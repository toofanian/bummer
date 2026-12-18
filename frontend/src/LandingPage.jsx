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
    body: 'Your library, your tags and your history are all organized by album. Songs live inside their records, in the order the artist put them.',
  },
  {
    title: 'Curated, not spoonfed',
    body: 'Bummer helps you find your way back to music you chose. It surfaces, sorts and reminds. It never decides what you hear next.',
  },
  {
    title: 'Your library is the whole world',
    body: 'Every list in Bummer is drawn from albums you saved. Nothing is promoted, sponsored or slipped in from outside.',
  },
]

const TOUR = [
  {
    screen: 'home',
    label: 'Home',
    title: 'Four ways back into your albums',
    body: 'Home opens on four short lists, all from your own library.',
    points: [
      ['Added', 'the albums you saved most recently.'],
      ['Played', 'what you have had on lately.'],
      ['Related', 'other albums you saved by the artists you have been playing.'],
      ['Lost', "albums you haven't played in two months or more."],
    ],
  },
  {
    screen: 'library',
    label: 'Library',
    title: 'Your whole library, as albums',
    body: 'Every album you saved on Spotify, in a list or a grid. Sort by name, date added or plays. Switch to Artists or Labels to browse the same albums another way.',
    points: [
      ['Rotation', 'mark how often an album is in your rotation, and filter by it.'],
      ['Genres', 'filter by the genres Spotify knows for each artist.'],
    ],
  },
  {
    screen: 'tags',
    label: 'Tags',
    title: 'Tags and folders',
    body: 'Tag albums the way you think about them: a mood, a season, a friend who recommended them. Put tags in folders, nest folders, and filter the Library down to any of them.',
    points: [],
  },
  {
    screen: 'album',
    label: 'Album and playback',
    title: 'Play the whole record',
    body: 'Each album has its own page with the tracklist, label and release details. Press play and it starts on your phone, your Mac or any Spotify Connect speaker. Bummer is the remote, Spotify does the playing.',
    points: [
      ['Long-press', 'any album for quick actions: play, tag, set rotation.'],
    ],
  },
  {
    screen: 'digest',
    label: 'Digest',
    title: 'A record of your library',
    body: 'The Digest keeps a running log of what changed: albums added and removed, week by week. History shows what you played, and Stats shows your most played albums and artists.',
    points: [],
  },
]

const COMMITMENTS = [
  {
    title: 'No algorithmic feed',
    body: 'Home, Library and Digest show only your own albums, chosen by rules written on this page.',
  },
  {
    title: 'No ads, no tracking',
    body: 'No ad networks and no analytics scripts. Nothing on Bummer follows you around the web.',
  },
  {
    title: 'Spotify stays the source of truth',
    body: 'Your library comes from Spotify. Bummer stores only what you add on top: tags, folders, rotation and play history.',
  },
  {
    title: 'Your password stays with Spotify',
    body: "Bummer never sees your Spotify password or your app's Client secret, only its Client ID, which is public.",
  },
  {
    title: 'Take your data with you',
    body: 'Export your albums, tags and rotation from Settings at any time, as plain CSV files.',
  },
  {
    title: 'Built in the open',
    body: 'The code is public on GitHub, and so is the backlog. Bug reports and ideas go straight to it.',
  },
]

const STEPS = [
  {
    title: 'Sign in',
    body: 'Open Bummer and sign in with Google.',
  },
  {
    title: 'Connect Spotify',
    body: 'Spotify lets each developer app serve its owner and up to five other people, so every listener makes their own small app on Spotify’s developer site. Bummer walks you through every click. It takes about three minutes and is easiest on a computer.',
  },
  {
    title: 'Start listening',
    body: 'Your saved albums appear. On iPhone, open Bummer in Safari and choose Add to Home Screen to run it full screen like an app.',
  },
]

const FAQ = [
  {
    q: 'Does Bummer replace Spotify?',
    a: 'No. It is a different way into the same library. Spotify, on your phone, Mac or a speaker, does the playing, and Bummer controls it through Spotify Connect.',
  },
  {
    q: 'Why do I need Spotify Premium?',
    a: 'Spotify only allows developer apps and remote playback control for Premium accounts.',
  },
  {
    q: 'Which devices does it work on?',
    a: 'Any modern browser. It is designed for iPhone and Mac, and on iPhone it can be added to the home screen.',
  },
  {
    q: 'Where do I send feedback?',
    a: (
      <>
        <a href={LINKS.bug} target="_blank" rel="noopener noreferrer">Report a bug</a> or{' '}
        <a href={LINKS.idea} target="_blank" rel="noopener noreferrer">suggest an idea</a> on GitHub. Ideas with the most
        votes move up the <a href={LINKS.backlog} target="_blank" rel="noopener noreferrer">backlog</a>.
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
          <div className="lp-wrap">
            <p className="lp-label">An album-first home for your Spotify library</p>
            <h1 className="lp-h1">The death of shuffle.</h1>
            <p className="lp-hero-lead">
              Bummer turns your Spotify library into an album collection you can sort, tag and play with intention.
              No feed and no suggestions from outside what you saved.
            </p>
            <div className="lp-actions">
              <OpenButton />
              <a href="#tour" className="lp-button lp-button--ghost">See how it works</a>
            </div>
            <p className="lp-fineprint">Runs in the browser on iPhone and Mac. Needs Spotify Premium.</p>
          </div>
          <div className="lp-wrap lp-hero-media">
            <Screen screen={screen('hero-desktop')} />
            <Screen screen={screen('hero-phone')} className="lp-hero-phone" />
          </div>
        </div>

        <section id="ethos" className="lp-section">
          <div className="lp-wrap">
            <SectionHead label="Ethos" title="Albums, with intention." />
            <div className="lp-manifesto">
              <p>
                Streaming made every song available and every album optional. Shuffle, autoplay and endless
                recommendations decide what comes next, and the record you meant to hear gets lost in the queue.
              </p>
              <p>
                Bummer is built the other way around. The album is the unit, your library is the source, and you choose
                what plays. It is a more intentional way to listen: fewer suggestions, more of the music you already love.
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
            <SectionHead label="Tour" title="A closer look.">
              Five places you will spend your time in Bummer.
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
                      {t.points.length > 0 && (
                        <dl className="lp-points">
                          {t.points.map(([term, def]) => (
                            <div key={term}>
                              <dt>{term}</dt>
                              <dd>{def}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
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
            <SectionHead label="Get started" title="Set up in about five minutes.">
              You need a Spotify Premium account. That is all.
            </SectionHead>
            <ol className="lp-steps">
              {STEPS.map((s, i) => (
                <li key={s.title}>
                  <span className="lp-step-num">{i + 1}</span>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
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
