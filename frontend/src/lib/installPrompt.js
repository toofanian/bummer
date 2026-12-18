import { useSyncExternalStore } from 'react'

// The browser's own "install this app" prompt (#373). Chrome and Edge fire
// `beforeinstallprompt` once, early in the page's life, so it is caught at
// startup (main.jsx) and kept until Settings offers an Install button. Other
// browsers never fire it, and then Settings shows no install row on desktop.

let deferred = null
let listening = false
const subscribers = new Set()

function notify() {
  for (const fn of subscribers) fn()
}

function onBeforeInstall(e) {
  e.preventDefault()
  deferred = e
  notify()
}

function onInstalled() {
  deferred = null
  notify()
}

export function listenForInstallPrompt() {
  if (listening || typeof window === 'undefined') return
  listening = true
  window.addEventListener('beforeinstallprompt', onBeforeInstall)
  window.addEventListener('appinstalled', onInstalled)
}

function subscribe(fn) {
  subscribers.add(fn)
  return () => subscribers.delete(fn)
}

async function install() {
  const e = deferred
  if (!e) return
  // A prompt can only be shown once.
  deferred = null
  notify()
  await e.prompt()
}

export function useInstallPrompt() {
  const available = useSyncExternalStore(subscribe, () => deferred !== null)
  return { available, install }
}

export function resetInstallPromptForTests() {
  if (listening) {
    window.removeEventListener('beforeinstallprompt', onBeforeInstall)
    window.removeEventListener('appinstalled', onInstalled)
  }
  listening = false
  deferred = null
}
