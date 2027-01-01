// Privacy policy and terms at thedeathofshuffle.com/privacy and /terms
// (#384). Google's brand verification needs both on our own domain, linked
// from the home page, before its sign-in screen shows "Bummer".

const REPO_URL = 'https://github.com/toofanian/bummer'
const CONTACT_URL = `${REPO_URL}/issues/new?template=bug.yml`
const UPDATED = 'January 1, 2027'

function Privacy() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p className="lp-legal-updated">Updated {UPDATED}</p>

      <h2>What Bummer stores</h2>
      <ul>
        <li>Your Google account&rsquo;s email and name, to sign you in.</li>
        <li>Your streaming service connection: the Spotify app Client ID you set up and an encrypted sign-in token, so Bummer can read your saved albums and recently played tracks, and control playback.</li>
        <li>A copy of your saved albums and their artist and label details, so the app opens fast.</li>
        <li>What you add: tags, folders, collections, rotation and label names.</li>
        <li>Album plays: an album and the time you listened to it, worked out from your recently played tracks. The tracks themselves aren&rsquo;t kept.</li>
        <li>Anonymous app health stats, under a random id instead of your account: which screens and features are used, how long requests take, which errors happen and whether library syncs work. Nothing you type or save. Each is deleted after 30 days.</li>
      </ul>

      <h2>What Bummer doesn&rsquo;t do</h2>
      <ul>
        <li>We do not sell your data or share it with advertisers.</li>
        <li>No ads, no outside analytics or trackers.</li>
        <li>Bummer only reads your library and listening history and controls playback. It doesn&rsquo;t change your saved albums or playlists.</li>
      </ul>

      <h2>What is public</h2>
      <ul>
        <li>Totals from the health stats are public at <a href="/health">thedeathofshuffle.com/health</a>: how many people are active, where setup stops, errors and speed. No ids and no one person&rsquo;s activity; anything fewer than 5 people share is left out or shown as &lt;5.</li>
      </ul>

      <h2>Where it lives</h2>
      <ul>
        <li>Data is stored with Supabase and the app runs on Vercel, both in the US.</li>
        <li>Your streaming service only receives the requests needed to show your library, count album plays and play music.</li>
      </ul>

      <h2>Your control</h2>
      <ul>
        <li>Export your albums and tags from Settings.</li>
        <li>Settings &rarr; Delete account removes your account and all of its data right away.</li>
      </ul>

      <h2>Contact</h2>
      <p>Questions: <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer">open an issue on GitHub</a>.</p>
    </>
  )
}

function Terms() {
  return (
    <>
      <h1>Terms of service</h1>
      <p className="lp-legal-updated">Updated {UPDATED}</p>
      <ul>
        <li>Bummer is a free personal project, provided as is, with no warranty.</li>
        <li>You need your own streaming account. Playback control needs Spotify Premium.</li>
        <li>Use it for your own listening, within your streaming service&rsquo;s terms.</li>
        <li>Features can change or stop. You can delete your account any time from Settings.</li>
        <li>How your data is handled: see the <a href="/privacy">privacy policy</a>.</li>
      </ul>
      <h2>Contact</h2>
      <p>Questions: <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer">open an issue on GitHub</a>.</p>
    </>
  )
}

export function LegalPage({ page }) {
  return (
    <div className="lp lp-legal-page">
      <header className="lp-wrap lp-legal-header">
        <a href="/" aria-label="Bummer home"><span className="lp-logo">Bummer</span></a>
      </header>
      <main className="lp-wrap lp-legal">
        {page === 'terms' ? <Terms /> : <Privacy />}
      </main>
      <footer className="lp-wrap lp-legal-footer">
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </footer>
    </div>
  )
}
