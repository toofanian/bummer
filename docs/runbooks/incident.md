# Incident runbook

For when something has gone wrong with users' data or the app's keys. Read it once before launch, so the first hour isn't spent looking things up.

## Is it an incident?

Treat it as one when any of these is true:

- Someone saw data that isn't theirs (another user's albums, tags, plays or email).
- A secret got out: committed to git, pasted somewhere public, shown in a log or error page, or a laptop with `.env` files was lost.
- Data was lost or changed for many users (a bad migration, a bad deploy, a wipe).
- Someone outside got into Supabase, Vercel, GitHub, Google Cloud or the Spotify developer dashboard.

A plain outage (the app is down, Spotify is down) is not a security incident: roll back if it's ours, otherwise wait.

## First hour

1. **Stop the harm.** If a deploy caused it, roll back: Vercel → Deployments → the last good production deployment → Instant Rollback. If the database is being damaged, pause the project in Supabase (Project settings → General → Pause) rather than letting it continue. If the anonymous health stats are involved, set `USAGE_STATS` to anything but `on` in Vercel and redeploy: collection stops, and the rest of the app keeps working.
2. **Write down the time** you noticed and what you saw. Notification deadlines count from when you knew.
3. **Rotate whatever leaked** (table below). Rotate first, investigate second.
4. **Keep the evidence.** Don't delete logs or rows yet. Vercel runtime logs and Supabase logs are short-lived on free plans, so copy the relevant ones out now.
5. **Find out who is affected**: which users, which data, which dates. A read-only SQL query in Supabase is enough.

## Keys and how to rotate them

| Secret | Where it lives | Rotate in | Side effects |
|---|---|---|---|
| `SUPABASE_SERVICE_KEY` | Vercel env (Production, Preview) | Supabase → Project settings → API keys | Redeploy production and rc afterwards. Bypasses RLS, so a leak means every user's data is exposed. |
| `SUPABASE_ANON_KEY` | Vercel env, frontend build | Supabase → API keys | Public by design; rotate only if RLS was also broken. |
| `SPOTIFY_PROXY_SECRET` | Vercel env | Generate a new random value | Signs the preview Spotify callback proxy. Redeploy production (it runs the proxy). Users bring their own Spotify Client ID, and Bummer stores no Spotify client secret. |
| `APPLE_MUSIC_PRIVATE_KEY` | Vercel env, if set | Apple Developer → Keys (revoke and make a new one) | Apple Music tokens stop until replaced. |
| `TOKEN_ENCRYPTION_KEY` | Vercel env (sensitive) | Generate a new Fernet key | Every stored refresh token becomes unreadable. Follow "TOKEN_ENCRYPTION_KEY and rotation" in `CLAUDE.md` (re-encrypt, or wipe and let users reconnect). |
| Google OAuth client secret | Supabase → Authentication → Providers → Google | Google Cloud console → Credentials | Sign-in breaks until both sides match. |
| `VERCEL_TOKEN`, `GITHUB_TOKEN` | GitHub repo secrets / Vercel env | Vercel → Account → Tokens; GitHub → Settings → Tokens | Previews stop until replaced. |
| `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE` | GitHub repo secrets (nightly backup, once PR 527 is merged and set up) | Supabase → Database → reset password; new passphrase | Old backups still need the old passphrase; keep it until they expire (14 days). |
| `FANART_TV_API_KEY` | Vercel env | fanart.tv account | Label logos stop until replaced. |

After rotating, redeploy `production` and `rc` so they pick up the new values.

## Who to tell, and by when

- **Spotify: within 24 hours** of learning of an incident that involves Spotify data or the Spotify integration (tokens, library data, the developer account). Email security@spotify.com. Spotify Developer Terms, last updated 2026-12-08.
- **Affected users**: tell them what happened, what data, what you did and what they should do (for example reconnect Spotify). Send it from the contact address the privacy page names (not chosen yet: the page currently points to Settings → Send feedback, so pick one before launch). US state laws set their own deadlines and thresholds, and the EU/UK GDPR sets 72 hours to the regulator if EU/UK users are affected. **Ask a lawyer which apply** before relying on this line.
- **Google**: if the Google OAuth client was misused, report it through the Google Cloud console.
- Post a short note in the app (Release notes) or on the landing site if many users are affected.

## Restoring data

Supabase's free plan keeps no backups of its own. Once the nightly backup (PR 527) is merged and its secrets are set, follow `docs/runbooks/backup-restore.md`; until then, lost rows can't be restored. Restore into a scratch database first and copy back only what was lost; never restore over the live database without checking.

## Afterwards

Write up what happened, the cause and the fix as a GitHub issue labelled `internal`, and add a test or check that would have caught it.

## Before launch: two-factor sign-in

Turn on two-factor sign-in (an authenticator app or passkey, not SMS where there's a choice) for every account that can reach users' data or ship code:

- GitHub (owner of `toofanian/bummer`)
- Vercel
- Supabase
- Google account that owns the Google Cloud project
- Spotify account that owns the developer app (Spotify's Developer Terms require it)
- The domain registrar for `thedeathofshuffle.com`
