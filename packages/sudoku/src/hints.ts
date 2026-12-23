import { candidateMasks, bit } from './rules.js'
import type { LogicalStep } from './logic.js'

/**
 * Whether a revealed hint still applies to the current board.
 *
 * `originEntries` and `excluded` describe the board/candidate state in which
 * the hint was created. A hint becomes invalid when its suggested cells or
 * candidates are resolved, or when a pattern cell that was empty at creation
 * has since been filled. Unrelated moves leave it intact.
 */
export function hintStepStillApplies(
  step: LogicalStep, entries: readonly number[], diagonal: boolean,
  originEntries: readonly number[] = entries, excluded: readonly number[] = [],
) {
  if (step.patternCells?.some(index => originEntries[index] === 0 && entries[index] !== 0)) return false
  const candidates = candidateMasks(entries, diagonal).map((mask, cell) => mask & ~(excluded[cell] ?? 0))
  return step.updates.every(update => {
    if (update.filledValue) {
      if (entries[update.index] !== 0) return false
      return Boolean(candidates[update.index]! & bit(update.filledValue))
    }
    if (update.eliminatedCandidate) return Boolean(candidates[update.index]! & bit(update.eliminatedCandidate))
    return true
  })
}
