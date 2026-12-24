// The first-time walkthrough (#355): a guided tour on the real app. Each step
// dims the screen around one part of it (the spotlight). The card with the
// text and buttons stays in one place at one size; only the spotlight moves
// (#391). A tap anywhere, or Next, goes on; Skip ends it at any step.
// Steps come from tourSteps.js; the app opens each step's tab (onShowStep).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { findTargetRect, fixedCardPlace, overlaps, spotlightBox } from './tourLayout'

// Button names in a step's text are written **Next**: set in bold, in the
// card's main text colour, so they read as the buttons they name.
function withButtonNames(text) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 ? <strong key={i} className="font-semibold text-text">{part}</strong> : part)
}

// What a card shows for one step: used for the card itself and, hidden, to
// find the tallest step so the card keeps that one height throughout.
function CardText({ step, count }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-sans text-[17px] font-semibold normal-case tracking-normal text-text">{step.title}</h2>
        <span className="text-[12px] text-text-dim whitespace-nowrap">{count}</span>
      </div>
      <div className="text-[15px] leading-snug text-text-dim flex flex-col gap-1.5">
        {step.body && <p>{withButtonNames(step.body)}</p>}
        {step.points?.length > 0 && (
          <ul className="list-disc pl-5 flex flex-col gap-1 marker:text-accent">
            {step.points.map(point => <li key={point}>{withButtonNames(point)}</li>)}
          </ul>
        )}
      </div>
    </>
  )
}

const CARD_CLASS = 'bg-surface text-text border border-border rounded-2xl p-4 flex flex-col gap-2'
const BUTTON_ROW_HEIGHT = 48 // pt-2 + the 40px buttons

export default function Tour({ steps: allSteps, onClose, onShowStep }) {
  // Optional steps whose part of the app isn't there are left out up front,
  // so the count stays right.
  const steps = useMemo(
    () => allSteps.filter(s => !s.optional || (s.target && document.querySelector(s.target))),
    [allSteps],
  )
  const [index, setIndex] = useState(0)
  const step = steps[index]
  const last = index === steps.length - 1
  const [rect, setRect] = useState(null)
  const [cardHeight, setCardHeight] = useState(240)
  const [measuredWidth, setMeasuredWidth] = useState(null)
  const measureRef = useRef(null)
  const [view, setView] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))
  const cardRef = useRef(null)
  const nextRef = useRef(null)

  const next = useCallback(() => {
    if (last) onClose()
    else setIndex(i => i + 1)
  }, [last, onClose])
  const back = useCallback(() => setIndex(i => Math.max(0, i - 1)), [])

  // Open the step's tab.
  useEffect(() => {
    if (step) onShowStep?.(step)
  }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  // The card's one height: the tallest step at this screen width.
  const cardWidth = fixedCardPlace(view, 0).width
  useLayoutEffect(() => {
    const boxes = [...(measureRef.current?.children ?? [])]
    const tallest = Math.max(0, ...boxes.map(el => el.offsetHeight))
    if (tallest > 0) setCardHeight(tallest + BUTTON_ROW_HEIGHT)
    // The hidden copies come out of the page once measured.
    setMeasuredWidth(cardWidth)
  }, [steps, cardWidth])
  const place = fixedCardPlace(view, cardHeight)

  // Find the target, again as the tab opens and settles, and on resize. A
  // target under the card, or a step marked `scroll` (low on its page, where
  // the phone's mini player covers it), is scrolled up to the top first.
  useEffect(() => {
    if (!step) return
    let scrolled = false
    const measure = () => {
      const size = { width: window.innerWidth, height: window.innerHeight }
      setView(size)
      let found = findTargetRect(step.target, step.union)
      if (found && !scrolled && (step.scroll || overlaps(found, fixedCardPlace(size, cardHeight)))) {
        const el = [...document.querySelectorAll(step.target)].find(e => e.getBoundingClientRect().height > 0)
        if (el) {
          scrolled = true
          el.scrollIntoView({ block: 'start', behavior: 'instant' })
          found = findTargetRect(step.target, step.union)
        }
      }
      setRect(found)
    }
    const frame = requestAnimationFrame(measure)
    const timers = [60, 200, 500].map(ms => setTimeout(measure, ms))
    window.addEventListener('resize', measure)
    return () => {
      cancelAnimationFrame(frame)
      timers.forEach(clearTimeout)
      window.removeEventListener('resize', measure)
    }
  }, [step, cardHeight])

  useEffect(() => {
    nextRef.current?.focus({ preventScroll: true })
  }, [index])

  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') next()
      else if (e.key === 'ArrowLeft') back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, back, onClose])

  if (!step) return null

  const shown = step.target ? rect : null
  const spot = shown ? spotlightBox(shown, view) : { left: view.width / 2, top: view.height / 2, width: 0, height: 0 }
  const move = 'transition-[left,top,width,height,opacity] duration-300 ease-out motion-reduce:transition-none'

  return createPortal(
    <div className="fixed inset-0 z-[900]" data-tour-overlay>
      <div
        aria-hidden="true"
        className={`absolute rounded-[10px] pointer-events-none ${move}`}
        style={{
          ...spot,
          boxShadow: `0 0 0 200vmax rgb(0 0 0 / 0.62)${shown ? ', 0 0 0 2px var(--color-accent)' : ''}`,
        }}
      />
      <div data-testid="tour-backdrop" className="absolute inset-0" onClick={next} />
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className={`absolute ${CARD_CLASS} shadow-[0_12px_40px_rgba(0,0,0,0.45)]`}
        style={place}
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="tour-title" className="font-sans text-[17px] font-semibold normal-case tracking-normal text-text">{step.title}</h2>
          <span className="text-[12px] text-text-dim whitespace-nowrap">{index + 1} of {steps.length}</span>
        </div>
        <div id="tour-body" className="flex-1 min-h-0 text-[15px] leading-snug text-text-dim flex flex-col gap-1.5">
          {step.body && <p>{withButtonNames(step.body)}</p>}
          {step.points?.length > 0 && (
            <ul className="list-disc pl-5 flex flex-col gap-1 marker:text-accent">
              {step.points.map(point => <li key={point}>{withButtonNames(point)}</li>)}
            </ul>
          )}
        </div>
        <div className="flex items-center gap-2 pt-2 flex-shrink-0">
          {!last && (
            <button
              type="button"
              onClick={onClose}
              className="tap-target h-9 px-1 bg-transparent border-none rounded-none text-[14px] text-text-dim hover:bg-transparent hover:text-text"
            >
              Skip tour
            </button>
          )}
          <div className="flex-1" />
          {index > 0 && (
            <button
              type="button"
              onClick={back}
              className="h-10 px-4 rounded-lg border-none bg-surface-2 text-text hover:bg-selected text-[15px] font-semibold"
            >
              Back
            </button>
          )}
          <button
            ref={nextRef}
            type="button"
            onClick={next}
            className="h-10 px-5 rounded-lg border-none bg-accent text-on-accent hover:bg-accent hover:opacity-90 text-[15px] font-semibold"
          >
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
      {measuredWidth !== cardWidth && <div ref={measureRef} aria-hidden="true" className="absolute left-0 top-0 invisible pointer-events-none" style={{ width: cardWidth }}>
        {steps.map(s => (
          <div key={s.id} className={CARD_CLASS}>
            <CardText step={s} count={`${steps.length} of ${steps.length}`} />
          </div>
        ))}
      </div>}
    </div>,
    document.body,
  )
}
