/** Card frame colors derived from the host theme. */

import type { ThemeDefinition } from '@deepseek-ai/dsh-client-ui-theme/client'
import type { FrameTheme } from '../catalog/protocol.ts'

/** DSH brand accent; a custom theme or an override layer puts its value in `active.tokens`. */
const BRAND_TOKEN = '--dsw-alias-brand-primary'

/**
 * The frame theme for the host's active theme. The built-in light and dark themes keep their
 * colors in stylesheets, not tokens, so cards under them keep the renderer's own accent.
 * @param active - Active host theme, or undefined in compositions without a theme service.
 * @returns The color scheme, and the brand accent when the active theme sets one.
 */
export function frameTheme(active: ThemeDefinition | undefined): FrameTheme {
  const accent = active?.tokens[BRAND_TOKEN]
  return { mode: active?.colorScheme ?? 'light', ...accent === undefined ? {} : { accent } }
}
