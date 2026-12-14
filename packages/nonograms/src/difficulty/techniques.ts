import type { Cell } from '../puzzles.js'
import { EMPTY, FILLED, UNKNOWN, type LineAnalysis } from './line.js'
import type { TechniqueTier } from './config.js'

export interface Deduction {
  index: number
  value: 1 | 2
}

/**
 * The recognisable techniques in tiers 1-3. Each returns only sound
 * deductions; an unsound or conflicting line is reported as invalid by
 * `analyzeLine` and the solver stops before asking for deductions.
 *
 * Tier 1: full/empty lines, exact fit (including after trimming known empty
 *   ends) and count-complete lines.
 * Tier 2: clue-only packed placements and the overlap they share, plus empty
 *   cells beside a completed block of the line's largest clue.
 * Tier 3: mark-aware per-block feasible ranges (the guaranteed filled interval
 *   of each block) and cells no block can cover.
 * Tier 4: complete line-configuration consensus.
 *
 * Tier 3 is deliberately weaker than tier 4. A cell can be forced because
 * different blocks cover it in different configurations; the per-block
 * intervals do not see that case, which is why tier 4 exists.
 */
export function deduceLine(tier: TechniqueTier, clues: readonly number[], cells: readonly Cell[], analysis: LineAnalysis): Deduction[] {
  const result = new Map<number, 1 | 2>()
  const set = (index: number, value: 1 | 2) => {
    if (cells[index] === UNKNOWN) result.set(index, value)
  }
  if (!analysis.valid) return []
  const length = cells.length
  const total = clues.reduce((sum, run) => sum + run, 0)

  if (tier === 1) {
    if (clues.length === 1 && clues[0] === 0) {
      for (let cell = 0; cell < length; cell++) set(cell, 2)
      return collect(result)
    }
    // Exact fit, optionally after trimming already known empty cells at the
    // two ends of the line.
    const minimumLength = total + clues.length - 1
    let start = 0
    while (start < length && cells[start] === EMPTY) start++
    let end = length - 1
    while (end >= start && cells[end] === EMPTY) end--
    if (minimumLength === end - start + 1) {
      let cursor = start
      clues.forEach((run, index) => {
        for (let cell = cursor; cell < cursor + run; cell++) set(cell, 1)
        cursor += run
        if (index < clues.length - 1) {
          set(cursor, 2)
          cursor++
        }
      })
    }
    // Once every required filled or empty cell is already known, the rest of
    // the line is forced.
    const filled = cells.filter(cell => cell === FILLED).length
    const empty = cells.filter(cell => cell === EMPTY).length
    if (filled === total) for (let cell = 0; cell < length; cell++) set(cell, 2)
    if (empty === length - total) for (let cell = 0; cell < length; cell++) set(cell, 1)
    return collect(result)
  }

  if (tier === 2) {
    // Packed placements from the clues alone. The intersection of every block's
    // earliest and latest position is filled in every packed arrangement.
    const earliest: number[] = []
    let cursor = 0
    clues.forEach(run => {
      earliest.push(cursor)
      cursor += run + 1
    })
    let right = length
    const latest = new Array<number>(clues.length).fill(0)
    for (let block = clues.length - 1; block >= 0; block--) {
      const run = clues[block]!
      right -= run
      latest[block] = right
      right -= 1
    }
    clues.forEach((run, block) => {
      for (let cell = latest[block]!; cell <= earliest[block]! + run - 1; cell++) set(cell, 1)
    })
    // A contiguous filled run as long as the line's largest clue is complete:
    // it cannot extend, so both neighbouring unknown cells are empty.
    const largest = Math.max(...clues)
    if (largest > 0) {
      for (let cell = 0; cell < length;) {
        if (cells[cell] !== FILLED) { cell++; continue }
        const start = cell
        while (cell < length && cells[cell] === FILLED) cell++
        if (cell - start !== largest) continue
        if (start > 0) set(start - 1, 2)
        if (cell < length) set(cell, 2)
      }
    }
    return collect(result)
  }

  if (tier === 3) {
    clues.forEach((run, block) => {
      const first = analysis.minStart[block]!
      const last = analysis.maxStart[block]!
      if (!Number.isFinite(first) || !Number.isFinite(last)) return
      for (let cell = last; cell <= first + run - 1; cell++) set(cell, 1)
    })
    // A cell no block can cover even when each block is considered on its own
    // is definitely empty. This is weaker than tier 4's whole-line consensus:
    // it deliberately ignores whether the other blocks can be placed around it.
    const covered = new Array<boolean>(length).fill(false)
    clues.forEach((run, block) => {
      for (let start = 0; start + run <= length; start++) {
        if (!locallyFits(cells, start, run)) continue
        for (let cell = start; cell < start + run; cell++) covered[cell] = true
      }
    })
    for (let cell = 0; cell < length; cell++) if (!covered[cell]) set(cell, 2)
    return collect(result)
  }

  if (tier === 4) {
    for (let cell = 0; cell < length; cell++) {
      if (analysis.forcedFilled[cell]) set(cell, 1)
      else if (analysis.forcedEmpty[cell]) set(cell, 2)
    }
    return collect(result)
  }

  // Tier 5 (bounded contradiction) is a board-level technique; the solver
  // handles it separately when it is enabled.
  return []
}

function collect(result: Map<number, 1 | 2>) {
  return [...result.entries()].sort(([left], [right]) => left - right)
    .map(([index, value]) => ({ index, value }))
}

/** A block placement checked against the line's marks, ignoring other blocks. */
function locallyFits(cells: readonly Cell[], start: number, run: number) {
  if (start < 0 || start + run > cells.length) return false
  for (let cell = start; cell < start + run; cell++) if (cells[cell] === EMPTY) return false
  if (start > 0 && cells[start - 1] === FILLED) return false
  if (start + run < cells.length && cells[start + run] === FILLED) return false
  return true
}
