# Database backups and restore

Supabase's Free plan keeps no backups ([Supabase docs](https://supabase.com/docs/guides/platform/backups)),
so `.github/workflows/db-backup.yml` makes one every night (#513).

## Turning backups on (once, about 5 minutes)

1. Supabase dashboard → project → **Connect** → **Session pooler**. Copy the connection string and put the
   database password in it. Use the session pooler: GitHub's runners can't reach the direct `db.*` host (IPv6 only).
2. Make a long random passphrase (a password manager's generator is fine) and **save it in the password manager**.
   Without it the backups can't be opened.
3. GitHub → repo **Settings → Secrets and variables → Actions → New repository secret**:
   - `SUPABASE_DB_URL` = the connection string
   - `BACKUP_PASSPHRASE` = the passphrase
4. **Actions → Database backup → Run workflow**. It should finish green with an artifact named `db-backup-<time>`.

Until both secrets exist the job finishes green with a notice saying backups are off.

## What's in a backup

- Schemas `public` (app data), `auth` (accounts) and `supabase_migrations` (applied migrations), `pg_dump` custom format.
- Encrypted with AES-256 (gpg, passphrase). The repo is public, so artifacts are downloadable by signed-in GitHub users;
  they are useless without the passphrase.
- Kept 14 days, then GitHub deletes them. A failed scheduled run emails the repo owner.

## Restoring

Restore into a **new** Supabase project first, check it, then point the app at it. Never restore over production
without a fresh backup of what's there now.

```bash
# 1. Download the artifact from the workflow run and unzip it.
# 2. Decrypt (asks for the passphrase):
gpg --decrypt bummer-<stamp>.dump.gpg > bummer.dump

# 3. Look inside without restoring:
pg_restore --list bummer.dump | head

# 4. Restore app data into the new project (session pooler URL of the NEW project).
#    auth and supabase_migrations already exist in a new project, so restore
#    their data only, then public in full:
pg_restore --dbname "$NEW_DB_URL" --no-owner --no-privileges --data-only --schema=auth bummer.dump
pg_restore --dbname "$NEW_DB_URL" --no-owner --no-privileges --schema=public bummer.dump
pg_restore --dbname "$NEW_DB_URL" --no-owner --no-privileges --data-only --schema=supabase_migrations bummer.dump
```

Then, in the new project: check RLS is on for every table (Supabase → Advisors), copy the Google sign-in provider
settings, and update `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_ANON_KEY` and the `VITE_SUPABASE_*` values in
Vercel. `TOKEN_ENCRYPTION_KEY` stays the same, or saved Spotify tokens can't be read (see CLAUDE.md).

Restoring one person's rows (for example after a bad delete) is easier from a scratch Postgres:
restore the dump there, then copy that user's rows across with `\copy`.

## Test it

Restore the latest backup into a scratch project once after turning backups on, and again every few months.
A backup nobody has restored is a guess.
