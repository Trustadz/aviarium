/**
 * Versioned deterministic randomness for Zip. The same seed, board size and
 * difficulty must produce the same puzzle in the browser, on the server and
 * offline. Never change the algorithm without bumping the generator version.
 */
export const zipGeneratorVersion = 4

function hash(value: string) {
  let state = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    state ^= value.charCodeAt(index)
    state = Math.imul(state, 0x01000193)
  }
  return state >>> 0
}

/** Mulberry32. Stable across engines because every step is 32-bit integer math. */
export function createRandom(seed: string, version = zipGeneratorVersion) {
  let state = hash(version + '|' + seed)
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296
  }
}

export function seedHash(seed: string, version = zipGeneratorVersion) {
  return hash(version + '|' + seed).toString(16).padStart(8, '0')
}
