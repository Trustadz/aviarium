import assert from 'node:assert/strict'
import test from 'node:test'
import { bit } from './rules.js'
import type { LogicalStep } from './logic.js'
import { hintStepProgress, hintStepStillApplies } from './hints.js'

const blank = Array.from({ length: 81 }, () => 0)

function step(overrides: Partial<LogicalStep>): LogicalStep {
  return {
    strategy: 'Test', label: 'Test', id: 'hidden-single', type: 'value',
    updates: [{ index: 0, filledValue: 1 }], ...overrides,
  } as LogicalStep
}

test('a value hint stays pending through an unrelated move', () => {
  const entries = [...blank]
  entries[1] = 2
  assert.equal(hintStepProgress(step({}), entries, [], false), 'pending')
  assert.equal(hintStepStillApplies(step({}), entries, false), true)
})

test('a value hint resolves when placed and becomes invalid when contradicted', () => {
  const entries = [...blank]
  entries[0] = 1
  assert.equal(hintStepProgress(step({}), entries, [], false), 'resolved')
  assert.equal(hintStepStillApplies(step({}), entries, false), false)
  const wrong = [...blank]
  wrong[0] = 2
  assert.equal(hintStepProgress(step({}), wrong, [], false), 'invalid')

  const patternEntries = [...blank]
  patternEntries[2] = 3
  assert.equal(hintStepProgress(step({ patternCells: [2] }), patternEntries, [], false, blank), 'invalid')
  // A pattern cell already filled when the hint was created is not a change.
  const given = [...blank]
  given[2] = 3
  const origin = [...blank].map((_, cell) => cell === 2 ? 3 : 0)
  assert.equal(hintStepProgress(step({ patternCells: [2] }), given, [], false, origin), 'pending')
  // Filling the hint's own target resolves even when it is a pattern cell.
  assert.equal(hintStepProgress(step({ patternCells: [0] }), entries, [], false, blank), 'resolved')
})

test('a multi-target elimination stays pending through a partial application', () => {
  const elimination = step({
    type: 'elimination',
    updates: [{ index: 0, eliminatedCandidate: 1 }, { index: 0, eliminatedCandidate: 2 }],
  })
  const entries = [...blank]
  const notes = [...blank]
  notes[0] = bit(1) | bit(2)
  assert.equal(hintStepProgress(elimination, entries, notes, false, blank), 'pending')
  // Removing just the first candidate keeps the hint pending.
  notes[0] = bit(2)
  assert.equal(hintStepProgress(elimination, entries, notes, false, blank), 'pending')
  // Removing the remaining candidate resolves the hint.
  notes[0] = 0
  assert.equal(hintStepProgress(elimination, entries, notes, false, blank), 'resolved')
  // A candidate that becomes logically unavailable counts as applied; the
  // remaining candidate keeps the hint pending while it is shown in notes.
  const peerPlaced = [...blank]
  peerPlaced[1] = 1
  const underNotes = [...blank]
  underNotes[0] = bit(1) | bit(2)
  assert.equal(hintStepProgress(elimination, peerPlaced, underNotes, false, blank), 'pending')
  // With blank notes both eliminations are reflected in notes, so nothing remains.
  assert.equal(hintStepProgress(elimination, peerPlaced, [...blank], false, blank), 'resolved')
  // With both candidates unavailable the step is resolved.
  const peerPlacedTwo = [...blank]
  peerPlacedTwo[1] = 1
  peerPlacedTwo[2] = 2
  assert.equal(hintStepProgress(elimination, peerPlacedTwo, underNotes, false, blank), 'resolved')
})

test('a single elimination is resolved when its candidate is absent from notes or unavailable', () => {
  const elimination = step({ type: 'elimination', updates: [{ index: 0, eliminatedCandidate: 1 }] })
  const entries = [...blank]
  const notes = [...blank]
  notes[0] = bit(1)
  assert.equal(hintStepProgress(elimination, entries, notes, false, blank), 'pending')
  notes[0] = bit(2)
  assert.equal(hintStepProgress(elimination, entries, notes, false, blank), 'resolved')
  // A filled pattern cell invalidates the technique context.
  const filledPattern = [...blank]
  filledPattern[2] = 3
  notes[0] = bit(1)
  assert.equal(hintStepProgress(step({ type: 'elimination', patternCells: [2],
    updates: [{ index: 0, eliminatedCandidate: 1 }] }), filledPattern, notes, false, blank), 'invalid')
})
