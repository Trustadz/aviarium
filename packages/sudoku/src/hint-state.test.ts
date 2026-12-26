import assert from 'node:assert/strict'
import test from 'node:test'
import { TACTIC_ID, type TacticId } from 'sudoku-core'
import { saveSchema, type HintState, type SudokuSave } from './contracts.js'
import { hintStateFrom, restoreHint, type StoredHint } from './hint-state.js'
import type { LogicalStep } from './logic.js'
import { createSave } from './save.js'
import { quickPlayLevel } from './seed-code.js'

const level = quickPlayLevel('quick-hint-state', '0'.repeat(81), {
  seed: 'seed', difficulty: 'Medium', version: 2,
})
const step: LogicalStep = {
  id: TACTIC_ID.HIDDEN_SINGLE as TacticId, label: 'Hidden single', strategy: 'Hidden single',
  type: 'value', updates: [{ index: 0, filledValue: 1 }],
}
const hint: StoredHint = {
  stage: 1, revealed: 2, step,
  originEntries: Array(81).fill(0), originExcluded: Array(81).fill(0),
}
const save = createSave(level, undefined, undefined)
const persisted: SudokuSave = {
  ...save, hintsUsed: 2, hintCooldownUntil: 50_000, hintState: hintStateFrom(hint, true),
}

test('an unresolved hint state round-trips through the existing attempt save', () => {
  const parsed = saveSchema.parse(persisted)
  assert.deepEqual(parsed.hintState, {
    step, stage: 1, revealed: 2, open: true,
    originEntries: Array(81).fill(0), originExcluded: Array(81).fill(0),
  } satisfies HintState)
  assert.equal(parsed.hintsUsed, 2)
  const restored = restoreHint(parsed, false)
  assert.equal(restored.open, true)
  assert.deepEqual(restored.hint, hint)
})

test('hint state remembers a dismissed panel and an earlier viewed stage', () => {
  const dismissed = { ...persisted, hintState: hintStateFrom({ ...hint, stage: 1, revealed: 3 }, false) }
  const parsed = saveSchema.parse(dismissed)
  const restored = restoreHint(parsed, false)
  assert.equal(restored.open, false)
  assert.equal(restored.hint?.stage, 1)
  assert.equal(restored.hint?.revealed, 3)
  assert.equal(restored.hint?.step.updates[0]?.filledValue, 1)
})

test('historical saves without hint state remain valid and restore no invented hint', () => {
  const { hintState: _hintState, ...historical } = persisted
  const parsed = saveSchema.parse(historical)
  assert.equal(parsed.hintState, undefined)
  assert.deepEqual(restoreHint(parsed, false), { open: false })
})

test('the original hint survives board changes until the next request evaluates it', () => {
  const parsed = saveSchema.parse(persisted)
  const resolved = { ...parsed, board: { ...parsed.board, entries: [...parsed.board.entries] } }
  resolved.board.entries[0] = 1
  // The player applied the placement: both open and dismissed originals restore
  // with their saved open state; evaluation happens at the next Hint press.
  assert.deepEqual(restoreHint(resolved, false), { hint, open: true })
  const dismissed = { ...resolved, hintState: hintStateFrom(hint, false) }
  assert.deepEqual(restoreHint(dismissed, false), { hint, open: false })
  // A contradictory placement is also preserved for display/evaluation.
  const wrong = { ...parsed, board: { ...parsed.board, entries: [...parsed.board.entries] } }
  wrong.board.entries[0] = 2
  assert.deepEqual(restoreHint(wrong, false), { hint, open: true })
  assert.deepEqual(restoreHint({ ...wrong, hintState: hintStateFrom(hint, false) }, false), { hint, open: false })
  // Completed, failed and structurally incompatible states restore no hint.
  assert.deepEqual(restoreHint({ ...parsed, completed: true }, false), { open: false })
  assert.deepEqual(restoreHint({ ...parsed, lives: 0 }, false), { open: false })
  assert.deepEqual(restoreHint({ ...parsed, hintState: { ...parsed.hintState!, originEntries: [] } }, false), { open: false })
})

test('elimination hint restore preserves the original through notes and partial application', () => {
  const elimination: LogicalStep = {
    ...step, type: 'elimination', updates: [{ index: 0, eliminatedCandidate: 1 }, { index: 0, eliminatedCandidate: 2 }],
  }
  const eliminationHint: StoredHint = { ...hint, step: elimination }
  const base = saveSchema.parse({ ...save, hintState: hintStateFrom(eliminationHint, true) })
  const withNotes = (notes: number[], hintState = base.hintState) => ({
    ...base, hintState, board: { ...base.board, notes },
  })
  // Partial and complete application both restore the original deduction; the
  // next Hint press evaluates it against these notes.
  assert.deepEqual(restoreHint(withNotes([2]), false), { hint: eliminationHint, open: true })
  assert.deepEqual(restoreHint(withNotes([0]), false), { hint: eliminationHint, open: true })
  assert.deepEqual(restoreHint(withNotes([0], hintStateFrom(eliminationHint, false)), false),
    { hint: eliminationHint, open: false })
})

test('hint state validation rejects impossible stage, index and tactic data', () => {
  assert.equal(saveSchema.safeParse({ ...persisted, hintState: {
    ...persisted.hintState!, stage: 3, revealed: 2,
  } }).success, false)
  assert.equal(saveSchema.safeParse({ ...persisted, hintState: {
    ...persisted.hintState!, step: { ...step, updates: [{ index: 99, filledValue: 1 }] },
  } }).success, false)
  assert.equal(saveSchema.safeParse({ ...persisted, hintState: {
    ...persisted.hintState!, step: { ...step, id: 'not-a-tactic' },
  } }).success, false)
  const sparse = { ...persisted, hintState: { ...persisted.hintState!, originExcluded: [] } }
  assert.equal(saveSchema.parse(sparse).hintState?.originExcluded.length, 0)
  assert.equal(restoreHint(saveSchema.parse(sparse), false).hint?.stage, 1)
  const noState: SudokuSave = { ...save }
  assert.equal(hintStateFrom(undefined, false), undefined)
  assert.equal(noState.hintState, undefined)
})
