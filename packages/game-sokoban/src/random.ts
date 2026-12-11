/**
 * Versioned deterministic randomness for Sokoban. The same seed, difficulty
 * option and generator version must produce the exact same board in the
 * browser, on the server and offline. Never change the algorithm without
 * bumping the generator version.
 */
export const sokobanGeneratorVersion = 1

function hash(value: string) {
  let state = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    state ^= value.charCodeAt(index)
    state = Math.imul(state, 0x01000193)
  }
  return state >>> 0
}

/** Mulberry32. Stable across engines because every step is 32-bit integer math. */
export function createRandom(seed: string, version = sokobanGeneratorVersion) {
  let state = hash(version + '|' + seed)
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296
  }
}

export function seedHash(seed: string, version = sokobanGeneratorVersion) {
  return hash(version + '|' + seed).toString(16).padStart(8, '0')
}

export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    ;[result[index], result[swap]] = [result[swap]!, result[index]!]
  }
  return result
}
