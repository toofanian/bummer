# Artist rename and merge: Design Spec

**Date:** 2026-12-14
**Issue:** [#228](https://github.com/toofanian/bummer/issues/228)
**Builds on:** [Labels v2](2026-12-14-labels-v2-design.md) (#210, PR #214), [Artists v2](2026-12-14-artists-v2-design.md) (#222, PR #223)

## Goal

Give artist pages the same **Rename**, **Merge into…** and **Undo** actions as label pages, for when one act shows up under several names ("Prince" / "The Artist Formerly Known as Prince", a solo name vs. "X & the Band", "feat." credits).

## Storage: a separate `artist_aliases` table

Same shape and owner-only RLS as `label_aliases`, one table per kind. Chosen over a shared table with a `kind` column because it is purely additive (no change to the live `label_aliases`), keeps the two features independent, and keeps the backend code a one-word difference.

```sql
create table artist_aliases (
    user_id uuid not null references auth.users(id) on delete cascade,
    raw_key text not null,      -- normalized key of the source artist group
    canonical text not null,    -- display name of the target artist group
    created_at timestamptz not null default now(),
    primary key (user_id, raw_key)
);
```

Migration: `supabase/migrations/20261214180000_create_artist_aliases.sql`. Additive, so safe for `production`. Applied by the user with `supabase db push` before merge.

## Endpoints

`GET /artists/aliases`, `PUT /artists/aliases/{raw_key}` (`{ "canonical": str }`, trimmed, 1–200 chars), `DELETE /artists/aliases/{raw_key}` (404 when missing). Owner-scoped. The label and artist routes share three helpers in `routers/metadata.py`.

## Grouping

- **Key**: an artist's key is its name trimmed, whitespace collapsed, Unicode NFC and lower-cased (`artistKey` in `lib/libraryGroups.js`). So "Bon Iver", "bon iver" and " Bon  Iver " are one artist with no alias needed. The display name is the most common spelling.
- **Aliases** apply after keying, following chains and stopping on cycles (same rules as labels). An album credited to two artists that end up merged is listed once.
- **Photos**: `artist_images` is keyed by Spotify's spelling, so each group carries `imageName` (its own most common spelling, or after a rename the spelling it was renamed from). A renamed or merged artist keeps its photo.
- **Where aliases apply**: the Artists list and grid, the Artists tab count, the artist page, the Single-album artists bucket (aliases apply before one-album artists are collapsed, and in its By artist sections), opening an artist from an album row or search (`resolveArtistKey`), and on label pages the By artist sections, artist count and top artist.

## UI

`LabelActionsMenu` becomes the shared `GroupActionsMenu` (`noun` = label | artist). On a real artist page the "⋯" menu offers:

- **Rename…**: aliases this artist to a new name; the page follows to it.
- **Merge into…**: searchable list of other artists; the page follows to the target.
- **Undo**: one entry per aliased source. A group made from one aliased source reads **Undo rename (was X)** and returns to the old name; otherwise **Undo merge of X** and stays put. Labels get the same wording and follow-back.

No menu on the Single-album artists bucket.

## Demo mode

`/artists/aliases` is faked in `demo/backend.js`. The seed adds: Velvet Undertow under three spellings (auto-grouped), "N. Kurt", "Nadia Kurt & the Pressure Ensemble", "Solveig Dis" (no accents) and "Kenji Morita feat. Ines Okafor" (left for the user to merge), and "Arbour" pre-merged into Celeste Arbour so Undo shows up immediately.

## Testing

Backend: endpoint CRUD, owner scoping, 404, separate tables. Frontend: key normalization (case, spacing, NFC, blank), merge/rename/chains/cycles, dedupe, singletons after aliases, `imageName`, `resolveArtistKey`, label-page artist aliases, menu behaviour on both pages, App fetch/count/PUT, demo routes and seed.
