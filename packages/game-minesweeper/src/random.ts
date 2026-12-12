/**
 * Versioned deterministic randomness for Minesweeper. The same seed,
 * difficulty and generator version produce the same mine layout on the
 * browser, the server and offline. Never change the algorithm without
 * bumping the generator version; old seeds must keep reproducing old boards.
 */
export const minesweeperGeneratorVersion = 3

function hash(value: string) {
  let state = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    state ^= value.charCodeAt(index)
    state = Math.imul(state, 0x01000193)
  }
  return state >>> 0
}

/** Mulberry32 over a salted seed. Stable across engines (32-bit integer math). */
export function createRandom(seed: string, version = minesweeperGeneratorVersion, salt = '') {
  let state = hash(version + '|' + salt + '|' + seed)
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296
  }
}

export function seedHash(seed: string, version = minesweeperGeneratorVersion, salt = '') {
  return hash(version + '|' + salt + '|' + seed).toString(16).padStart(8, '0')
}
