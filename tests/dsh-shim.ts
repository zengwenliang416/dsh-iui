/**
 * The two DSH runtime helpers that `@deepseek-ai/dsh-client-ui-conversation`'s
 * Conversation assembler imports from packages this repository does not
 * install, so tests can drive the real assembler.
 */

export function notifySubscribers(listeners: Iterable<() => void>): void {
  for (const listener of listeners) listener()
}

export function assertNever(value: never): never {
  throw new Error(`unexpected value ${String(value)}`)
}
