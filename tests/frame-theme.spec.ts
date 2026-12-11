import { describe, expect, it } from 'vitest'
import { frameTheme } from '../src/client/frame-theme.ts'

describe('card frame theme', () => {
  it('passes the host brand accent and color scheme to the card', () => {
    expect(frameTheme({ id: 'ocean', colorScheme: 'dark', tokens: { '--dsw-alias-brand-primary': '#0a7cff' } })).toEqual({ mode: 'dark', accent: '#0a7cff' })
    expect(frameTheme({ id: 'light', colorScheme: 'light', tokens: {} })).toEqual({ mode: 'light' })
    expect(frameTheme(undefined)).toEqual({ mode: 'light' })
  })
})
