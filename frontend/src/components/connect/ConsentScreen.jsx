import { useEffect, useState } from 'react'
import Spinner from '../ui/Spinner'
import { CheckIcon, EyeIcon, FolderIcon, TagIcon, UndoIcon } from '../icons'
import { consentAuthorizationId, hostOf, oauthApi } from '../../lib/connectedApps'

// The consent screen for connected apps (#453). Supabase Auth's OAuth 2.1
// server sends the user here (Site URL + /oauth/consent) with an
// authorization_id; Bummer shows who is asking and the user allows or
// cancels. Supabase then sends the browser back to the app with a code.
//
// States: loading, asking, working (a button was pressed), done (allowed;
// the browser is on its way back to the app), failed (expired or unknown
// request).
export default function ConsentScreen({ session, onSwitchAccount }) {
  const authorizationId = consentAuthorizationId()
  const [state, setState] = useState(authorizationId ? 'loading' : 'failed')
  const [details, setDetails] = useState(null)
  const [pressed, setPressed] = useState(null)

  useEffect(() => {
    if (!authorizationId) return
    let cancelled = false
    oauthApi().getAuthorizationDetails(authorizationId).then(({ data, error }) => {
      if (cancelled) return
      if (error || !data) { setState('failed'); return }
      if (!('authorization_id' in data)) {
        // Already allowed before: straight back to the app.
        if (data.redirect_url) window.location.assign(data.redirect_url)
        setState('done')
        return
      }
      setDetails(data)
      setState('asking')
    }).catch(() => { if (!cancelled) setState('failed') })
    return () => { cancelled = true }
  }, [authorizationId])

  async function decide(allow) {
    setPressed(allow ? 'allow' : 'cancel')
    setState('working')
    const api = oauthApi()
    const call = allow ? api.approveAuthorization : api.denyAuthorization
    try {
      const { data, error } = await call.call(api, authorizationId, { skipBrowserRedirect: true })
      if (error) throw error
      setState(allow ? 'done' : 'cancelled')
      if (data?.redirect_url) window.location.assign(data.redirect_url)
    } catch {
      setState('failed')
    }
  }

  const client = details?.client
  const name = client?.name || 'An app'
  const email = details?.user?.email || session?.user?.email

  return (
    <div data-testid="consent-screen" className="min-h-[100dvh] flex flex-col items-center justify-center bg-bg text-text px-5 py-10">
      <div className="w-full max-w-[400px] flex flex-col items-center">
        {state === 'loading' && <Spinner size={24} label="Loading" />}

        {state === 'failed' && (
          <Outcome title="Link expired">
            <OpenBummer />
          </Outcome>
        )}

        {state === 'cancelled' && (
          <Outcome title="Not connected">
            <OpenBummer />
          </Outcome>
        )}

        {state === 'done' && (
          <Outcome
            icon={<span className="flex items-center justify-center w-14 h-14 rounded-full bg-accent text-on-accent"><CheckIcon size={26} /></span>}
            title={client ? `${name} connected` : 'Connected'}
          >
            <OpenBummer />
          </Outcome>
        )}

        {(state === 'asking' || state === 'working') && (
          <>
            <div className="flex items-center gap-3" aria-hidden="true">
              <AppMark client={client} />
              <span className="flex gap-1">
                {[0, 1, 2].map(i => <span key={i} className="w-1 h-1 rounded-full bg-text-dim" />)}
              </span>
              <span className="flex items-center justify-center w-16 h-16 rounded-2xl bg-surface-2 border border-border">
                <span className="app-logo text-[34px] leading-none">B</span>
              </span>
            </div>

            <h1 className="m-0 mt-6 text-center font-display text-[34px] leading-[1.05] font-bold uppercase tracking-[0.02em]">
              Connect {name}
            </h1>
            {details?.redirect_uri && (
              <p data-testid="consent-host" className="m-0 mt-2 font-mono text-[13px] text-text-dim">{hostOf(details.redirect_uri)}</p>
            )}

            <ul className="m-0 mt-7 p-0 w-full list-none border-t border-border">
              <Grant icon={<EyeIcon />} text="See your albums, tags and rotation" />
              <Grant icon={<TagIcon size={20} />} text="Tag albums and set rotation" />
              <Grant icon={<FolderIcon size={20} />} text="Make and organize tags and folders" />
              <Grant icon={<UndoIcon />} text="Every change can be undone" dim />
            </ul>

            <div className="w-full flex flex-col gap-2 mt-7">
              <button
                type="button"
                onClick={() => decide(true)}
                disabled={state === 'working'}
                className="w-full h-12 inline-flex items-center justify-center gap-2 rounded-lg border-none bg-accent text-on-accent font-semibold text-[16px] hover:brightness-110 disabled:opacity-70"
              >
                {state === 'working' && pressed === 'allow' ? <Spinner size={16} label="Connecting" /> : 'Allow'}
              </button>
              <button
                type="button"
                onClick={() => decide(false)}
                disabled={state === 'working'}
                className="w-full h-12 rounded-lg border-none bg-surface-2 text-text font-semibold text-[16px] hover:bg-selected disabled:opacity-70"
              >
                Cancel
              </button>
            </div>

            {email && (
              <p className="m-0 mt-6 text-[13px] text-text-dim text-center">
                {email}
                {onSwitchAccount && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      onClick={onSwitchAccount}
                      disabled={state === 'working'}
                      className="p-0 h-auto bg-transparent border-none text-[13px] text-accent font-semibold hover:underline"
                    >
                      Switch account
                    </button>
                  </>
                )}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// The app itself: '/' normally; previews served from one path stay on it.
function appHome() {
  return window.location.pathname === '/oauth/consent' ? '/' : window.location.pathname
}

function OpenBummer() {
  return (
    <a href={appHome()} className="h-11 px-5 inline-flex items-center rounded-lg bg-surface-2 text-text font-semibold text-[15px] no-underline hover:bg-selected">
      Open Bummer
    </a>
  )
}

function Grant({ icon, text, dim = false }) {
  return (
    <li className="flex items-center gap-4 min-h-[56px] py-2 border-b border-border">
      <span className={`flex flex-shrink-0 w-7 justify-center ${dim ? 'text-text-dim' : 'text-accent'} [&_svg]:w-[22px] [&_svg]:h-[22px]`}>{icon}</span>
      <span className={`text-[15px] leading-snug ${dim ? 'text-text-dim' : 'text-text'}`}>{text}</span>
    </li>
  )
}

function Outcome({ icon, title, subtitle, children }) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      {icon}
      <h1 className="m-0 font-display text-[32px] leading-none font-bold uppercase tracking-[0.02em]">{title}</h1>
      {subtitle && <p className="m-0 text-[15px] text-text-dim">{subtitle}</p>}
      {children}
    </div>
  )
}

// The asking app's logo, or its initial on a tile.
export function AppMark({ client, size = 64 }) {
  const [broken, setBroken] = useState(false)
  const name = client?.name || '?'
  const box = { width: size, height: size }
  if (client?.logo_uri && !broken) {
    return (
      <img
        src={client.logo_uri}
        alt=""
        onError={() => setBroken(true)}
        style={box}
        className="rounded-2xl object-cover bg-surface-2 border border-border"
      />
    )
  }
  return (
    <span
      style={{ ...box, fontSize: Math.round(size * 0.5) }}
      className="flex items-center justify-center rounded-2xl bg-surface-2 border border-border font-display font-bold uppercase text-text"
    >
      {name.trim().charAt(0) || '?'}
    </span>
  )
}
