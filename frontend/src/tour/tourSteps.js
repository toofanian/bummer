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
      body: 'Bummer is for choosing albums on purpose, not on shuffle. Here’s what each part is for.',
      points: [
        'Tap anywhere or **Next** to go on',
        '**Skip tour** to start using the app',
      ],
      view: 'home',
    },
    {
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
    },
    {
      id: 'home',
      title: 'Home',
      body: 'Start here when you don’t know what to play.',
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
      body: 'How often you want an album in your listening. You set it; Bummer never guesses.',
      points: [
        '**Core**: your staples',
        '**High** or **Low**: how often you reach for it',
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
      points: ['Tag albums for a mood, an occasion or a person', 'Then pull them up later with **Filter**'],
      target: '[data-tour="tags"]',
      view: 'library',
    },
    {
      id: 'tags-tab',
      title: 'Tags tab',
      body: 'Where you keep your tags in order.',
      points: ['Sort them into folders', 'Pick a tag to see its albums'],
      target: '[data-tour="nav-tags"]',
      optional: true,
    },
    {
      id: 'digest',
      title: 'Digest',
      body: 'For looking back at your listening.',
      points: [
        '**Changes**: what came into and left your library',
        '**History**: what you played and when',
        '**Stats**: what you played most each month',
      ],
      target: '[data-tour="nav-digest"]',
      view: 'digest',
    },
  ]
  if (isMobile) {
    steps.push({
      id: 'gestures',
      title: 'Swipes',
      body: 'Faster than reaching for the buttons:',
      points: [
        '**Swipe left or right** to switch the tabs at the top of a page',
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
    target: '[data-tour="help"]',
    view: 'settings',
  })
  return steps
}
