// The first-time walkthrough's steps (#355), in order. Each section (Home,
// Library, Digest, Settings) starts with a step on its tab that says what it's for. Each one points at a
// part of the real app (`target`, a CSS selector; the first one on screen is
// used, or with `union` all of them together) and names the tab it lives on
// (`view`), which the tour opens before showing the step. A step with no
// target is a card in the middle of the screen. `body` is an optional short lead line
// and `points` an optional bulleted list; **Name** sets a name in bold. An `optional` step is left out
// when its part of the app isn't there.

export function tourSteps({ isMobile, serviceConnected = true }) {
  const steps = [
    {
      id: 'welcome',
      title: 'Welcome to Bummer',
      points: [
        'Tap anywhere or **Next** to go on',
        '**Skip tour** to start using the app',
      ],
      view: 'home',
    },
    serviceConnected ? {
      id: 'player',
      title: 'Playback',
      body: 'Bummer doesn’t play music itself. It runs the Spotify player on your phone, computer or speaker.',
      points: [
        'The **speaker** button picks which one plays',
        ...(isMobile ? ['**Swipe** the bar sideways to skip a track'] : []),
        '**On iPhone**: start any track in the Spotify app first, so Bummer can find it',
      ],
      target: '[data-tour="player"]',
      view: 'home',
    } : {
      // No service yet (#397): the library, search and tags all work; only
      // playing needs one.
      id: 'player',
      title: 'Playback',
      body: 'Bummer plays through a streaming service. Connect one when you want to listen.',
      points: [
        'Press **Play** on an album, or go to **Settings**, to connect one',
        'Search, saving and tags work without one',
      ],
      target: '[data-tour="player"]',
      view: 'home',
    },
    {
      id: 'home-section',
      title: 'Home',
      body: 'Start here when you don’t know what to play.',
      target: '[data-tour="nav-home"]',
      view: 'home',
    },
    {
      id: 'home',
      title: 'Rows',
      body: 'Four ways in:',
      points: [
        '**Added**: get to know what you saved recently',
        '**Played**: go back to what you’ve been into',
        '**Related**: other albums by artists you’ve been playing',
        '**Lost**: albums you haven’t played in two months, worth another listen',
      ],
      target: '[data-tour="home-rows"]',
      union: true,
      view: 'home',
    },
    {
      id: 'album',
      title: 'Albums',
      body: isMobile
        ? '**Press and hold** a cover to act on an album without opening it:'
        : '**Right-click** a cover to act on an album without opening it:',
      points: ['Play it', 'Set its rotation or tags', 'Go to its artist or label'],
      target: '[data-tour="album-tile"]',
      view: 'home',
    },
    {
      id: 'library-section',
      title: 'Library',
      body: 'Your whole collection, for when you know what you’re after or want to dig.',
      target: '[data-tour="nav-library"]',
      view: 'library',
    },
    {
      id: 'search',
      title: 'Search',
      body: 'Find any album and save it to your library.',
      points: [
        '**Your library**: what you’ve saved',
        '**More**: albums you don’t have yet, to discover new ones',
      ],
      target: '[data-tour="library-search"]',
      view: 'library',
    },
    {
      id: 'filter',
      title: 'Filter',
      body: 'Narrow your library to what you’re in the mood for.',
      points: [
        '**Tag**: your own groups, like a mood or an occasion',
        '**Rotation**: your regulars, or albums you haven’t sorted yet',
        '**Genre** or **decade**: when you want a sound or an era',
      ],
      target: '[data-tour="library-filter"]',
      view: 'library',
    },
    {
      id: 'rotation',
      title: 'Rotation',
      body: 'A tag for how often you reach for an album. **Filter** by it to pull up your regulars.',
      points: [
        '**Core**: your staples',
        '**High** or **Low**: often, or now and then',
        '**Niche**: only for the right moment',
        'No level yet: an album you haven’t sorted',
      ],
      target: '[data-tour="rotation"]',
      view: 'library',
    },
    {
      id: 'tags',
      title: 'Tags',
      body: 'Your own way to group albums, for anything genres don’t cover.',
      points: ['Tag albums for a mood, an occasion or a person', 'Sort and find them under **Filter**'],
      target: '[data-tour="tags"]',
      view: 'library',
    },
    {
      id: 'digest-section',
      title: 'Digest',
      body: 'For looking back at your listening.',
      target: '[data-tour="nav-digest"]',
      view: 'digest',
    },
    {
      id: 'digest',
      title: 'Changes, History, Stats',
      points: [
        '**Changes**: see what you added or dropped, and when',
        '**History**: find that album you played last week',
        '**Stats**: see what you kept coming back to each month',
      ],
      target: '[data-tour="digest-tabs"]',
      view: 'digest',
    },
    {
      id: 'settings-section',
      title: 'Settings',
      body: 'Where you export your library, send feedback and manage your account.',
      target: '[data-tour="nav-settings"]',
      view: 'settings',
    },
  ]
  steps.push({
    id: 'settings',
    title: 'That’s it',
    body: 'Take this tour again any time:',
    points: ['**Settings**, under Help: **Take the tour**'],
    target: '[data-tour="help"]',
    scroll: true, // low on the page: under the phone's mini player otherwise
    view: 'settings',
  })
  return steps
}
