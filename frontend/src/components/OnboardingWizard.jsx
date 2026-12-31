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

// Set when the wizard is opened from the app to connect a service (#397):
// the header then has a Cancel back to the app.
const CancelContext = createContext(null)

function Shell({ step, children, banner }) {
  const onCancel = useContext(CancelContext)
  const index = NUMBERED.indexOf(step)
  const [footer, setFooter] = useState(null)
  const middle = useRef(null)
  const height = useVisibleHeight()
  useEffect(() => { if (middle.current) middle.current.scrollTop = 0 }, [step])
  return (
    // Buttons sit right under the content (#433); the middle scrolls when
    // the content is taller than the screen, keeping them in view.
    <div className="flex flex-col overflow-hidden" style={{ height: height ? `${height}px` : '100dvh' }}>
      <header
        data-testid="wizard-header"
        className="shrink-0 border-b border-border pt-[max(0.75rem,env(safe-area-inset-top))]"
      >
        <div className="w-full max-w-md mx-auto px-5 pb-3 flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3 text-[13px] font-semibold">
            <span className="text-text-dim">{step === null ? 'Bummer' : 'Spotify setup'}</span>
            <span className="flex items-baseline gap-4">
              {index >= 0 && <span className="text-text">Step {index + 1} of {NUMBERED.length}</span>}
              {onCancel && (
                <button type="button" onClick={onCancel} className="bg-transparent border-0 p-0 text-[13px] font-semibold text-accent cursor-pointer tap-target">
                  Cancel
                </button>
              )}
            </span>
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
      <div ref={middle} data-testid="wizard-scroll" className="min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain">
        <div className="w-full max-w-md mx-auto px-5 pt-6 pb-2 sm:pt-10 flex flex-col gap-4">
          {banner}
          <FooterSlot.Provider value={footer}>{children}</FooterSlot.Provider>
        </div>
      </div>
      <div ref={setFooter} data-testid="wizard-footer" className="shrink-0 empty:hidden" />
      <div className="flex-1" aria-hidden="true" />
    </div>
  )
}

function Title({ children }) {
  return <h1 className="m-0 font-sans text-[24px] font-bold leading-tight text-text">{children}</h1>
}

function Text({ children, className = '' }) {
  return <p className={`m-0 text-[15px] text-text leading-relaxed ${className}`}>{children}</p>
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

// One quiet fold of help per step (#433), in place of the "Stuck?" and
// "Don't know your Spotify login?" boxes.
function NeedHelp({ children }) {
  return (
    <details className="group">
      <summary className="cursor-pointer list-none text-sm text-text-dim hover:text-text">
        Need help?
      </summary>
      <ul className="mt-3 mb-0 flex flex-col gap-2 text-sm text-text-dim list-disc pl-5">{children}</ul>
    </details>
  )
}

// For people who never typed a Spotify email or password (#395): they signed
// up with Google/Apple/Facebook or a phone number, or only use the phone app.
const LOGIN_HELP = [
  <li key="find">
    <Strong>Don't know your login?</Strong> In the Spotify app, tap your profile picture, then{' '}
    <Strong>Settings and privacy</Strong> › <Strong>Account</Strong>: your email is there. Spotify's login page
    emails you a code, so no password is needed.
  </li>,
  <li key="social">Signed up with Google, Apple, Facebook or a phone number? Pick that same option.</li>,
  <li key="inbox">Still not sure? Search your inbox for an email from Spotify: the address it went to is your login.</li>,
]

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
    <div data-testid="step-why" className="flex flex-col gap-4">
      <Title>Connect Spotify</Title>
      <Text>Bummer connects through a small app you make on Spotify's developer site. It's free, takes a few minutes and needs Premium.</Text>
      <Text>Bummer only gets that app's Client ID, never your password.</Text>
      {isPhone() && <PhoneHandoff />}
      <Nav>
        <button type="button" onClick={onNext} className={PRIMARY}>Let's go</button>
      </Nav>
    </div>
  )
}

function LoginStep({ onNext, onBack }) {
  return (
    <div data-testid="step-login" className="flex flex-col gap-4">
      <Title>Sign in on Spotify's developer site</Title>
      <Text>Use the account you listen on, and accept Spotify's terms if it asks.</Text>
      <ExternalLink href={DASHBOARD_URL}>Open Spotify developer dashboard</ExternalLink>
      <NeedHelp>
        {LOGIN_HELP}
        <li>No "Create app" button? Open Spotify's verification email and click the link.</li>
        <li>Spotify says you need Premium? Its developer apps only work with Premium.</li>
      </NeedHelp>
      <Nav onBack={onBack}>
        <button type="button" onClick={onNext} className={PRIMARY}>I'm signed in</button>
      </Nav>
    </div>
  )
}

// Spotify's create-app form on one screen (#433), its fields in its order.
function CreateStep({ onNext, onBack }) {
  return (
    <div data-testid="step-create" className="flex flex-col gap-4">
      <Title>Create the app</Title>
      <ExternalLink href={CREATE_APP_URL}>Open the create app form</ExternalLink>
      <CopyField label="App name" value={APP_NAME} copyLabel="Copy app name" />
      <CopyField label="App description" value={APP_NAME} copyLabel="Copy app description" />
      <CopyField label="Redirect URI" value={REDIRECT_URI} copyLabel="Copy redirect URI" />
      <Text>Click Add next to the redirect URI, tick Web API and the terms, then Save.</Text>
      <NeedHelp>
        <li>The link shows the dashboard? Click <Strong>Create app</Strong> at the top right.</li>
        <li>Save does nothing? The redirect URI must be in the list, not just in the box, and the terms ticked.</li>
        <li>Saved without the redirect URI? Open the app, <Strong>Settings</Strong> › <Strong>Edit</Strong>, add it, then <Strong>Save</Strong>.</li>
        <li>Hit an app limit? Reuse an app you made before: add the redirect URI to it.</li>
      </NeedHelp>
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
    <div data-testid="step-client_id" className="flex flex-col gap-4">
      <Title>Paste the Client ID</Title>
      <Text>It's on your new app's page, not the Client secret.</Text>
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
            <div className="text-text-dim">Copy it again from your app's page.</div>
          </Callout>
        )}
        {result === 'redirect_mismatch' && (
          <Callout tone="error" role="alert">
            <div className="font-semibold">Spotify found your app, but the redirect URI isn't on it yet.</div>
            <div className="text-text-dim">Add it in the app's <Strong>Settings</Strong> › <Strong>Edit</Strong>, then Save.</div>
            <CopyField value={REDIRECT_URI} copyLabel="Copy redirect URI" />
          </Callout>
        )}
        {result === 'unverified' && (
          <Callout role="alert">
            <div className="font-semibold">Couldn't reach Spotify to check this.</div>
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
      <NeedHelp>
        <li>Can't find it? Open the <a className="underline" href={DASHBOARD_URL} target="_blank" rel="noopener noreferrer">dashboard</a>, click your app, then <Strong>Settings</Strong>.</li>
        <li>You can also paste the address of the app's page.</li>
      </NeedHelp>
    </div>
  )
}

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
    <div data-testid="step-connect" className="flex flex-col gap-4">
      <Title>Approve Bummer</Title>
      <Text>Spotify shows what your app can do. Bummer can't see your password or post anything.</Text>
      {message && (
        <Callout tone="error" role="alert"><div>{message}</div></Callout>
      )}
      <Nav onBack={onBack}>
        <button type="button" onClick={connect} disabled={starting} className={PRIMARY}>
          {starting ? 'Opening Spotify…' : 'Connect Spotify'}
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

// Back from Spotify (#433: no Test screen). The connection is checked at
// once: a good one, or one Spotify couldn't answer for, opens the library; a
// Spotify account other than the app's owner gets one line and Reconnect.
function FinishStep({ session, ready, clientId, onFinish }) {
  const { initiateLogin } = useSpotifyAuth()
  const [wrongAccount, setWrongAccount] = useState(false)
  const finish = useRef(onFinish)
  useEffect(() => { finish.current = onFinish }, [onFinish])

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    ;(async () => {
      let notAllowed = false
      try {
        const res = await fetch(`${API}/onboarding/test-connection`, {
          headers: { Authorization: `Bearer ${session?.access_token}` },
        })
        if (res.ok) {
          const data = await res.json()
          notAllowed = !data.ok && data.code === 'account_not_allowed'
        }
      } catch { /* network: connected anyway */ }
      if (cancelled) return
      if (notAllowed) setWrongAccount(true)
      else finish.current()
    })()
    return () => { cancelled = true }
  }, [ready, session])

  async function reconnect() {
    await initiateLogin(session?.access_token, { clientId: clientId ?? localStorage.getItem('spotify_client_id') })
  }

  if (!wrongAccount) {
    return (
      <div data-testid="step-finishing" className="flex flex-col gap-4">
        <Title>Connecting…</Title>
      </div>
    )
  }
  return (
    <div data-testid="step-wrong-account" className="flex flex-col gap-4">
      <Title>Wrong Spotify account</Title>
      <Text>Sign in with the account that made the app, then reconnect.</Text>
      <NeedHelp>
        <li>
          <a href={SPOTIFY_LOGOUT_URL} target="_blank" rel="noopener noreferrer" className="underline text-text">Sign out of Spotify</a>{' '}
          in this browser first.
        </li>
        {LOGIN_HELP}
        <li>
          To keep this account, add it under <Strong>User Management</Strong> on your app's{' '}
          <a className="underline" href={DASHBOARD_URL} target="_blank" rel="noopener noreferrer">dashboard page</a>.
        </li>
      </NeedHelp>
      <Nav>
        <button type="button" onClick={reconnect} className={PRIMARY}>Reconnect</button>
      </Nav>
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
      <div data-testid="reconnect" className="flex flex-col gap-4">
        <Title>Reconnect Spotify</Title>
        <Text>Your Spotify connection expired. Your library and tags are all still here.</Text>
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
    if (callback) return 'finish'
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
    if (nextStep === 'finish') return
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
  ) : reauth && step !== 'finish' ? (
    <div role="status" className="text-xs text-text-dim border border-border rounded-[3px] px-3 py-2">
      Your Spotify connection expired. Reconnect to continue.
    </div>
  ) : null

  return (
    <Shell step={step} banner={banner}>
      {step === 'why' && <WhyStep onNext={forward} />}
      {step === 'login' && <LoginStep onNext={forward} onBack={back} />}
      {step === 'create' && <CreateStep onNext={forward} onBack={back} />}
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
      {step === 'finish' && (
        <FinishStep session={session} ready={connectionReady} clientId={clientId} onFinish={onComplete} />
      )}
    </Shell>
  )
}

export default function OnboardingWizard({ onCancel = null, ...props }) {
  return (
    <CancelContext.Provider value={onCancel}>
      <Wizard {...props} />
    </CancelContext.Provider>
  )
}

// Spotify is the one service that works today, so the setup opens on it
// (#433: no list with an Apple Music "coming soon").
function Wizard({ session, onComplete, reauth = false }) {
  const [callback] = useState(readCallback)
  const [progress] = useState(loadLocalProgress)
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
