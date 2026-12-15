import { useEffect, useState } from 'react'

function currentlyOnline() {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

// True while the browser thinks it has a network connection.
export function useOnlineStatus() {
  const [online, setOnline] = useState(currentlyOnline)
  useEffect(() => {
    const update = () => setOnline(currentlyOnline())
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}
