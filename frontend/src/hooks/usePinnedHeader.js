import { useEffect, useState } from 'react'

// True once `marker` (an element in the big header) has reached the top of
// the scroll pane. Both are refs; the check runs on the pane's scroll.
export default function usePinnedHeader(paneRef, markerRef) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const pane = paneRef.current
    if (!pane) return
    function check() {
      const marker = markerRef.current
      if (!marker) return
      setShown(pane.scrollTop > 0 && marker.getBoundingClientRect().top <= pane.getBoundingClientRect().top)
    }
    pane.addEventListener('scroll', check, { passive: true })
    return () => pane.removeEventListener('scroll', check)
  }, [paneRef, markerRef])
  return shown
}
