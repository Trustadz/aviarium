import assert from 'node:assert/strict'
import test from 'node:test'
import type { LogicalStep } from './logic.js'
import { hintStepStillApplies } from './hints.js'

const blank = Array.from({ length: 81 }, () => 0)

function step(overrides: Partial<LogicalStep>): LogicalStep {
  return {
    strategy: 'Test', label: 'Test', id: 'hidden-single', type: 'value',
    updates: [{ index: 0, filledValue: 1 }], ...overrides,
  } as LogicalStep
}

test('a value hint stays valid through an unrelated move', () => {
  const entries = [...blank]
  entries[1] = 2
  assert.equal(hintStepStillApplies(step({}), entries, false), true)
})

test('a value hint is resolved when its cell is filled and invalidated by a newly filled pattern cell', () => {
  const entries = [...blank]
  assert.equal(hintStepStillApplies(step({}), entries, false), true)
  entries[0] = 1
  assert.equal(hintStepStillApplies(step({}), entries, false), false)
  const patternEntries = [...blank]
  patternEntries[2] = 3
  assert.equal(hintStepStillApplies(step({ patternCells: [2] }), patternEntries, false, blank), false)
  // A pattern cell that was already filled when the hint was created does not
  // invalidate the hint merely because it is a given.
  const given = [...blank]
  given[2] = 3
  assert.equal(hintStepStillApplies(step({ patternCells: [2] }), given, false, [...blank].map((_, cell) => cell === 2 ? 3 : 0)), true)
})

test('an elimination hint is invalidated when its candidate is no longer available', () => {
  const elimination = step({
    type: 'elimination', updates: [{ index: 0, eliminatedCandidate: 1 }],
  })
  const entries = [...blank]
  assert.equal(hintStepStillApplies(elimination, entries, false), true)
  // Placing the candidate in a peer removes it from the hinted cell.
  entries[1] = 1
  assert.equal(hintStepStillApplies(elimination, entries, false), false)
})
