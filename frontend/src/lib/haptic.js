// A light tap of haptic feedback, where the browser allows one. Android
// Chrome has navigator.vibrate. iOS Safari has no vibrate, but since iOS 18
// toggling a `<input type="checkbox" switch>` plays the system's light tick,
// so a hidden one is toggled instead. Both are best effort and silent on
// failure.
export function lightHaptic(doc = typeof document !== 'undefined' ? document : null) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(10)
      return
    }
    if (!doc?.body) return
    const label = doc.createElement('label')
    label.setAttribute('aria-hidden', 'true')
    label.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none'
    const input = doc.createElement('input')
    input.type = 'checkbox'
    input.setAttribute('switch', '')
    input.tabIndex = -1
    label.appendChild(input)
    doc.body.appendChild(label)
    label.click()
    label.remove()
  } catch {
    // No haptics here; the visual lift is enough.
  }
}
