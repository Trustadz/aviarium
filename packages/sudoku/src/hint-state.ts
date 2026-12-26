import type { LogicalStep } from './logic.js'
import type { HintState, SudokuSave } from './contracts.js'

/** The stage hint content that an attempt save can restore. */
export interface StoredHint {
  stage: 1 | 2 | 3
  revealed: 1 | 2 | 3
  step: LogicalStep
  originEntries: readonly number[]
  originExcluded: readonly number[]
}

/** Convert an unresolved strategic hint to its game-owned save state. */
export function hintStateFrom(hint: StoredHint | undefined, open: boolean): HintState | undefined {
  if (!hint) return undefined
  const originEntries = [...hint.originEntries]
  return {
    step: hint.step, stage: hint.stage, revealed: hint.revealed, open,
    // The runtime keeps exclusions sparse; persist a full mask of zeros so the
    // save never depends on a missing array index.
    originEntries, originExcluded: Array.from({ length: originEntries.length },
      (_, cell) => hint.originExcluded[cell] ?? 0),
  }
}

/**
 * Rehydrate the persisted hint. The original deduction and progression are
 * preserved regardless of later board changes, because an open panel must never
 * change under player moves and a dismissed hint is evaluated against the
 * current board only when the player presses Hint again. Older saves without
 * hint state restore no hint and never invent one; a completed, failed or
 * structurally invalid state restores no hint. Board-dependent relevance is
 * handled by `hintStepProgress` at the next hint request, not here.
 */
export function restoreHint(save: SudokuSave, _diagonal?: boolean): { hint?: StoredHint; open: boolean } {
  const state = save.hintState
  if (!state || save.completed || save.lives === 0) return { open: false }
  const size = save.board.entries.length
  const indices = [...(state.step.patternCells ?? []), ...(state.step.regionCells ?? [])]
  const invalid = state.originEntries.length !== size ||
    (state.originExcluded.length !== 0 && state.originExcluded.length !== size) ||
    state.step.updates.some(update => update.index < 0 || update.index >= size) ||
    indices.some(index => index < 0 || index >= size)
  if (invalid) return { open: false }
  return {
    hint: {
      step: state.step, stage: state.stage, revealed: state.revealed,
      originEntries: state.originEntries, originExcluded: state.originExcluded,
    },
    open: state.open,
  }
}
