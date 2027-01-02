// Settings → How it works (#446): short answers on the rules Bummer follows
// behind the scenes that users can notice, such as what counts as a play.
//
// Each entry describes what the code really does. When one of these rules
// changes, update its entry in the same PR: `sources` names the code that
// makes the rule (a test checks those files exist).
//
// To add a topic, add an entry:
//   id        unique, stable
//   question  what a user would ask, ending in "?"
//   answer    paragraphs (strings) and bullet lists ({ bullets: [...] })
//   link      optional { href, label }, shown after the answer
//   sources   repo paths of the code that makes the rule
//
// Copy: plain and short, for someone who doesn't code. Bummer isn't tied to
// one streaming service, so say "your music service", not a brand, and
// describe the mechanics without one service's limits (such as how many
// recent tracks it keeps).

export const HOW_IT_WORKS = [
  {
    id: 'plays',
    question: 'What counts as a play?',
    answer: [
      'An album counts as played once you listen to three of its tracks in a row, in album order, each one all the way through.',
      {
        bullets: [
          'Pausing is fine. Skipping a track or playing something else in between starts the count over.',
          'Shuffle usually won\u2019t count, since the tracks don\u2019t play in album order.',
          'Albums with fewer than three tracks need every track.',
          'Only tracks played from the album count, not from a playlist, an artist page or radio.',
          'Where you play doesn\u2019t matter: Bummer, your music app or another device.',
          'One unbroken listen counts once, however much of the album you hear.',
        ],
      },
    ],
    sources: ['backend/album_listens.py'],
  },
  {
    id: 'play-timing',
    question: 'Why does a play show up late?',
    answer: [
      'While Bummer is open it follows what\u2019s playing, and each time the track changes it checks your music service\u2019s list of recently played tracks for plays. A play appears at that check.',
      'Listening while Bummer was closed, or on another device, is picked up from that same list the next time you open Bummer or come back to it. The list only goes back so far, so listening that drops off it before then can\u2019t be counted.',
    ],
    sources: ['frontend/src/useHistorySync.js', 'backend/routers/home.py'],
  },
  {
    id: 'gaps',
    question: 'What\u2019s the dashed line in History?',
    answer: [
      'It marks a stretch Bummer couldn\u2019t see: so much played between two checks that the oldest tracks had already dropped off your music service\u2019s recent list. Plays in it may be missing. The times show when it started and ended.',
      'Opening Bummer now and then during long listening avoids it.',
    ],
    sources: ['backend/history_gaps.py', 'frontend/src/components/DigestView.jsx'],
  },
  {
    id: 'home',
    question: 'How does Home pick albums?',
    answer: [
      {
        bullets: [
          'Added: the 60 albums you saved most recently.',
          'Played: the last 60 albums you played, newest first.',
          'Related: albums by artists you\u2019ve played lately that you haven\u2019t played yourself lately, in random order.',
          'Lost: albums you haven\u2019t played in 60 days, or ever, in random order.',
        ],
      },
      'Related and Lost are drawn at random, so they change from visit to visit.',
    ],
    sources: ['backend/routers/home.py'],
  },
  {
    id: 'stats',
    question: 'What do Stats count?',
    answer: [
      'Your most played albums and artists over the last 30 days, counted from plays. A play of an album with several artists counts for each of them.',
    ],
    sources: ['backend/routers/digest.py'],
  },
  {
    id: 'library-sync',
    question: 'When does my library update?',
    answer: [
      'Each time you open Bummer it checks your music service for albums you\u2019ve saved or removed. If it hasn\u2019t in the last day, it also refreshes everything, to pick up changes like new cover art or label names.',
      'Albums that came or went show in Digest under Changes.',
    ],
    sources: ['frontend/src/librarySync.js', 'backend/routers/library.py'],
  },
  {
    id: 'saving',
    question: 'What happens when I add or remove an album?',
    answer: [
      'With a music service connected, adding an album saves it there too, and removing one removes it there. Your tags and rotation stay with the album.',
      'An album your service doesn\u2019t have, or any album when none is connected, is kept in Bummer.',
    ],
    sources: ['backend/routers/saved_albums.py'],
  },
  {
    id: 'duplicates',
    question: 'Why did an album disappear?',
    answer: [
      'It may have been a duplicate. Services sometimes list the same album twice. When two albums share a name, a first artist and a track count, Bummer keeps the newest release, moves your tags and rotation onto it, and hides the other.',
    ],
    sources: ['backend/dedup.py'],
  },
  {
    id: 'search-source',
    question: 'Where do search results beyond my library come from?',
    answer: [
      'From MusicBrainz, an open music database, whether or not a music service is connected.',
      {
        bullets: [
          'An album already in your library isn\u2019t listed again, even when one copy has a remaster note in its title.',
          'A search you\u2019ve made in the last day answers right away.',
        ],
      },
    ],
    sources: ['frontend/src/lib/primarySearch.js', 'frontend/src/lib/catalog.js'],
  },
  {
    id: 'all-albums',
    question: 'What\u2019s in the All list on an artist or label page?',
    answer: [
      'Every album and EP MusicBrainz lists for that artist or label, including ones you don\u2019t have. It starts loading when you open the page, and more loads as you scroll. The count shows a + until the whole list has loaded.',
      'When several labels share a name, Bummer picks the one that released music by the artists in your library.',
    ],
    sources: ['frontend/src/lib/catalog.js', 'frontend/src/lib/musicbrainz.js', 'frontend/src/components/GroupPage.jsx'],
  },
  {
    id: 'genres',
    question: 'Where do genres and decades come from?',
    answer: [
      'Genres come from what your music service knows about each artist. An album shows under every genre of its artists, so it can be in several, or in none when an artist has no genres listed. A genre shows in the filter once it covers three albums.',
      'Decades come from each album\u2019s release date.',
    ],
    sources: ['frontend/src/lib/libraryFilter.js', 'backend/routers/library.py'],
  },
  {
    id: 'label-logos',
    question: 'Where do label logos come from?',
    answer: [
      'Bummer looks each label up by name on public sources like Wikidata and Wikipedia. Only the label\u2019s name is sent, nothing about you.',
      'A label with no logo found shows the cover of the album from it you added most recently, and is looked up again after a month.',
    ],
    sources: ['backend/label_logos.py', 'backend/routers/library.py'],
  },
  {
    id: 'rotation',
    question: 'Does rotation change on its own?',
    answer: [
      'No. Rotation is only what you set on each album. Bummer never changes it based on what you play.',
    ],
    sources: ['frontend/src/lib/rotation.js'],
  },
  {
    id: 'health-stats',
    question: 'Does Bummer track how I use it?',
    answer: [
      'Only as anonymous totals. The app reports which screens and features get used, how long requests take and which errors happen, under a random id instead of your account. Nothing you type or save is sent, and each report is deleted after 30 days.',
      'The totals are public, with anything fewer than 5 people share left out.',
    ],
    link: { href: '/health', label: 'Health' },
    sources: ['backend/usage.py', 'frontend/src/lib/usage.js'],
  },
  {
    id: 'data',
    question: 'What does Bummer keep?',
    answer: [
      'What you make: tags, folders and rotation levels. What Bummer works out: your plays, stretches it couldn\u2019t track, and a log of albums added or removed.',
      'It also keeps your music service connection, and a copy of your album list with its artists, genres and label logos so the app opens fast.',
      'Disconnecting your music service deletes that copy and your plays. Your tags, folders, rotation and saved albums stay.',
    ],
    link: { href: '/privacy', label: 'Privacy policy' },
    sources: ['frontend/src/landing/LegalPage.jsx', 'backend/routers/auth.py'],
  },
]
