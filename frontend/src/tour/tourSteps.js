// The first-time walkthrough's steps (#355), in order. Each one points at a
// part of the real app (`target`, a CSS selector; the first one on screen is
// used, or with `union` all of them together) and names the tab it lives on
// (`view`), which the tour opens before showing the step. A step with no
// target is a card in the middle of the screen. An `optional` step is left out
// when its part of the app isn't there.

export function tourSteps({ isMobile }) {
  const steps = [
    {
      id: 'welcome',
      title: 'Welcome to Bummer',
      body: 'A quick look around your library. Tap anywhere or Next to go on, or Skip to start using the app.',
      view: 'home',
    },
    {
      id: 'home',
      title: 'Home',
      body: 'Four rows of your albums. Added: what you saved most recently. Played: what you played lately. Related: more from the artists you’ve been playing. Lost: albums you haven’t played in two months.',
      target: '[data-tour="home-rows"]',
      union: true,
      view: 'home',
    },
    {
      id: 'album',
      title: 'Albums',
      body: isMobile
        ? 'Tap a cover to open the album. Press and hold it for a menu: play, rotation, tags, artist and label.'
        : 'Click a cover to open the album. Right-click it for a menu: play, rotation, tags, artist and label.',
      target: '[data-tour="album-tile"]',
      view: 'home',
    },
    {
      id: 'library',
      title: 'Library',
      body: 'Every album you’ve saved in Spotify. Browse it by Albums, Artists or Labels.',
      target: '[role="tablist"][aria-label="Library view"]',
      view: 'library',
    },
    {
      id: 'filter',
      title: 'Filter',
      body: 'Show one tag, rotation level, genre or decade at a time.',
      target: '[data-tour="library-filter"]',
      view: 'library',
    },
    {
      id: 'rotation',
      title: 'Rotation',
      body: 'How often an album is in your rotation: Core, High, Low or Situational. You set it yourself; Bummer never guesses. Tap the mark to change it.',
      target: '[data-tour="rotation"]',
      view: 'library',
    },
    {
      id: 'tags',
      title: 'Tags',
      body: 'Your own words for albums: moods, occasions, anything. Tap here to tag an album. Group tags into folders from the filter.',
      target: '[data-tour="tags"]',
      view: 'library',
    },
    {
      id: 'tags-tab',
      title: 'Tags tab',
      body: 'All your tags and folders in one place. Pick a tag to see its albums.',
      target: '[data-tour="nav-tags"]',
      optional: true,
    },
    {
      id: 'digest',
      title: 'Digest',
      body: 'What changed in your library, what you played and when, and your top albums and artists each month.',
      target: '[data-tour="nav-digest"]',
      view: 'digest',
    },
    {
      id: 'player',
      title: 'Playback',
      body: isMobile
        ? 'Albums play in Spotify on your phone or computer. Tap the bar for the full player, swipe it sideways to skip, and use the speaker button to pick where it plays.'
        : 'Albums play in Spotify on your phone or computer. Use the speaker button to pick where it plays.',
      target: '[data-tour="player"]',
      view: 'home',
    },
  ]
  if (isMobile) {
    steps.push({
      id: 'gestures',
      title: 'Swipes',
      body: 'Swipe left or right to move between Added, Played, Related and Lost, and the other tabs at the top of a page. Swipe in from the left edge to go back.',
      view: 'home',
    })
  }
  steps.push({
    id: 'settings',
    title: 'That’s it',
    body: 'You can take this tour again from Settings.',
    target: '[data-tour="nav-settings"]',
  })
  return steps
}
