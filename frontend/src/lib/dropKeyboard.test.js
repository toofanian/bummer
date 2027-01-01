import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fireEvent } from '@testing-library/react'
import { enableKeyboardDrop } from './dropKeyboard'

function touch(el, type, x, y) {
  fireEvent[type](el, { touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] })
}

function drag(el, dy = 40) {
  touch(el, 'touchStart', 100, 200)
  touch(el, 'touchMove', 100, 200 - dy / 2)
  touch(el, 'touchMove', 100, 200 - dy)
  touch(el, 'touchEnd', 100, 200 - dy)
}

describe('enableKeyboardDrop (#557)', () => {
  let stop
  let input
  let list
  beforeEach(() => {
    document.body.innerHTML = '<div><input id="f" type="text" /><textarea id="t"></textarea><ul id="l"><li>a</li></ul></div>'
    input = document.getElementById('f')
    list = document.getElementById('l')
    stop = enableKeyboardDrop(document)
  })
  afterEach(() => {
    stop()
    document.body.innerHTML = ''
  })

  it('a finger scroll anywhere puts the keyboard away and keeps the text', () => {
    input.focus()
    input.value = 'quar'
    drag(list)
    expect(input).not.toHaveFocus()
    expect(input.value).toBe('quar')
  })

  it('works for a textarea too', () => {
    const area = document.getElementById('t')
    area.focus()
    drag(list)
    expect(area).not.toHaveFocus()
  })

  it('a tap that barely moves keeps the keyboard', () => {
    input.focus()
    drag(list, 4)
    expect(input).toHaveFocus()
  })

  it('a drag that starts on the field itself keeps the keyboard', () => {
    input.focus()
    drag(input)
    expect(input).toHaveFocus()
  })

  it('a sideways swipe also puts it away', () => {
    input.focus()
    touch(list, 'touchStart', 100, 200)
    touch(list, 'touchMove', 140, 200)
    expect(input).not.toHaveFocus()
  })

  it('leaves buttons and checkboxes alone, and stops when turned off', () => {
    document.body.insertAdjacentHTML('beforeend', '<input id="c" type="checkbox" />')
    const box = document.getElementById('c')
    box.focus()
    drag(list)
    expect(box).toHaveFocus()
    stop()
    input.focus()
    drag(list)
    expect(input).toHaveFocus()
    stop = () => {}
  })
})
