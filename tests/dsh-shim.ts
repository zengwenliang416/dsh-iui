/**
 * The DSH runtime helpers that the Conversation assembler and DSH's Chat node
 * Definitions import from packages this repository does not install, so tests
 * can drive the real assembler and Chat rows.
 */

export function notifySubscribers(listeners: Iterable<() => void>): void {
  for (const listener of listeners) listener()
}

export function deriveTurnTokenUsage(): undefined {
  return undefined
}
