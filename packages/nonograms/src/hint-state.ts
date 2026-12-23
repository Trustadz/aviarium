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
 * True while the stored line still produces the same deduction from the current
 * board. Every stored forced cell must still be unmarked and forced to the same
 * value; marking a forced cell (right or wrong), producing a conflict or
 * changing the line's technique/forced cells invalidates the hint. Marks that
 * leave this line's deduction unchanged keep it alive.
 */
export function hintStillApplies(puzzle: PuzzleContent, board: readonly Mark[], deduction: HintDeduction): boolean {
  if (deduction.orientation !== 'row' && deduction.orientation !== 'column') return false
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  if (board.length !== width * height || deduction.width !== width) return false
  const lineCount = deduction.orientation === 'row' ? height : width
  if (!Number.isInteger(deduction.line) || deduction.line < 0 || deduction.line >= lineCount) return false
  if (!Array.isArray(deduction.indexes) || !Array.isArray(deduction.forced) || !deduction.forced.length) return false
  const color = isColorPuzzle(puzzle)
  if (color) {
    if (!Array.isArray(deduction.colors) || deduction.colors.length !== puzzle.colors.length ||
        deduction.colors.some((value, index) => value !== puzzle.colors[index])) return false
  } else if (deduction.colors !== undefined) {
    return false
  }
  // Validate the stored geometry and marks before recomputing, so a forged
  // state can never borrow a different line's result.
  const expectedIndexes = Array.from({ length: deduction.orientation === 'row' ? width : height }, (_, offset) =>
    deduction.orientation === 'row' ? deduction.line * width + offset : offset * width + deduction.line)
  if (deduction.indexes.length !== expectedIndexes.length ||
      deduction.indexes.some((index, offset) => index !== expectedIndexes[offset])) return false
  const largestValue = color ? puzzle.colors.length + 1 : 2
  for (const cell of deduction.forced) {
    if (!expectedIndexes.includes(cell.index)) return false
    if (board[cell.index] !== 0) return false
    if (!Number.isInteger(cell.value) || cell.value < 1 || cell.value > largestValue) return false
  }
  const result = hintLineDeduction(puzzle, board, deduction.orientation, deduction.line)
  if (!result || result.kind !== 'deduction') return false
  const current = result.deduction
  return current.technique === deduction.technique &&
    current.forced.length === deduction.forced.length &&
    current.forced.every((cell, index) =>
      cell.index === deduction.forced[index].index && cell.value === deduction.forced[index].value)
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
  if (!hintStillApplies(puzzle, save.board, deduction)) return { open: false }
  return { hint: { deduction, stage, revealed }, open }
}
