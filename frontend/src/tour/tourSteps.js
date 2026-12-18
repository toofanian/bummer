// The first-time walkthrough's steps (#355), in order. Each one points at a
// part of the real app (`target`, a CSS selector; the first one on screen is
// used, or with `union` all of them together) and names the tab it lives on
// (`view`), which the tour opens before showing the step. A step with no
// target is a card in the middle of the screen. `body` is a short lead line
// and `points` an optional bulleted list; **Name** sets a name in bold. An `optional` step is left out
// when its part of the app isn't there.

export function tourSteps({ isMobile }) {
  const steps = [
    {
      id: 'welcome',
      title: 'Welcome to Bummer',
      body: 'A quick look around your library.',
      points: [
        'Tap anywhere or **Next** to go on',
        '**Skip tour** to start using the app',
      ],
      view: 'home',
    },
    {
      id: 'player',
      title: 'Playback',
      body: 'Albums play in Spotify on your phone or computer.',
      points: isMobile
        ? ['**Tap** the bar for the full player', '**Swipe** it sideways to skip', 'The **speaker** button picks where it plays', '**On iPhone**: start any track in the Spotify app first, so Bummer can find it']
        : ['The **speaker** button picks where it plays', '**On iPhone**: start any track in the Spotify app first, so Bummer can find it'],
      target: '[data-tour="player"]',
      view: 'home',
    },
    {
      id: 'home',
      title: 'Home',
      body: 'Four rows of your albums:',
      points: [
        '**Added**: what you saved most recently',
        '**Played**: what you played lately',
        '**Related**: more from the artists you’ve been playing',
        '**Lost**: albums you haven’t played in two months',
      ],
      target: '[data-tour="home-rows"]',
      union: true,
      view: 'home',
    },
    {
      id: 'album',
      title: 'Albums',
      body: 'On any cover:',
      points: isMobile
        ? ['**Tap** to open the album', '**Press and hold** for a menu: play, rotation, tags, artist and label']
        : ['**Click** to open the album', '**Right-click** for a menu: play, rotation, tags, artist and label'],
      target: '[data-tour="album-tile"]',
      view: 'home',
    },
    {
      id: 'library',
      title: 'Library',
      body: 'Every album you’ve saved in Spotify, three ways:',
      points: ['**Albums**', '**Artists**', '**Labels**'],
      target: '[role="tablist"][aria-label="Library view"]',
      view: 'library',
    },
    {
      id: 'filter',
      title: 'Filter',
      body: 'Show one at a time:',
      points: ['A **tag**', 'A **rotation** level', 'A **genre**', 'A **decade**'],
      target: '[data-tour="library-filter"]',
      view: 'library',
    },
    {
      id: 'rotation',
      title: 'Rotation',
      body: 'How often an album is in your rotation:',
      points: [
        '**Core**, **High**, **Low** or **Situational**',
        'You set it yourself; Bummer never guesses',
        'Tap the mark to change it',
      ],
      target: '[data-tour="rotation"]',
      view: 'library',
    },
    {
      id: 'tags',
      title: 'Tags',
      body: 'Your own words for albums: moods, occasions, anything.',
      points: ['Tap here to tag an album', 'Group tags into folders from the filter'],
      target: '[data-tour="tags"]',
      view: 'library',
    },
    {
      id: 'tags-tab',
      title: 'Tags tab',
      body: 'All your tags and folders in one place.',
      points: ['Pick a tag to see its albums'],
      target: '[data-tour="nav-tags"]',
      optional: true,
    },
    {
      id: 'digest',
      title: 'Digest',
      body: 'Your listening, looking back:',
      points: [
        '**Changes**: what you added to or removed from your library',
        '**History**: what you played and when',
        '**Stats**: your top albums and artists each month',
      ],
      target: '[data-tour="nav-digest"]',
      view: 'digest',
    },
  ]
  if (isMobile) {
    steps.push({
      id: 'gestures',
      title: 'Swipes',
      body: 'Anywhere in the app:',
      points: [
        '**Swipe left or right** to move between the tabs at the top of a page, like Added, Played, Related and Lost',
        '**Swipe in from the left edge** to go back',
      ],
      view: 'home',
    })
  }
  steps.push({
    id: 'settings',
    title: 'That’s it',
    body: 'Take this tour again any time:',
    points: ['**Settings**, under Help: **Take the tour**'],
    target: '[data-tour="nav-settings"]',
  })
  return steps
}
