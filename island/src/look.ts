/** The card look as an Astryx theme: DeepSeek Harness fonts, ink, and hairlines, with DeepSeek blue as the accent. */

import { defineTheme, type TokenValue } from '@astryxdesign/core/theme'
import type { FrameTheme } from '../../src/catalog/protocol.ts'

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Helvetica, Arial, sans-serif"
const CODE_FONT = "'SF Mono', 'JetBrains Mono', 'Fira Code', Consolas, 'Liberation Mono', Menlo, Courier, 'PingFang SC', 'Microsoft YaHei', monospace"
const WHITE = 'rgb(255,255,255)'
const DARK_RAISED = 'rgb(44,44,46)'
const INK: TokenValue = ['rgb(15,17,21)', 'rgb(249,250,251)']
const MUTED_INK: TokenValue = ['rgb(97,102,107)', 'rgb(190,195,201)']
const CARD: TokenValue = [WHITE, 'rgb(35,35,36)']

/**
 * The renderer theme for a host frame theme.
 * @param frame - Host colors, or undefined for the renderer's own theme.
 * @returns The Astryx theme, with the host accent in place of DeepSeek blue when there is one.
 */
export function themeFor(frame: FrameTheme | undefined) {
  const accent: [string, string] = frame?.accent === undefined ? ['rgb(65,118,230)', 'rgb(86,134,254)'] : [frame.accent, frame.accent]
  const accentBehindText = frame?.accent === undefined ? 'light-dark(rgb(58,106,207), rgb(69,107,203))' : frame.accent
  return defineTheme({
    name: 'dsh',
    tokens: {
      '--font-family-body': FONT,
      '--font-family-heading': FONT,
      '--font-family-code': CODE_FONT,
      '--text-body-leading': '1.5714',
      '--text-label-leading': '1.5714',
      '--color-accent': accent,
      '--color-on-accent': WHITE,
      '--color-accent-muted': [`color-mix(in srgb, ${accent[0]} 7%, transparent)`, `color-mix(in srgb, ${accent[1]} 13%, transparent)`],
      '--color-text-primary': INK,
      '--color-text-secondary': MUTED_INK,
      '--color-text-accent': INK,
      '--color-text-success': ['rgb(21,128,61)', 'rgb(78,209,126)'],
      '--color-text-warning': ['rgb(161,98,7)', 'rgb(240,180,80)'],
      '--color-text-error': ['rgb(200,30,30)', 'rgb(242,110,110)'],
      '--color-icon-primary': INK,
      '--color-icon-secondary': MUTED_INK,
      '--color-border': ['rgba(0,0,0,0.1)', 'rgba(255,255,255,0.12)'],
      '--color-border-emphasized': ['rgba(0,0,0,0.22)', 'rgba(255,255,255,0.28)'],
      '--color-background-card': CARD,
      '--color-background-surface': CARD,
      '--color-background-body': CARD,
      '--color-background-popover': [WHITE, DARK_RAISED],
      '--color-background-muted': ['rgb(246,247,249)', DARK_RAISED],
      '--color-track': ['rgba(0,0,0,0.08)', 'rgba(255,255,255,0.14)'],
      '--color-data-categorical-purple': ['#6B1EFD', '#9081FF'],
      '--focus-outline-color': accent,
      '--radius-container': '10px',
    },
    components: {
      button: {
        'variant:primary': { backgroundColor: 'var(--color-text-primary)', color: 'var(--color-background-card)' },
      },
      'segmented-control': {
        base: { backgroundColor: 'var(--color-background-muted)' },
      },
      'segmented-control-item': {
        base: { whiteSpace: 'normal', height: 'auto', alignSelf: 'stretch', paddingBlock: '5px' },
        'selected:selected': { boxShadow: 'inset 0 0 0 1.5px var(--color-accent)' },
      },
      'step-label': {
        base: { whiteSpace: 'normal', overflow: 'visible', textOverflow: 'clip' },
      },
      calendar: {
        base: { padding: '0' },
      },
      'calendar-day': {
        'selected:selected': { '--color-accent': accentBehindText },
      },
    },
  })
}
