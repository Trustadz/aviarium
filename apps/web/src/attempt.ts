import type { GameAttempt } from '../../../packages/game-sdk/src/progress.js'

const unwatched = new Set(['elapsedMs', 'completedAt'])

/**
 * A fresh level still writes time checkpoints. Only a real game-owned state
 * change should create a saved attempt. The runtime decides when a save is
 * meaningful; the platform ignores only the two attempt fields it owns.
 */
export function isUntouched(initial: GameAttempt, next: GameAttempt) {
  const comparable = (attempt: GameAttempt) => JSON.stringify(Object.fromEntries(
    Object.entries(attempt).filter(([key]) => !unwatched.has(key)),
  ))
  return comparable(initial) === comparable(next)
}

/**
 * Compare two saves by value. A sync can return the same save with a higher
 * revision and a different key order, so key order must not count as a change.
 */
export function sameAttemptData(left: GameAttempt, right: GameAttempt) {
  return stableJson(left) === stableJson(right)
}

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item
    const record = item as Record<string, unknown>
    return Object.fromEntries(Object.keys(record).sort().map(key => [key, record[key]]))
  })
}
