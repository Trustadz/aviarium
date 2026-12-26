import assert from 'node:assert/strict'
import test from 'node:test'
import { hintCooldownRemaining, resetNonogramInput, type NonogramSave } from './contracts.js'
import { hintStateFrom } from './hint-state.js'
import type { Cell, HintDeduction } from './puzzles.js'

const size = 5
const filled = Array.from({ length: size * size }, (_, index): Cell =>
  index % 3 === 0 ? 1 : index % 3 === 1 ? 2 : 0)

type MonoNonogramSave = Extract<NonogramSave, { format: 1 }>

function save(overrides: Partial<MonoNonogramSave> = {}): MonoNonogramSave {
  return {
    game: 'nonograms', level: 'egg', levelRevision: 1, ruleset: 1, format: 1,
    elapsedMs: 4_321, completed: false, packRevision: 2,
    board: [...filled], undo: [Array<Cell>(size * size).fill(0)],
    hintsUsed: 2, hintCooldownUntil: 1_700_000_000_000,
    ...overrides,
  }
}

test('resetting Nonogram input clears marks and undo only', () => {
  const original = save()
  const reset = resetNonogramInput(original)
  assert.deepEqual(reset.board, Array(size * size).fill(0))
  assert.deepEqual(reset.undo, [])
  assert.equal(reset.elapsedMs, original.elapsedMs)
  assert.equal(reset.completed, original.completed)
  assert.equal(reset.completedAt, original.completedAt)
  assert.equal(reset.level, original.level)
  assert.equal(reset.levelRevision, original.levelRevision)
  assert.equal(reset.packRevision, original.packRevision)
  assert.equal(reset.hintsUsed, original.hintsUsed)
  assert.equal(reset.hintCooldownUntil, original.hintCooldownUntil)
  // The save handed in is untouched.
  assert.deepEqual(original.board, filled)
})

test('resetting Nonogram input drops the unresolved hint but keeps the attempt and paused cooldown', () => {
  const deduction: HintDeduction = {
    orientation: 'row', line: 0, indexes: [0, 1, 2, 3, 4], technique: 'full', width: 5,
    forced: [0, 1, 2, 3, 4].map(index => ({ index, value: 1 })),
  }
  const original = save({
    hintCooldownUntil: 1_700_000_000_000, hintCooldownPausedAt: 1_699_999_998_000,
    hintState: hintStateFrom({ deduction, stage: 1, revealed: 2 }, true),
    playOptions: { nonogramHints: false, nonogramTimer: true },
  })
  const reset = resetNonogramInput(original)
  assert.equal(reset.hintState, undefined)
  assert.equal('hintState' in reset, false)
  assert.equal(reset.hintCooldownUntil, original.hintCooldownUntil)
  assert.equal(reset.hintCooldownPausedAt, original.hintCooldownPausedAt)
  assert.equal(reset.hintsUsed, original.hintsUsed)
  assert.equal(reset.elapsedMs, original.elapsedMs)
  assert.equal(reset.level, original.level)
  assert.equal(reset.levelRevision, original.levelRevision)
  assert.equal(reset.packRevision, original.packRevision)
  assert.deepEqual(reset.playOptions, original.playOptions)
  assert.equal(original.hintState?.deduction.forced.length, 5)
})

test('resetting Nonogram input leaves a solved run unavailable', () => {
  const solved = save({ completed: true, completedAt: 1_700_000_000_000 })
  assert.equal(resetNonogramInput(solved), solved)
})

test('the saved hint deadline drives the remaining cooldown', () => {
  assert.equal(hintCooldownRemaining({ hintCooldownUntil: 12_000 }, 10_000), 2_000)
  assert.equal(hintCooldownRemaining({ hintCooldownUntil: 12_000 }, 12_000), 0)
  assert.equal(hintCooldownRemaining({}, 10_000), 0)
})
