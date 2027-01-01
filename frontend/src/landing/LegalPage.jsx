// Privacy policy and terms at thedeathofshuffle.com/privacy and /terms
// (#384). Google's brand verification needs both on our own domain, linked
// from the home page, before its sign-in screen shows "Bummer".
//
// Rewritten for going live (#509): the terms carry the minimum end user terms
// Spotify's Developer Terms (section V) require, and the privacy policy says
// what Spotify (V) and privacy law basics ask for. Keep both true when what
// Bummer stores or who it sends data to changes.

const REPO_URL = 'https://github.com/toofanian/bummer'
const ISSUE_URL = `${REPO_URL}/issues/new?template=bug.yml`
const UPDATED = 'January 1, 2027'

function Contact() {
  return (
    <p>
      In the app: <strong>Settings → Send feedback</strong>. Without an account:{' '}
      <a href={ISSUE_URL} target="_blank" rel="noopener noreferrer">open an issue on GitHub</a>.
    </p>
  )
}

function Privacy() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p className="lp-legal-updated">Updated {UPDATED}</p>
      <p>
        Bummer is a free hobby project for organizing your music library by album. This page says what it keeps,
        why, who else sees it and how to remove it. Signing in means you have read it.
      </p>

      <h2>What Bummer keeps</h2>
      <ul>
        <li><strong>Your account:</strong> the email, name and profile picture Google shares when you sign in.</li>
        <li><strong>What you add:</strong> albums you save, tags, folders, rotation, label names and the order you put things in.</li>
        <li>
          <strong>If you connect Spotify:</strong> the Client ID of the Spotify app you made, and an encrypted sign-in token.
          A copy of your saved albums (titles, artists, labels, cover links, release dates) so the app opens fast, refreshed each time it syncs.
          A log of when albums were added or removed.
        </li>
        <li>
          <strong>Album plays:</strong> which album you listened to and when, worked out from your recently played tracks.
          The tracks themselves aren&rsquo;t kept.
        </li>
        <li><strong>Messages you send us</strong> through Send feedback.</li>
        <li><strong>Anonymous app health stats</strong>, kept under a random id instead of your account: which screens and features are used, how long requests take, which errors happen and whether library syncs work. Nothing you type or save. Each is deleted after 30 days.</li>
        <li><strong>Server logs:</strong> our hosting keeps short-lived request logs (address, time, page) to run the service and stop abuse.</li>
      </ul>

      <h2>Why</h2>
      <ul>
        <li>To run the app you signed up for: sign you in, show and sync your library, play music, count plays.</li>
        <li>To keep it working and safe: fix errors and limit abuse.</li>
        <li>Connecting a streaming service is your choice, and you can undo it any time.</li>
      </ul>
      <p>We do not sell your data, share it with advertisers or use it to train AI. No ads, no outside analytics or trackers.</p>

      <h2>Who else sees it</h2>
      <ul>
        <li><strong>Supabase</strong> stores the data and runs sign-in. <strong>Vercel</strong> runs the app. Both are in the United States.</li>
        <li><strong>Google</strong> signs you in. Bummer only gets your email, name and picture: no access to your Gmail, Drive or contacts.</li>
        <li>
          <strong>Spotify</strong>, if you connect it, gets the requests needed to read your saved albums and recently played tracks,
          show and control playback, and, when you save or remove an album in Bummer, do the same in your Spotify library.
          Spotify&rsquo;s own privacy policy covers what it does.
        </li>
        <li>
          <strong>MusicBrainz</strong> and the <strong>Cover Art Archive</strong> answer album searches and show covers.
          Your browser asks them directly, so they see your IP address and what you searched.
        </li>
        <li><strong>Wikidata</strong>, <strong>Wikipedia</strong> and <strong>fanart.tv</strong> are asked for record label logos, by label name only.</li>
      </ul>

      <h2>What is public</h2>
      <ul>
        <li>Totals from the health stats are public at <a href="/health">thedeathofshuffle.com/health</a>: how many people are active, where setup stops, errors and speed. No ids and no one person&rsquo;s activity; anything fewer than 5 people share is left out or shown as &lt;5.</li>
      </ul>

      <h2>Cookies and browser storage</h2>
      <ul>
        <li>Bummer uses no advertising or tracking cookies, and lets no one else place them.</li>
        <li>It keeps your sign-in and app preferences in your browser&rsquo;s local storage. Logging out clears them. You can also clear them in your browser&rsquo;s settings.</li>
      </ul>

      <h2>How long</h2>
      <ul>
        <li>Your account and what you add: until you delete them or your account.</li>
        <li>Spotify data: until you disconnect Spotify or delete your account. Disconnecting removes the token, the library copy and album plays within five days.</li>
        <li>Anonymous health stats: 30 days.</li>
        <li>Backups: encrypted copies of the database, deleted within 30 days.</li>
      </ul>

      <h2>Your rights</h2>
      <ul>
        <li><strong>See and take your data:</strong> Settings → Export library.</li>
        <li><strong>Delete it:</strong> Settings → Delete account removes your account and all of its data right away.</li>
        <li><strong>Disconnect Spotify:</strong> Settings → Streaming service → Disconnect. You can also remove Bummer&rsquo;s app in your Spotify account settings.</li>
        <li>
          <strong>Ask, correct or object:</strong> contact us below. Depending on where you live (for example the EU, UK or California)
          you may have more rights, including complaining to your data protection authority.
        </li>
      </ul>

      <h2>Where it&rsquo;s stored</h2>
      <p>Data is stored and processed in the United States. If you use Bummer from elsewhere, you agree to that transfer.</p>

      <h2>Children</h2>
      <p>Bummer isn&rsquo;t for children. You must be at least 13, or older if your country requires it. We delete accounts we learn belong to children.</p>

      <h2>Changes to this policy</h2>
      <p>We&rsquo;ll update the date above, and say so in the release notes when a change matters.</p>

      <h2>Contact</h2>
      <Contact />
    </>
  )
}

function Terms() {
  return (
    <>
      <h1>Terms of service</h1>
      <p className="lp-legal-updated">Updated {UPDATED}</p>
      <p>By signing in to Bummer you agree to these terms and the <a href="/privacy">privacy policy</a>.</p>

      <h2>The service</h2>
      <ul>
        <li>Bummer is a free hobby project, provided as is. Features can change or stop.</li>
        <li>You must be at least 13, or older if your country requires it.</li>
        <li>Saving and sorting albums needs only a Google account. Bringing in your library and playing music needs a streaming service; playback control needs Spotify Premium.</li>
      </ul>

      <h2>Using it</h2>
      <ul>
        <li>Use it for your own listening, within your streaming service&rsquo;s terms.</li>
        <li>Don&rsquo;t abuse it: no scraping, automated access, overloading the service or getting into other people&rsquo;s data.</li>
        <li>We may limit or close an account that breaks these terms.</li>
        <li>What you add (tags, folders and so on) stays yours. You let Bummer store it and show it back to you.</li>
      </ul>

      <h2>Streaming services</h2>
      <ul>
        <li>Bummer is not affiliated with, endorsed or sponsored by Spotify, Apple or Google. Their names are their trademarks.</li>
        <li>
          Bummer makes no warranties or representations on behalf of Spotify, and disclaims all implied warranties for the Spotify Platform,
          Spotify Service and Spotify Content, including merchantability, fitness for a particular purpose and non-infringement.
        </li>
        <li>You may not modify or create derivative works based on the Spotify Platform, Spotify Service or Spotify Content.</li>
        <li>
          You may not decompile, reverse-engineer, disassemble or otherwise reduce the Spotify Platform, Spotify Service or Spotify Content
          to source code or another human-readable form, to the full extent the law allows.
        </li>
        <li>Bummer is responsible for Bummer. Spotify and other third parties have no liability for it.</li>
        <li>Spotify is a third-party beneficiary of these terms and may enforce them directly.</li>
      </ul>

      <h2>No warranty</h2>
      <ul>
        <li>Bummer is provided as is, without warranties of any kind, to the extent the law allows.</li>
        <li>We aren&rsquo;t liable for lost data or other indirect losses. Export your library if it matters to you.</li>
      </ul>

      <h2>Ending</h2>
      <ul>
        <li>You can delete your account any time: Settings → Delete account.</li>
        <li>We&rsquo;ll update the date above when these terms change. Using Bummer afterwards means you accept the new terms.</li>
      </ul>

      <h2>Contact</h2>
      <Contact />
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
