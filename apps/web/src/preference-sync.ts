import type { ProfilePreferences } from './storage.js'

/** Compare preference values by value; IndexedDB clones nested objects on read. */
export function samePreferenceValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false
  if (Array.isArray(left) || Array.isArray(right))
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length &&
      left.every((value, index) => samePreferenceValue(value, right[index]))
  const a = left as Record<string, unknown>
  const b = right as Record<string, unknown>
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && samePreferenceValue(a[key], b[key]))
}

/**
 * Drop the values the server accepted from the local pending patch, keeping
 * newer edits and keys that were not sent. A structural clone of a nested
 * preference such as `gameSettings` must clear just like a primitive; checking
 * object identity would leave it pending and resend it forever.
 */
export function clearSentPreferences(
  pending: Partial<ProfilePreferences>, sent: Partial<ProfilePreferences>,
): Partial<ProfilePreferences> {
  const remaining = { ...pending }
  for (const key of Object.keys(sent) as (keyof ProfilePreferences)[]) {
    if (Object.hasOwn(remaining, key) && samePreferenceValue(remaining[key], sent[key])) delete remaining[key]
  }
  return remaining
}
