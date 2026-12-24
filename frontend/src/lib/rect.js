/** The rect of an element, for placing a menu; zeros when there is none. */
export function rectOf(el) {
  return el?.getBoundingClientRect?.() ?? { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }
}
