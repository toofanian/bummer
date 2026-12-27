import { useState, useEffect, useRef, useCallback, createContext, useContext } from 'react'
import { createPortal } from 'react-dom'
import { useSpotifyAuth } from '../hooks/useSpotifyAuth'
import { demoActive, DEMO_CLIENT_ID } from '../demo/install'
import {
  STEPS,
  DASHBOARD_URL,
  CREATE_APP_URL,
  APP_NAME,
  parseClientId,
  redirectUriFor,
  loadLocalProgress,
  saveLocalProgress,
  clearLocalProgress,
  pickNewerProgress,
  callbackError,
} from '../onboarding/spotifySetup'

const API = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'
const PROD_ORIGIN = import.meta.env.VITE_PROD_ORIGIN ?? 'https://thedeathofshuffle.com'
const REDIRECT_URI = redirectUriFor({
  preview: import.meta.env.VITE_VERCEL_ENV === 'preview',
  demo: __DEMO_MODE__ && demoActive(),
  redirectUri: import.meta.env.VITE_SPOTIFY_REDIRECT_URI ?? 'http://localhost:5173/auth/spotify/callback',
  prodOrigin: PROD_ORIGIN,
})

const SPOTIFY_LOGOUT_URL = 'https://www.spotify.com/logout/'
// Steps after the intro get a number ("Step 3 of 7").
const NUMBERED = STEPS.slice(1)

// ---------------------------------------------------------------------------
// Small building blocks (greys and the amber accent: the app's style)
// ---------------------------------------------------------------------------

// Buttons in plain sentence case (#314), like the rest of the app.
const PRIMARY =
  'w-full min-h-12 px-4 rounded-lg border-none bg-accent text-on-accent hover:bg-accent hover:opacity-90 ' +
  'text-[15px] font-semibold disabled:opacity-40 disabled:cursor-default text-center ' +
  'inline-flex items-center justify-center no-underline'
const SECONDARY =
  'min-h-12 px-4 rounded-lg border-none bg-surface-2 text-text hover:bg-selected ' +
  'text-[15px] font-semibold inline-flex items-center justify-center no-underline'
const QUIET =
  'bg-transparent border-none p-0 text-text-dim underline underline-offset-2 hover:bg-transparent hover:text-text text-sm'

function Eyebrow({ children }) {
  return <div className="text-[13px] font-semibold text-text-dim">{children}</div>
}

// The wizard fills the screen: header on top, step buttons at the bottom,
// and only the middle scrolls (#395). Steps put their buttons in <Nav>,
// which renders into the footer.
const FooterSlot = createContext(null)

// iOS Safari keeps 100dvh when the keyboard opens and pans the page instead,
// hiding the footer. Size the wizard to the visible area instead.
function useVisibleHeight() {
  const [height, setHeight] = useState(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => {
      setHeight(Math.round(vv.height))
      if (window.scrollY) window.scrollTo(0, 0)
      // Keep the field being typed in visible above the keyboard.
      requestAnimationFrame(() => document.activeElement?.scrollIntoView?.({ block: 'nearest' }))
    }
    vv.addEventListener('resize', update)
    return () => vv.removeEventListener('resize', update)
  }, [])
  return height
}

function Shell({ step, children, banner }) {
  const index = NUMBERED.indexOf(step)
  const [footer, setFooter] = useState(null)
  const middle = useRef(null)
  const height = useVisibleHeight()
  useEffect(() => { if (middle.current) middle.current.scrollTop = 0 }, [step])
  return (
    <div className="flex flex-col overflow-hidden" style={{ height: height ? `${height}px` : '100dvh' }}>
      <header
        data-testid="wizard-header"
        className="shrink-0 border-b border-border pt-[max(0.75rem,env(safe-area-inset-top))]"
      >
        <div className="w-full max-w-md mx-auto px-5 pb-3 flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3 text-[13px] font-semibold">
            <span className="text-text-dim">{step === null ? 'Bummer' : 'Spotify setup'}</span>
            {index >= 0 && <span className="text-text">Step {index + 1} of {NUMBERED.length}</span>}
          </div>
          {index >= 0 && (
            <div className="flex gap-1" aria-hidden="true">
              {NUMBERED.map((s, i) => (
                <div key={s} className={`h-[3px] flex-1 rounded-full ${i <= index ? 'bg-accent' : 'bg-border'}`} />
              ))}
            </div>
          )}
        </div>
      </header>
      <div ref={middle} data-testid="wizard-scroll" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain">
        <div className="w-full max-w-md mx-auto px-5 py-5 sm:py-10 flex flex-col gap-4">
          {banner}
          <FooterSlot.Provider value={footer}>{children}</FooterSlot.Provider>
        </div>
      </div>
      <div ref={setFooter} data-testid="wizard-footer" className="shrink-0 border-t border-border empty:hidden" />
    </div>
  )
}

function Title({ children }) {
  return <h1 className="font-display font-normal text-[26px] sm:text-[30px] uppercase tracking-[0.02em] leading-[1.05]">{children}</h1>
}

function Text({ children, className = '' }) {
  return <p className={`text-sm text-text-dim leading-relaxed ${className}`}>{children}</p>
}

function Strong({ children }) {
  return <span className="text-text font-semibold">{children}</span>
}

function Section({ label, children }) {
  return (
    <section className="flex flex-col gap-1.5">
      <Eyebrow>{label}</Eyebrow>
      {children}
    </section>
  )
}

function ExternalLink({ href, children, className = SECONDARY + ' w-full' }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <span aria-hidden="true" className="ml-2">{"\u2197\ufe0e"}</span>
    </a>
  )
}

function Callout({ children, tone = 'plain', role }) {
  const border = tone === 'error' ? 'border-l-[#c0392b]' : tone === 'ok' ? 'border-l-spotify-green' : 'border-l-text-dim'
  return (
    <div role={role} className={`border border-border border-l-4 ${border} rounded-[3px] bg-surface px-4 py-3 text-sm text-text flex flex-col gap-2`}>
      {children}
    </div>
  )
}

function Stuck({ children }) {
  return (
    <details className="group border-t border-border pt-4">
      <summary className="cursor-pointer list-none text-sm font-semibold text-text-dim hover:text-text">
        <span className="group-open:hidden">+ </span><span className="hidden group-open:inline">− </span>Stuck?
      </summary>
      <ul className="mt-3 flex flex-col gap-2 text-sm text-text-dim list-disc pl-5">{children}</ul>
    </details>
  )
}

// For people who never typed a Spotify email or password (#395): they signed
// up with Google/Apple/Facebook or a phone number, or only use the phone app.
function FindLogin() {
  return (
    <details className="group border border-border rounded-[3px] bg-surface px-4 py-3">
      <summary className="cursor-pointer list-none text-sm font-semibold text-text">
        <span className="group-open:hidden">+ </span><span className="hidden group-open:inline">− </span>Don't know your Spotify login?
      </summary>
      <ul className="mt-3 flex flex-col gap-2.5 text-sm text-text-dim list-disc pl-5">
        <li>
          <Strong>Look it up in the Spotify app.</Strong> On your phone, tap your profile picture, then{' '}
          <Strong>Settings and privacy</Strong> › <Strong>Account</Strong>: your email is there. On a computer,
          click your profile picture, then <Strong>Account</Strong>.
        </li>
        <li>
          <Strong>No password needed.</Strong> Enter that email on Spotify's login page and it sends you a code.
        </li>
        <li>
          <Strong>Signed up with Google, Apple, Facebook or a phone number?</Strong> Pick that same option on the
          login page.
        </li>
        <li>
          <Strong>Still not sure?</Strong> Search your inbox for an email from Spotify. The address it went to is
          your login.
        </li>
      </ul>
    </details>
  )
}

function CopyField({ label, value, copyLabel }) {
  const [status, setStatus] = useState('idle') // idle | copied | failed
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setStatus('copied')
    } catch {
      setStatus('failed')
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setStatus('idle'), 2500)
  }

  return (
    <div className="flex flex-col gap-1.5">
      {label && <Eyebrow>{label}</Eyebrow>}
      <div className="flex items-stretch gap-2">
        <code className="flex-1 min-w-0 select-text bg-surface-2 border border-border rounded-[3px] px-3 py-2.5 font-mono text-[13px] text-text break-all">
          {value}
        </code>
        <button
          type="button"
          onClick={copy}
          aria-label={copyLabel}
          className="shrink-0 min-w-[84px] rounded-lg border-none bg-surface-2 text-sm font-semibold"
        >
          {status === 'copied' ? '✓ Copied' : 'Copy'}
        </button>
      </div>
      {status === 'failed' && (
        <p className="text-xs text-text-dim">Couldn't copy: select it and copy by hand.</p>
      )}
    </div>
  )
}

// Step buttons, shown in the wizard's fixed footer. Back sits beside the main
// button; `secondary` goes underneath.
function Nav({ onBack, secondary, children }) {
  const slot = useContext(FooterSlot)
  if (!slot) return null
  return createPortal(
    <div className="w-full max-w-md mx-auto px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col gap-2">
      <div className="flex gap-2">
        {onBack && (
          <button type="button" onClick={onBack} className={SECONDARY + ' shrink-0'}>Back</button>
        )}
        <div className="flex-1 min-w-0 flex flex-col gap-2">{children}</div>
      </div>
      {secondary}
    </div>,
    slot,
  )
}

// ---------------------------------------------------------------------------
// Service choice (Spotify / Apple Music)
// ---------------------------------------------------------------------------

function ServiceButton({ onClick, color, icon, name, note }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-4 bg-surface-2 border border-border rounded-[3px] px-5 py-4 text-left hover:bg-hover transition-colors duration-150"
    >
      <div className="w-10 h-10 rounded-[3px] flex items-center justify-center flex-shrink-0" style={{ background: color }}>
        {icon}
      </div>
      <div>
        <div className="text-text font-semibold">{name}</div>
        <div className="text-text-dim text-sm">{note}</div>
      </div>
    </button>
  )
}

function ServiceSelector({ onSelect }) {
  return (
    <Shell step={null}>
      <Title>Choose your music service</Title>
      <Text>Bummer works with your existing music library. Pick the service you use.</Text>
      <div className="flex flex-col gap-3">
        <ServiceButton
          onClick={() => onSelect('spotify')}
          color="#1DB954"
          name="Spotify"
          note="Premium required"
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="white" aria-hidden="true">
              <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>
            </svg>
          }
        />
        <ServiceButton
          onClick={() => onSelect('apple_music')}
          color="#FA243C"
          name="Apple Music"
          note="Coming later"
          icon={
            <svg width="18" height="18" viewBox="0 0 24 24" fill="white" aria-hidden="true">
              <path d="M16.95 16.562c0 .383-.072.72-.217 1.012a2.002 2.002 0 01-.592.723 2.372 2.372 0 01-.882.41 4.592 4.592 0 01-1.098.196c-.383.024-.724-.036-1.023-.18a1.584 1.584 0 01-.687-.61c-.168-.277-.24-.61-.216-1 .024-.383.126-.7.307-.952.18-.253.42-.46.72-.622.297-.16.63-.28.997-.359.365-.08.725-.147 1.08-.2.252-.04.462-.1.63-.18.168-.084.253-.21.253-.383V11.14a.452.452 0 00-.084-.27.327.327 0 00-.216-.133.944.944 0 00-.312-.012l-4.344.67a.551.551 0 00-.325.15.413.413 0 00-.107.297v6.162c0 .383-.072.72-.217 1.012a2.002 2.002 0 01-.592.723 2.372 2.372 0 01-.882.41 4.592 4.592 0 01-1.098.196c-.383.024-.724-.036-1.023-.18a1.584 1.584 0 01-.687-.61c-.168-.277-.24-.61-.216-1 .024-.383.126-.7.307-.952.18-.253.42-.46.72-.622.297-.16.63-.28.997-.359.365-.08.725-.147 1.08-.2.252-.04.462-.1.63-.18.168-.084.253-.21.253-.383V8.25c0-.253.06-.462.18-.625a.983.983 0 01.468-.36 2.47 2.47 0 01.672-.164l4.812-.738c.18-.024.348-.024.504 0a.663.663 0 01.384.18c.096.096.144.24.144.432v9.588z"/>
            </svg>
          }
        />
      </div>
    </Shell>
  )
}

function AppleMusicSetup({ onBack }) {
  return (
    <Shell step={null}>
      <Title>Apple Music</Title>
      <Text>Apple Music support is coming soon.</Text>
      <Text>If you also have a Spotify account, you can connect that instead.</Text>
      <Nav onBack={onBack} />
    </Shell>
  )
}

// ---------------------------------------------------------------------------
// Spotify steps
// ---------------------------------------------------------------------------

function isPhone() {
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent ?? '')
}

function PhoneHandoff() {
  const [sent, setSent] = useState('')
  const url = window.location.origin
  async function send() {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Bummer', text: 'Finish setting up Bummer on my computer', url })
        setSent('')
        return
      }
      await navigator.clipboard.writeText(url)
      setSent('Link copied. Open it on your computer.')
    } catch {
      setSent(`Open ${url} on your computer.`)
    }
  }
  return (
    <Callout>
      <div>
        <span className="font-semibold">Easier on a computer.</span>{' '}
        <span className="text-text-dim">Sign in to Bummer there and you'll pick up on the same step.</span>
      </div>
      <div>
        <button type="button" onClick={send} className={QUIET}>Send this link to my computer</button>
      </div>
      {sent && <div className="text-xs text-text-dim">{sent}</div>}
    </Callout>
  )
}

function WhyStep({ onNext }) {
  return (
    <div data-testid="step-why" className="flex flex-col gap-4 sm:gap-6">
      <Title>Connect Spotify</Title>
      <Text>
        Bummer reads your library through a small app that <Strong>you</Strong> create on Spotify's developer site.
        It's free, takes about three minutes and needs Spotify <Strong>Premium</Strong>.
      </Text>
      <Section label="Why your own app?">
        <Text>
          Spotify lets each developer app serve only its owner and five other people, so every listener brings their
          own. That's Spotify's rule, not ours.
        </Text>
      </Section>
      <Section label="What Bummer gets">
        <Text>Only your app's Client ID. Never your Spotify password or the Client secret.</Text>
      </Section>
      {isPhone() && <PhoneHandoff />}
      <Nav>
        <button type="button" onClick={onNext} className={PRIMARY}>Let's go</button>
      </Nav>
    </div>
  )
}

function LoginStep({ onNext, onBack }) {
  return (
    <div data-testid="step-login" className="flex flex-col gap-4 sm:gap-6">
      <Title>Sign in to Spotify for Developers</Title>
      <ExternalLink href={DASHBOARD_URL}>Open Spotify developer dashboard</ExternalLink>
      <Text>
        Log in with the <Strong>same Spotify account you listen on</Strong>. Your app only works for the account that
        owns it.
      </Text>
      <FindLogin />
      <Text>
        First time there? Spotify asks you to accept the developer terms and may ask you to verify your email. Do
        that, then come back to this tab.
      </Text>
      <Stuck>
        <li>No "Create app" button? Check your inbox for Spotify's verification email and click the link.</li>
        <li>Spotify says you need Premium? Developer apps need a Premium account; Bummer can't work without one.</li>
        <li>Signed in with the wrong account? Log out at the top right of the dashboard and log in again.</li>
      </Stuck>
      <Nav onBack={onBack}>
        <button type="button" onClick={onNext} className={PRIMARY}>I'm signed in</button>
      </Nav>
    </div>
  )
}

function DetailsStep({ onNext, onBack }) {
  return (
    <div data-testid="step-details" className="flex flex-col gap-4 sm:gap-6">
      <Title>Create an app</Title>
      <ExternalLink href={CREATE_APP_URL}>Open the create app form</ExternalLink>
      <Text>
        Or click <Strong>Create app</Strong> on the dashboard. Spotify requires a name and a description, but any
        text works: copy this and paste it into both.
      </Text>
      <CopyField value={APP_NAME} copyLabel="Copy app name" />
      <Text>Leave <Strong>Website</Strong> empty. Don't save yet: the redirect URI comes next.</Text>
      <Stuck>
        <li>The link shows the dashboard instead of a form? Click <Strong>Create app</Strong> at the top right.</li>
        <li>Any name and description work. You'll see the name when you approve Bummer.</li>
      </Stuck>
      <Nav onBack={onBack}>
        <button type="button" onClick={onNext} className={PRIMARY}>Next: redirect URI</button>
      </Nav>
    </div>
  )
}

function RedirectStep({ onNext, onBack }) {
  return (
    <div data-testid="step-redirect" className="flex flex-col gap-4 sm:gap-6">
      <Title>Add the redirect URI</Title>
      <Text>In the same form, find <Strong>Redirect URIs</Strong>. Paste this, then click <Strong>Add</Strong>.</Text>
      <CopyField value={REDIRECT_URI} copyLabel="Copy redirect URI" />
      <Callout>
        <div>It has to match exactly, with no space or slash at the end. This is where most setups go wrong, so use the
        copy button rather than typing it.</div>
      </Callout>
      <Stuck>
        <li>Pasted it but nothing appeared in the list? Click <Strong>Add</Strong> next to the box.</li>
        <li>Already saved the app without it? Open your app, go to <Strong>Settings</Strong>, click <Strong>Edit</Strong>, add it under Redirect URIs, then <Strong>Save</Strong>.</li>
        <li>"Not secure" warning? It shouldn't appear for this address; check you didn't change https to http.</li>
      </Stuck>
      <Nav onBack={onBack}>
        <button type="button" onClick={onNext} className={PRIMARY}>It's added</button>
      </Nav>
    </div>
  )
}

function SaveStep({ onNext, onBack }) {
  return (
    <div data-testid="step-save" className="flex flex-col gap-4 sm:gap-6">
      <Title>Save the app</Title>
      <ol className="text-sm text-text-dim list-decimal pl-5 flex flex-col gap-2">
        <li>If the form asks which APIs you'll use, tick <Strong>Web API</Strong>.</li>
        <li>Tick the box to accept the <Strong>Developer Terms</Strong>.</li>
        <li>Click <Strong>Save</Strong>. Spotify opens your new app's page.</li>
      </ol>
      <Stuck>
        <li>Save does nothing? Every field needs a value, the redirect URI must be in the list (not just in the box), and the terms box must be ticked.</li>
        <li>"Invalid redirect URI"? Go back one step and copy it again.</li>
        <li>Hit an app limit? You can reuse an app you already made: open it and add the redirect URI from the previous step.</li>
      </Stuck>
      <Nav onBack={onBack}>
        <button type="button" onClick={onNext} className={PRIMARY}>It's saved</button>
      </Nav>
    </div>
  )
}

function ClientIdStep({ session, initialClientId, onDone, onBack }) {
  const [raw, setRaw] = useState(
    () => initialClientId ?? (__DEMO_MODE__ && demoActive() ? DEMO_CLIENT_ID : ''),
  )
  const [touched, setTouched] = useState(false)
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState(null) // null | invalid_client | redirect_mismatch | unverified
  const parsed = parseClientId(raw)
  const showError = touched && parsed.error

  async function check() {
    setTouched(true)
    if (parsed.error) return
    setChecking(true)
    setResult(null)
    let status = 'unverified'
    try {
      const res = await fetch(`${API}/onboarding/check-client-id`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ client_id: parsed.value, redirect_uri: REDIRECT_URI }),
      })
      if (res.ok) status = (await res.json()).status ?? 'unverified'
    } catch { /* network: unverified */ }
    setChecking(false)
    if (status === 'ok') onDone(parsed.value)
    else setResult(status)
  }

  return (
    <div data-testid="step-client_id" className="flex flex-col gap-4 sm:gap-6">
      <Title>Paste your Client ID</Title>
      <Text>
        On your app's page, under <Strong>Basic Information</Strong>, copy the <Strong>Client ID</Strong>. You can
        also paste the address of that page.
      </Text>
      <Callout>
        <div>
          Copy the Client ID, <span className="font-semibold">not the Client secret</span>. Bummer never needs the
          secret.
        </div>
      </Callout>
      <form
        id="client-id-form"
        className="flex flex-col gap-2"
        onSubmit={e => { e.preventDefault(); check() }}
        noValidate
      >
        <label htmlFor="spotify-client-id"><Eyebrow>Client ID</Eyebrow></label>
        <input
          id="spotify-client-id"
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="32 characters, like 3f9a…"
          value={raw}
          aria-invalid={showError ? 'true' : undefined}
          aria-describedby="client-id-help"
          onChange={e => { setRaw(e.target.value); setResult(null) }}
          onBlur={() => raw && setTouched(true)}
          onPaste={() => setTouched(true)}
          className="w-full min-h-11 font-mono text-[15px] tracking-wide rounded-[3px] px-3"
        />
        <div id="client-id-help" className="min-h-5 text-xs">
          {showError ? (
            <p role="alert" className="text-[#e57368]">{parsed.error}</p>
          ) : parsed.value && raw.trim() !== parsed.value ? (
            <p className="text-text-dim">Using <span className="font-mono">{parsed.value}</span></p>
          ) : parsed.value ? (
            <p className="text-text-dim">✓ Looks like a Client ID</p>
          ) : null}
        </div>

        {result === 'invalid_client' && (
          <Callout tone="error" role="alert">
            <div className="font-semibold">Spotify doesn't recognize this Client ID.</div>
            <div className="text-text-dim">
              Copy it again from your app's page with the copy button next to it. Make sure it's the Client ID, not
              the Client secret.
            </div>
          </Callout>
        )}
        {result === 'redirect_mismatch' && (
          <Callout tone="error" role="alert">
            <div className="font-semibold">Spotify found your app, but the redirect URI isn't on it yet.</div>
            <div className="text-text-dim">
              On your app's page, open <Strong>Settings</Strong>, click <Strong>Edit</Strong>, paste this under Redirect
              URIs, click <Strong>Add</Strong>, then <Strong>Save</Strong>.
            </div>
            <CopyField value={REDIRECT_URI} copyLabel="Copy redirect URI" />
          </Callout>
        )}
        {result === 'unverified' && (
          <Callout role="alert">
            <div className="font-semibold">Couldn't reach Spotify to check this.</div>
            <div className="text-text-dim">The Client ID looks right, so you can carry on.</div>
            <button type="button" onClick={() => onDone(parsed.value)} className={SECONDARY + ' w-full'}>
              Continue anyway
            </button>
          </Callout>
        )}

      </form>
      <Nav onBack={onBack}>
        <button type="submit" form="client-id-form" disabled={checking} className={PRIMARY}>
          {checking ? 'Checking…' : result === 'redirect_mismatch' ? 'Check again' : 'Check with Spotify'}
        </button>
      </Nav>
      <Stuck>
        <li>Can't find it? Open the <a className="underline" href={DASHBOARD_URL} target="_blank" rel="noopener noreferrer">dashboard</a>, click your app, then <Strong>Settings</Strong>.</li>
        <li>On a phone, long-press the Client ID to copy it, or use the copy icon next to it.</li>
      </Stuck>
    </div>
  )
}

const PERMISSIONS = [
  'See your saved albums and tracks',
  "See what's playing and on which device",
  'Control playback: play, pause, skip, pick a device',
  "See what you've listened to recently",
]

function ConnectStep({ session, clientId, error, onBack, onChangeClientId }) {
  const { initiateLogin } = useSpotifyAuth()
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState('')

  async function connect() {
    setStarting(true)
    setStartError('')
    localStorage.setItem('music_service_type', 'spotify')
    try {
      await initiateLogin(session?.access_token, { clientId })
    } catch (err) {
      setStartError(err.message)
      setStarting(false)
    }
  }

  const message = startError || error
  return (
    <div data-testid="step-connect" className="flex flex-col gap-4 sm:gap-6">
      <Title>Approve Bummer</Title>
      <Text>
        Last stop on Spotify. You'll see your app's name asking for permission. Approve it to let Bummer:
      </Text>
      <ul className="flex flex-col gap-2">
        {PERMISSIONS.map(p => (
          <li key={p} className="flex gap-3 text-sm text-text">
            <span aria-hidden="true" className="text-text-dim">—</span>{p}
          </li>
        ))}
      </ul>
      <Text>Bummer can't see your password, change your account, or post anything.</Text>
      {message && (
        <Callout tone="error" role="alert"><div>{message}</div></Callout>
      )}
      <Nav onBack={onBack}>
        <button type="button" onClick={connect} disabled={starting} className={PRIMARY}>
          {starting ? 'Opening Spotify…' : message ? 'Try again: connect Spotify' : 'Connect Spotify'}
        </button>
      </Nav>
      <div>
        <button type="button" onClick={onChangeClientId} className={QUIET}>
          Use a different Client ID
        </button>
      </div>
    </div>
  )
}

function TestStep({ session, ready, clientId, onFinish }) {
  const { initiateLogin } = useSpotifyAuth()
  const [state, setState] = useState({ phase: 'running' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restarts the connection test on retry
    setState({ phase: 'running' })
    ;(async () => {
      let next = { phase: 'error' }
      try {
        const res = await fetch(`${API}/onboarding/test-connection`, {
          headers: { Authorization: `Bearer ${session?.access_token}` },
        })
        if (res.ok) {
          const data = await res.json()
          next = data.ok ? { phase: 'ok', ...data } : { phase: data.code === 'account_not_allowed' ? 'not_allowed' : 'error' }
        }
      } catch { /* network: error */ }
      if (!cancelled) setState(next)
    })()
    return () => { cancelled = true }
  }, [ready, attempt, session])

  async function reconnect() {
    await initiateLogin(session?.access_token, { clientId: clientId ?? localStorage.getItem('spotify_client_id') })
  }

  return (
    <div data-testid="step-test" className="flex flex-col gap-4 sm:gap-6">
      <Title>Test the connection</Title>
      {!ready && <Text>Finishing sign-in…</Text>}
      {ready && state.phase === 'running' && <Text>Checking with Spotify…</Text>}

      {state.phase === 'ok' && (
        <>
          <Callout tone="ok">
            <div className="font-semibold">✓ Connected as {state.display_name}</div>
            <div className="text-text-dim">
              {state.saved_albums > 0
                ? `${Number(state.saved_albums).toLocaleString('en-US')} saved albums found. Your library is ready.`
                : "Your Spotify library has no saved albums yet. Save some in Spotify and they'll show up here."}
            </div>
          </Callout>
          <Nav>
            <button type="button" onClick={onFinish} className={PRIMARY}>Open my library</button>
          </Nav>
        </>
      )}

      {state.phase === 'not_allowed' && (
        <>
          <Callout tone="error" role="alert">
            <div className="font-semibold">Spotify connected, but won't share your library.</div>
            <div className="text-text-dim">
              This almost always means you approved with a different Spotify account than the one that owns the app,
              or that account doesn't have Premium.
            </div>
          </Callout>
          <ol className="text-sm text-text-dim list-decimal pl-5 flex flex-col gap-2">
            <li>
              <a href={SPOTIFY_LOGOUT_URL} target="_blank" rel="noopener noreferrer" className="underline text-text">
                Sign out of Spotify
              </a>{' '}
              in this browser.
            </li>
            <li>Reconnect, and sign in with the account you used on the developer dashboard.</li>
          </ol>
          <FindLogin />
          <Text>
            Want to keep this account? Add it under <Strong>User Management</Strong> on your app's{' '}
            <a className="underline" href={DASHBOARD_URL} target="_blank" rel="noopener noreferrer">dashboard page</a>,
            then test again.
          </Text>
          <Nav
            secondary={
              <button type="button" onClick={() => setAttempt(a => a + 1)} className={SECONDARY + ' w-full'}>Test again</button>
            }
          >
            <button type="button" onClick={reconnect} className={PRIMARY}>Reconnect</button>
          </Nav>
        </>
      )}

      {state.phase === 'error' && (
        <>
          <Callout tone="error" role="alert">
            <div className="font-semibold">Couldn't reach Spotify to test the connection.</div>
            <div className="text-text-dim">Your account is connected. Spotify may just be slow right now.</div>
          </Callout>
          <Nav
            secondary={
              <button type="button" onClick={onFinish} className={SECONDARY + ' w-full'}>Skip and open my library</button>
            }
          >
            <button type="button" onClick={() => setAttempt(a => a + 1)} className={PRIMARY}>Try again</button>
          </Nav>
        </>
      )}
    </div>
  )
}

function ReconnectScreen({ session, clientId, onSwitch }) {
  const { initiateLogin } = useSpotifyAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function reconnect() {
    setBusy(true)
    setError('')
    try {
      await initiateLogin(session?.access_token, { clientId })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return (
    <Shell step={null}>
      <div data-testid="reconnect" className="flex flex-col gap-4 sm:gap-6">
        <Title>Reconnect Spotify</Title>
        <Text>
          Your Spotify connection expired. Spotify asks you to approve Bummer again from time to time; it takes one
          tap. Your library, tags and collections are all still here.
        </Text>
        {error && <Callout tone="error" role="alert"><div>{error}</div></Callout>}
        <Nav>
          <button type="button" onClick={reconnect} disabled={busy} className={PRIMARY}>
            {busy ? 'Opening Spotify…' : 'Reconnect Spotify'}
          </button>
        </Nav>
        <div>
          <button type="button" onClick={onSwitch} className={QUIET}>Set up a different Spotify app</button>
        </div>
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------------
// Spotify wizard
// ---------------------------------------------------------------------------

function readCallback() {
  const params = new URLSearchParams(window.location.search)
  const onCallbackPath = window.location.pathname === '/auth/spotify/callback'
  if (params.get('proxy_success') === 'true') return { type: 'proxy' }
  if (params.get('spotify_error')) return { type: 'error', error: params.get('spotify_error') }
  if (onCallbackPath && params.get('error')) return { type: 'error', error: params.get('error') }
  if (onCallbackPath && params.get('code')) return { type: 'code', code: params.get('code'), state: params.get('state') }
  return null
}

function authHeaders(session) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` }
}

function SpotifySetup({ session, onComplete, reauth, initialCallback, initialProgress }) {
  const { handleCallback, finishProxyLogin } = useSpotifyAuth()
  const callback = initialCallback
  const [step, setStep] = useState(() => {
    if (callback?.type === 'error') return 'connect'
    if (callback) return 'test'
    return initialProgress?.step ?? 'why'
  })
  const [clientId, setClientId] = useState(
    () => initialProgress?.clientId ?? localStorage.getItem('spotify_pending_client_id') ?? null,
  )
  const [resumed, setResumed] = useState(() => !callback && !!initialProgress && initialProgress.step !== 'why')
  const [connectError, setConnectError] = useState(() =>
    callback?.type === 'error' ? callbackError(callback.error) : '',
  )
  const [connectionReady, setConnectionReady] = useState(false)
  const [knownClientId, setKnownClientId] = useState(() => (reauth ? localStorage.getItem('spotify_client_id') : null))
  const [showReconnect, setShowReconnect] = useState(reauth && !callback)
  const navigated = useRef(false)
  const callbackHandled = useRef(false)

  const saveProgress = useCallback((nextStep, nextClientId) => {
    if (nextStep === 'test') return
    saveLocalProgress({ step: nextStep, clientId: nextClientId })
    fetch(`${API}/onboarding/progress`, {
      method: 'PUT',
      headers: authHeaders(session),
      body: JSON.stringify({ step: nextStep, client_id: nextClientId }),
    }).catch(() => { /* local copy still works */ })
  }, [session])

  const clearProgress = useCallback(() => {
    clearLocalProgress()
    fetch(`${API}/onboarding/progress`, { method: 'DELETE', headers: authHeaders(session) })
      .catch(() => { /* ignore */ })
  }, [session])

  const goTo = useCallback((nextStep, nextClientId = clientId) => {
    navigated.current = true
    setStep(nextStep)
    setClientId(nextClientId)
    setConnectError('')
    setResumed(false)
    saveProgress(nextStep, nextClientId)
  }, [clientId, saveProgress])

  // Coming back from Spotify.
  useEffect(() => {
    if (!callback || callbackHandled.current) return
    callbackHandled.current = true
    window.history.replaceState({}, '', '/') // strip the code from the URL right away
    if (callback.type === 'error') return
    if (callback.type === 'proxy') {
      finishProxyLogin?.()
      clearProgress()
      // eslint-disable-next-line react-hooks/set-state-in-effect -- handles the Spotify redirect once, after mount
      setConnectionReady(true)
      return
    }
    ;(async () => {
      try {
        const tokens = await handleCallback(callback.code, callback.state)
        const res = await fetch(`${API}/auth/spotify-token`, {
          method: 'POST',
          headers: authHeaders(session),
          body: JSON.stringify({
            client_id: tokens.client_id,
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            expires_in: tokens.expires_in ?? 3600,
          }),
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.detail ?? 'Bummer could not save your Spotify connection. Try again.')
        }
        setClientId(tokens.client_id)
        clearProgress()
        setConnectionReady(true)
      } catch (err) {
        setStep('connect')
        setConnectError(err.code ? callbackError(err.code) : err.message)
      }
    })()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Resume from the server copy when another device moved further.
  useEffect(() => {
    if (callback || !session) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(`${API}/onboarding/progress`, { headers: authHeaders(session) })
        if (!res.ok || cancelled || navigated.current) return
        const server = await res.json()
        const best = pickNewerProgress(initialProgress, server)
        if (!best || cancelled || navigated.current || best === initialProgress) return
        if (best.step === 'test') return
        setStep(best.step)
        setClientId(best.clientId)
        setResumed(best.step !== 'why')
        saveLocalProgress(best, best.updatedAt)
      } catch { /* offline: local progress only */ }
    })()
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // An expired connection: find the Client ID the user set up before.
  useEffect(() => {
    if (!reauth || knownClientId || !session) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(`${API}/auth/spotify-status`, { headers: authHeaders(session) })
        if (!res.ok) return
        const data = await res.json()
        if (!cancelled && data.client_id) setKnownClientId(data.client_id)
      } catch { /* fall back to the full wizard */ }
    })()
    return () => { cancelled = true }
  }, [reauth, knownClientId, session])

  // The connect step needs a Client ID.
  if (step === 'connect' && !clientId && !connectError) setStep('client_id')

  if (showReconnect && knownClientId) {
    return (
      <ReconnectScreen
        session={session}
        clientId={knownClientId}
        onSwitch={() => {
          setShowReconnect(false)
          goTo('client_id', knownClientId)
        }}
      />
    )
  }

  const back = () => goTo(STEPS[Math.max(0, STEPS.indexOf(step) - 1)])
  const forward = () => goTo(STEPS[STEPS.indexOf(step) + 1])

  const banner = resumed ? (
    <div className="flex items-center justify-between gap-3 text-xs text-text-dim border border-border rounded-[3px] px-3 py-2">
      <span>Welcome back: picking up where you left off.</span>
      <button type="button" onClick={() => goTo('why', null)} className={QUIET + ' text-xs'}>Start over</button>
    </div>
  ) : reauth && step !== 'test' ? (
    <div role="status" className="text-xs text-text-dim border border-border rounded-[3px] px-3 py-2">
      Your Spotify connection expired. Reconnect to continue.
    </div>
  ) : null

  return (
    <Shell step={step} banner={banner}>
      {step === 'why' && <WhyStep onNext={forward} />}
      {step === 'login' && <LoginStep onNext={forward} onBack={back} />}
      {step === 'details' && <DetailsStep onNext={forward} onBack={back} />}
      {step === 'redirect' && <RedirectStep onNext={forward} onBack={back} />}
      {step === 'save' && <SaveStep onNext={forward} onBack={back} />}
      {step === 'client_id' && (
        <ClientIdStep
          session={session}
          initialClientId={clientId}
          onDone={id => goTo('connect', id)}
          onBack={back}
        />
      )}
      {step === 'connect' && (
        <ConnectStep
          session={session}
          clientId={clientId}
          error={connectError}
          onBack={() => goTo('client_id')}
          onChangeClientId={() => goTo('client_id')}
        />
      )}
      {step === 'test' && (
        <TestStep session={session} ready={connectionReady} clientId={clientId} onFinish={onComplete} />
      )}
    </Shell>
  )
}

export default function OnboardingWizard({ session, onComplete, reauth = false }) {
  const [callback] = useState(readCallback)
  const [progress] = useState(loadLocalProgress)

  const [selectedService, setSelectedService] = useState(() => {
    if (callback || progress || reauth) return 'spotify'
    if (localStorage.getItem('spotify_client_id')) return 'spotify'
    const stored = localStorage.getItem('music_service_type')
    if (stored === 'apple_music' || stored === 'spotify') return stored
    return null
  })

  if (!selectedService) {
    return <ServiceSelector onSelect={setSelectedService} />
  }

  if (selectedService === 'apple_music') {
    return <AppleMusicSetup onBack={() => setSelectedService(null)} />
  }

  return (
    <SpotifySetup
      session={session}
      onComplete={onComplete}
      reauth={reauth}
      initialCallback={callback}
      initialProgress={progress}
    />
  )
}
