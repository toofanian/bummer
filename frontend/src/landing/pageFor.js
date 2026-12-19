// Which landing-domain page a path shows (#384, #382).
export function pageFor(pathname) {
  const path = pathname.replace(/\/+$/, '')
  if (path === '/privacy') return 'privacy'
  if (path === '/terms') return 'terms'
  if (path === '/releases') return 'releases'
  return 'home'
}
