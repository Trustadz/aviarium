import type { LogicalStep } from './logic.js'
import type { HintState, SudokuSave } from './contracts.js'
import { hintStepProgress } from './hints.js'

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
 * Rehydrate only a hint whose persisted identity still applies to the restored
 * board. Older saves have no hint state and therefore restore no hint; this
 * function never reconstructs one from counters or the current board.
 */
export function restoreHint(save: SudokuSave, diagonal: boolean): { hint?: StoredHint; open: boolean } {
  const state = save.hintState
  if (!state || save.completed || save.lives === 0) return { open: false }
  const size = save.board.entries.length
  const indices = [...(state.step.patternCells ?? []), ...(state.step.regionCells ?? [])]
  const invalid = state.originEntries.length !== size ||
    (state.originExcluded.length !== 0 && state.originExcluded.length !== size) ||
    state.step.updates.some(update => update.index < 0 || update.index >= size) ||
    indices.some(index => index < 0 || index >= size)
  if (invalid) return { open: false }
  const progress = hintStepProgress(
    state.step, save.board.entries, save.board.notes, diagonal, state.originEntries)
  if (progress === 'invalid') return { open: false }
  // Resolved hints stay open only while the panel was open; once dismissed they
  // are gone and the next request may generate a new hint after the cooldown.
  if (progress === 'resolved' && !state.open) return { open: false }
  return {
    hint: {
      step: state.step, stage: state.stage, revealed: state.revealed,
      originEntries: state.originEntries, originExcluded: state.originExcluded,
    },
    open: state.open,
  }
}
