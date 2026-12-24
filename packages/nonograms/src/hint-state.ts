import { hintStateSchema, type HintState, type NonogramSave } from './contracts.js'
import {
  hintLineDeduction, isColorPuzzle, type HintDeduction, type Mark, type PuzzleContent,
} from './puzzles.js'

export type { HintState }

/** The stage hint content that an attempt save can restore. */
export interface StoredHint {
  deduction: HintDeduction
  stage: 1 | 2 | 3
  revealed: 1 | 2 | 3
}

/** Convert an unresolved strategic hint to its game-owned save state. */
export function hintStateFrom(hint: StoredHint | undefined, open: boolean): HintState | undefined {
  if (!hint) return undefined
  const deduction: HintState['deduction'] = {
    orientation: hint.deduction.orientation,
    line: hint.deduction.line,
    indexes: [...hint.deduction.indexes],
    technique: hint.deduction.technique,
    width: hint.deduction.width,
    forced: hint.deduction.forced.map(cell => ({ index: cell.index, value: cell.value })),
    ...(hint.deduction.colors ? { colors: [...hint.deduction.colors] } : {}),
  }
  return { deduction, stage: hint.stage, revealed: hint.revealed, open }
}

/**
 * Whether a revealed deduction is still pending, fully applied, or obsolete.
 *
 * - `pending`: at least one forced square is still unmarked and the remaining
 *   forced squares are still forced from the current board.
 * - `resolved`: every forced square has been filled or marked with its forced
 *   value. The hint stays open until the player dismisses it.
 * - `invalid`: a forced square carries a different mark, or board changes make
 *   the remaining deduction obsolete. The game must not keep presenting it.
 *
 * Applying part of a deduction is never treated as invalid: before any square
 * is applied the line must reproduce the exact original technique and forced
 * set; after a partial application the remaining unmarked forced squares must
 * still be forced to the same values (the technique may narrow as expected).
 */
export type HintProgress = 'pending' | 'resolved' | 'invalid'

export function hintProgress(puzzle: PuzzleContent, board: readonly Mark[], deduction: HintDeduction): HintProgress {
  if (deduction.orientation !== 'row' && deduction.orientation !== 'column') return 'invalid'
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  if (board.length !== width * height || deduction.width !== width) return 'invalid'
  const lineCount = deduction.orientation === 'row' ? height : width
  if (!Number.isInteger(deduction.line) || deduction.line < 0 || deduction.line >= lineCount) return 'invalid'
  if (!Array.isArray(deduction.indexes) || !Array.isArray(deduction.forced) || !deduction.forced.length) return 'invalid'
  const color = isColorPuzzle(puzzle)
  if (color) {
    if (!Array.isArray(deduction.colors) || deduction.colors.length !== puzzle.colors.length ||
        deduction.colors.some((value, index) => value !== puzzle.colors[index])) return 'invalid'
  } else if (deduction.colors !== undefined) {
    return 'invalid'
  }
  // Validate the stored geometry and marks before recomputing, so a forged
  // state can never borrow a different line's result.
  const expectedIndexes = Array.from({ length: deduction.orientation === 'row' ? width : height }, (_, offset) =>
    deduction.orientation === 'row' ? deduction.line * width + offset : offset * width + deduction.line)
  if (deduction.indexes.length !== expectedIndexes.length ||
      deduction.indexes.some((index, offset) => index !== expectedIndexes[offset])) return 'invalid'
  const largestValue = color ? puzzle.colors.length + 1 : 2
  const pending: typeof deduction.forced[number][] = []
  let applied = 0
  for (const cell of deduction.forced) {
    if (!expectedIndexes.includes(cell.index)) return 'invalid'
    if (!Number.isInteger(cell.value) || cell.value < 1 || cell.value > largestValue) return 'invalid'
    const mark = board[cell.index]
    if (mark === 0) { pending.push(cell); continue }
    if (mark === cell.value) { applied += 1; continue }
    return 'invalid'
  }
  if (!pending.length) return 'resolved'

  const result = hintLineDeduction(puzzle, board, deduction.orientation, deduction.line)
  if (!result || result.kind !== 'deduction') return 'invalid'
  const current = result.deduction
  if (applied === 0) {
    // Nothing has been applied yet: unrelated changes that alter the technique
    // or forced set make the old explanation obsolete.
    return current.technique === deduction.technique &&
      current.forced.length === deduction.forced.length &&
      current.forced.every((cell, index) =>
        cell.index === deduction.forced[index].index && cell.value === deduction.forced[index].value)
      ? 'pending' : 'invalid'
  }
  // A partial application may narrow the technique, but every remaining forced
  // square must still be forced to its original value.
  return pending.every(cell => current.forced.some(forced =>
    forced.index === cell.index && forced.value === cell.value)) ? 'pending' : 'invalid'
}

/** Convenience predicate for callers that only need an ongoing hint. */
export function hintStillApplies(puzzle: PuzzleContent, board: readonly Mark[], deduction: HintDeduction): boolean {
  return hintProgress(puzzle, board, deduction) === 'pending'
}

/**
 * Rehydrate only a hint whose persisted identity still applies to the restored
 * board. Older saves have no hint state and therefore restore no hint; this
 * function never reconstructs one from counters or the current board. A
 * completed run or an invalid/incompatible hint restores no hint either.
 */
export function restoreHint(puzzle: PuzzleContent, save: NonogramSave): { hint?: StoredHint; open: boolean } {
  const state = save.hintState
  if (!state || save.completed) return { open: false }
  const parsed = hintStateSchema.safeParse(state)
  if (!parsed.success) return { open: false }
  if (save.format !== (isColorPuzzle(puzzle) ? 2 : 1)) return { open: false }
  if (save.board.length !== puzzle.rows.length * puzzle.columns.length) return { open: false }
  const { deduction, stage, revealed, open } = parsed.data
  const progress = hintProgress(puzzle, save.board, deduction)
  if (progress === 'invalid') return { open: false }
  // A resolved hint is kept only while its panel was open: the player must
  // explicitly dismiss it. A dismissed hint that was later resolved is gone, so
  // the next request can generate a new hint after any remaining cooldown.
  if (progress === 'resolved' && !open) return { open: false }
  return { hint: { deduction, stage, revealed }, open }
}
