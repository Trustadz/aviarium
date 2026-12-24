import { candidateMasks, bit } from './rules.js'
import type { LogicalStep } from './logic.js'

/**
 * Whether a revealed hint is still pending, fully applied, or obsolete.
 *
 * - `pending`: some suggested placement/elimination remains to be applied.
 * - `resolved`: the player has applied every suggested update. The game keeps
 *   an open panel until the player dismisses it; nothing is applied automatically.
 * - `invalid`: a suggested placement was contradicted, a pattern cell changed,
 *   or the hint no longer fits the board. Stale advice must not be shown.
 *
 * `originEntries` describe the board in which the hint was created. Elimination
 * targets are considered applied when the candidate is logically unavailable or
 * no longer present in that cell's notes; a partially applied elimination stays
 * pending and keeps its progression.
 */
export type HintStepProgress = 'pending' | 'resolved' | 'invalid'

export function hintStepProgress(
  step: LogicalStep, entries: readonly number[], notes: readonly number[] = [],
  diagonal: boolean, originEntries: readonly number[] = entries,
): HintStepProgress {
  const candidates = candidateMasks(entries, diagonal)
  const appliedValueTargets = new Set<number>()
  let pending = 0
  for (const update of step.updates) {
    if (update.filledValue) {
      const current = entries[update.index]
      if (current === update.filledValue) { appliedValueTargets.add(update.index); continue }
      if (current !== 0) return 'invalid'
      if (!(candidates[update.index]! & bit(update.filledValue))) return 'invalid'
      pending += 1
    } else if (update.eliminatedCandidate) {
      const mask = bit(update.eliminatedCandidate)
      const available = Boolean(candidates[update.index]! & mask)
      const shown = Boolean((notes[update.index] ?? 0) & mask)
      if (available && shown) pending += 1
    } else {
      pending += 1
    }
  }
  // A pattern cell that was empty when the hint was created must stay empty,
  // except for the hint's own placement target, which counts as applied.
  if ((step.patternCells ?? []).some(index =>
    originEntries[index] === 0 && entries[index] !== 0 && !appliedValueTargets.has(index))) return 'invalid'
  return pending ? 'pending' : 'resolved'
}

/** Convenience predicate for callers that only need an ongoing hint. */
export function hintStepStillApplies(
  step: LogicalStep, entries: readonly number[], diagonal: boolean,
  originEntries: readonly number[] = entries, notes: readonly number[] = [],
) {
  return hintStepProgress(step, entries, notes, diagonal, originEntries) === 'pending'
}
