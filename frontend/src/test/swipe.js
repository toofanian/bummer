import { fireEvent } from '@testing-library/react'

// A swipe on a paged TabStack (#326) as jsdom can show it: the pager comes to
// rest on page `index` (the browser's own scroll-snap does this on a phone).
// el: any element inside the stack. Width is faked as 400px.
export function swipeToPage(el, index, width = 400) {
  const stack = el.closest('[data-tab]').parentElement
  Object.defineProperty(stack, 'clientWidth', { configurable: true, value: width })
  stack.scrollLeft = index * width
  fireEvent.scroll(stack)
  fireEvent(stack, new Event('scrollend'))
}
