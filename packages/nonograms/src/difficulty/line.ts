import type { Cell } from '../puzzles.js'

/**
 * The player board uses 0 for unknown, 1 for filled and 2 for marked empty.
 * The difficulty research writes the same three states as -1, 1 and 0; this
 * module keeps the board's existing representation so the grader can share
 * puzzle content with the player without a conversion layer.
 */
export const UNKNOWN: Cell = 0
export const FILLED: Cell = 1
export const EMPTY: Cell = 2

export interface LineAnalysis {
  /** False when the marks and clues have no common configuration. */
  valid: boolean
  /** Cells filled in every configuration. */
  forcedFilled: boolean[]
  /** Cells empty in every configuration. */
  forcedEmpty: boolean[]
  /** Cells filled in at least one configuration. */
  possibleFilled: boolean[]
  /** Earliest feasible start of each clue block (empty when invalid). */
  minStart: number[]
  /** Latest feasible start of each clue block (empty when invalid). */
  maxStart: number[]
}

function booleans(length: number, value: boolean) {
  return Array<boolean>(length).fill(value)
}

function invalidLine(length: number, blocks: number): LineAnalysis {
  return {
    valid: false,
    forcedFilled: booleans(length, false),
    forcedEmpty: booleans(length, false),
    possibleFilled: booleans(length, false),
    minStart: Array<number>(blocks).fill(0),
    maxStart: Array<number>(blocks).fill(0),
  }
}

/** True when the clues can describe a line of this length at all. */
export function cluesFitLength(clues: readonly number[], length: number) {
  if (!clues.length) return false
  if (clues.length === 1 && clues[0] === 0) return true
  if (!clues.every(run => Number.isInteger(run) && run > 0)) return false
  return clues.reduce((sum, run) => sum + run, clues.length - 1) <= length
}

/**
 * Exact single-line analysis.
 *
 * The solver is a placement DAG over "clue block j starts at s". A forward pass
 * keeps every block placement that can follow a consistent prefix; a backward
 * pass keeps every placement that can precede a consistent suffix. A placement
 * of block j at s is realisable when both passes accept it. On top of that the
 * forward/backward reachability gives the earliest and latest realisable start
 * of every block, the cells every configuration fills, and the cells no
 * configuration fills.
 *
 * Every rule here is a mathematical consequence of the clues and the known
 * cells. The solver never consults a stored solution.
 */
export function analyzeLine(clues: readonly number[], cells: readonly Cell[]): LineAnalysis {
  const length = cells.length
  const blocks = clues.length
  const emptyClues = blocks === 0 || (blocks === 1 && clues[0] === 0)
  if (!cluesFitLength(clues, length)) return invalidLine(length, blocks)

  const prefix = new Array<number>(length + 1).fill(0)
  for (let cell = 0; cell < length; cell++)
    prefix[cell + 1] = prefix[cell] + (cells[cell] === FILLED ? 1 : 0)
  const filledIn = (from: number, to: number) => prefix[to] - prefix[from] > 0

  if (emptyClues) {
    if (prefix[length] > 0) return invalidLine(length, blocks)
    return {
      valid: true,
      forcedFilled: booleans(length, false),
      forcedEmpty: booleans(length, true),
      possibleFilled: booleans(length, false),
      minStart: [],
      maxStart: [],
    }
  }

  const fits = (block: number, start: number) => {
    const run = clues[block]!
    if (start < 0 || start + run > length) return false
    for (let cell = start; cell < start + run; cell++) if (cells[cell] === EMPTY) return false
    if (start > 0 && cells[start - 1] === FILLED) return false
    if (start + run < length && cells[start + run] === FILLED) return false
    return true
  }

  // before[block][start]: blocks 0..block can start at `start`, all filled
  // cells before `start` are covered by those blocks, and every separator is
  // respected.
  const before = clues.map(() => booleans(length, false))
  for (let start = 0; start < length; start++) {
    if (!fits(0, start)) continue
    if (prefix[start] !== 0) continue
    before[0]![start] = true
  }
  for (let block = 1; block < blocks; block++) {
    const previousRun = clues[block - 1]!
    for (let start = 0; start < length; start++) {
      if (!fits(block, start)) continue
      for (let previous = 0; previous + previousRun <= start; previous++) {
        if (!before[block - 1]![previous]) continue
        const previousEnd = previous + previousRun
        if (start < previousEnd + 1) continue
        if (filledIn(previousEnd, start)) continue
        before[block]![start] = true
        break
      }
    }
  }

  // after[block][start]: blocks block..end can be placed from `start`, all
  // filled cells at or after `start` are covered, separators respected.
  const after = clues.map(() => booleans(length, false))
  for (let start = 0; start < length; start++) {
    if (!fits(blocks - 1, start)) continue
    const end = start + clues[blocks - 1]!
    if (filledIn(end, length)) continue
    after[blocks - 1]![start] = true
  }
  for (let block = blocks - 2; block >= 0; block--) {
    const run = clues[block]!
    for (let start = 0; start < length; start++) {
      if (!fits(block, start)) continue
      const end = start + run
      for (let next = end + 1; next < length; next++) {
        if (!after[block + 1]![next]) continue
        if (filledIn(end, next)) continue
        after[block]![start] = true
        break
      }
    }
  }

  const minStart = Array<number>(blocks).fill(Infinity)
  const maxStart = Array<number>(blocks).fill(-Infinity)
  const possibleFilled = booleans(length, false)
  let realisable = false
  for (let block = 0; block < blocks; block++) {
    for (let start = 0; start < length; start++) {
      if (!before[block]![start] || !after[block]![start]) continue
      realisable = true
      minStart[block] = Math.min(minStart[block]!, start)
      maxStart[block] = Math.max(maxStart[block]!, start)
      const run = clues[block]!
      for (let cell = start; cell < start + run; cell++) possibleFilled[cell] = true
    }
  }
  if (!realisable) return invalidLine(length, blocks)

  // Ends reachable by a consistent prefix of the first j blocks, where every
  // filled cell up to the end is covered. -1 is the empty prefix.
  const prefixEnds: Set<number>[] = Array.from({ length: blocks + 1 }, () => new Set<number>())
  prefixEnds[0]!.add(-1)
  for (let block = 1; block <= blocks; block++) {
    const run = clues[block - 1]!
    for (const previousEnd of prefixEnds[block - 1]!) {
      const from = previousEnd < 0 ? 0 : previousEnd + 2
      for (let start = from; start + run <= length; start++) {
        if (!fits(block - 1, start)) continue
        if (prefix[start] - prefix[previousEnd + 1] !== 0) continue
        prefixEnds[block]!.add(start + run - 1)
      }
    }
  }

  // Starts reachable by a consistent suffix of blocks j..end.
  const suffixStarts: Set<number>[] = Array.from({ length: blocks + 1 }, () => new Set<number>())
  suffixStarts[blocks]!.add(length)
  for (let block = blocks - 1; block >= 0; block--)
    for (let start = 0; start < length; start++)
      if (after[block]![start]) suffixStarts[block]!.add(start)

  // A cell is allowed to be empty when some prefix ends before it, some suffix
  // starts after it, and the gap between them contains no filled mark.
  const possibleEmpty = booleans(length, false)
  for (let block = 0; block <= blocks; block++) {
    for (const end of prefixEnds[block]!) {
      for (const start of suffixStarts[block]!) {
        if (start < end + 2) continue
        if (prefix[start] - prefix[end + 1] !== 0) continue
        for (let cell = end + 1; cell < start; cell++) possibleEmpty[cell] = true
      }
    }
  }

  const forcedFilled = possibleEmpty.map((canBeEmpty, cell) => !canBeEmpty && possibleFilled[cell] === true)
  const forcedEmpty = possibleFilled.map(fillable => !fillable)
  return { valid: true, forcedFilled, forcedEmpty, possibleFilled, minStart, maxStart }
}
