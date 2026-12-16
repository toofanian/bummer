// Counts which components React actually re-rendered (#317), through the
// same hook React DevTools uses. It must be in place before react-dom loads,
// so import `renders` from ./installRenderCounter as a test file's first
// import. Then renders.start(), do something, renders.stop(), and read
// renders.count('LibraryView'). Memoized components that bail out don't count.

const PERFORMED_WORK = 1
// Function, class, forwardRef, memo and simple memo components.
const COMPONENT_TAGS = new Set([0, 1, 11, 14, 15])

function nameOf(fiber) {
  const type = fiber.type
  if (!type) return null
  if (typeof type === 'function') return type.displayName || type.name
  const inner = type.type ?? type.render
  if (typeof inner === 'function') return inner.displayName || inner.name
  return null
}

export function installRenderCounter() {
  const counts = new Map()
  let on = false

  // A subtree React skipped keeps its old fiber objects, flags and all; a
  // component that rendered gets a fresh (alternate) fiber. So a fiber that
  // was already in the previous commit's tree did not render in this one.
  let previous = new WeakSet()
  let seen = new WeakSet()

  function walk(fiber) {
    for (let f = fiber; f; f = f.sibling) {
      seen.add(f)
      if (on && COMPONENT_TAGS.has(f.tag) && (f.flags & PERFORMED_WORK) && !previous.has(f)) {
        const name = nameOf(f)
        if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
      }
      if (f.child) walk(f.child)
    }
  }

  globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    isDisabled: false,
    renderers: new Map(),
    inject() { return 1 },
    checkDCE() {},
    onCommitFiberRoot(_id, root) {
      seen = new WeakSet()
      walk(root.current.child)
      previous = seen
    },
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    onScheduleFiberRoot() {},
  }

  return {
    start() { counts.clear(); on = true },
    stop() { on = false },
    count(name) { return counts.get(name) ?? 0 },
    all() { return Object.fromEntries(counts) },
    total() { let n = 0; for (const v of counts.values()) n += v; return n },
  }
}
