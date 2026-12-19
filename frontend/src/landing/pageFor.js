// Which landing-domain page a path shows (#384).
export function pageFor(pathname) {
  const path = pathname.replace(/\/+$/, '')
  if (path === '/privacy') return 'privacy'
  if (path === '/terms') return 'terms'
  return 'home'
}
