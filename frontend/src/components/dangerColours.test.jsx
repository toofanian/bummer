import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SettingsRow } from './SettingsList'
import { Menu } from './library/TagMenus'

// Red text for destructive actions: red-400 reads on the dark greys but is
// faint on the light theme's #cdcdcd, so light mode uses red-700, as the
// desktop Settings buttons and Delete account already do.
const LIGHT_RED = '[@media(prefers-color-scheme:light)]:text-red-700'

describe('destructive actions in light mode', () => {
  it('Settings danger row title and icon', () => {
    render(<SettingsRow icon={<svg />} title="Delete everything" danger onClick={() => {}} />)
    expect(document.querySelector('[data-settings-title]').className).toContain(LIGHT_RED)
    expect(document.querySelector('[data-settings-icon]').className).toContain(LIGHT_RED)
  })

  it('a danger item in a tag menu', () => {
    render(<Menu label="More" onClose={() => {}} items={[{ label: 'Delete tag', danger: true, onSelect: () => {} }]} />)
    expect(screen.getByRole('menuitem', { name: 'Delete tag' }).className).toContain(LIGHT_RED)
  })
})
