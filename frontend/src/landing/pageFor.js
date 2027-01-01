// Which landing-domain page a path shows (#384, #382, #508).
export function pageFor(pathname) {
  const path = pathname.replace(/\/+$/, '')
  if (path === '/privacy') return 'privacy'
  if (path === '/terms') return 'terms'
  if (path === '/releases') return 'releases'
  if (path === '/health') return 'health'
  return 'home'
}
