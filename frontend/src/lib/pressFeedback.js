// iOS Safari only applies :active (the press feedback in tailwind.css, #287)
// on pages that listen for touchstart. An empty passive listener is enough.
export function enablePressFeedback(doc = document) {
  doc.addEventListener('touchstart', () => {}, { passive: true })
}
