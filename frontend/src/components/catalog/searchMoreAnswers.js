// Search's More answers, kept per loader and text (#397, #491).
export const LOADER = { albums: 'albums', artists: 'artists', labels: 'labels' }
export const SEARCH_NAME = { albums: 'Album', artists: 'Artist', labels: 'Label' }

// Answers already in, per loader and text: a tab that comes back to a search
// (or opens one searched in the background) shows them at once.
const answers = new WeakMap()
const answerKey = text => text.trim().toLowerCase()
export function cachedAnswer(load, text) {
  return load ? answers.get(load)?.get(answerKey(text)) : undefined
}
// True once `kind` has an answer for `text`: a phone page beside the open
// one can show it while swiping, with no new search (#491).
export function hasMoreAnswer(more, kind, text) {
  const t = String(text ?? '').trim()
  return !!t && !!cachedAnswer(more?.[LOADER[kind]] ?? null, t)
}
export function runLoad(load, text) {
  return load(text).then(items => {
    if (!answers.has(load)) answers.set(load, new Map())
    answers.get(load).set(answerKey(text), items ?? [])
    return items ?? []
  })
}

