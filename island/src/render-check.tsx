/** Server-side render of each block, so the host can tell the model which blocks the reader will not see. */

import { renderToString } from 'react-dom/server'
import { EMPTY_STATE } from '../../src/catalog/protocol.ts'
import type { FindUnshownBlocks } from '../../src/catalog/spec.ts'
import { BlockView, CardScope } from './block-view.tsx'
import { themeFor } from './look.ts'
import { copyFor } from './shared.tsx'

const copy = copyFor('en')
const theme = themeFor(undefined)

/**
 * Render each block alone in the card context with no reader state.
 * @param card - Validated content and its placements.
 * @returns The blocks whose rendering throws, with the error message.
 */
export const findUnshownBlocks: FindUnshownBlocks = card => card.spec.blocks.flatMap((block, index) => {
  try {
    renderToString(
      <CardScope copy={copy} theme={theme} mode="light">
        <BlockView block={block} component={card.placements[index]?.component ?? ''} index={index} state={EMPTY_STATE} update={() => {}} />
      </CardScope>,
    )
    return []
  } catch (error) {
    return [{ index, reason: error instanceof Error ? error.message : String(error) }]
  }
})
