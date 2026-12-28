import assert from 'node:assert/strict'
import test from 'node:test'
import { isUntouched, sameAttemptData } from './attempt.js'
import type { GameAttempt } from '../../../packages/game-sdk/src/progress.js'

type TestAttempt = GameAttempt & {
  board: { entries: number[]; notes: number[] }
  undo: unknown[]
  redo: unknown[]
  /** Example game-owned fields; the platform compares them without interpreting them. */
  lives?: number
  aids?: unknown
}

function attempt(overrides: Partial<TestAttempt> = {}): TestAttempt {
  return {
    game: 'sudoku', level: 'puzzle-1', levelRevision: 1, ruleset: 1, format: 1,
    board: { entries: Array(81).fill(0), notes: Array(81).fill(0) },
    undo: [], redo: [], elapsedMs: 0, completed: false,
    ...overrides,
  }
}

test('time bookkeeping does not count as a move, but completion does', () => {
  assert.equal(isUntouched(attempt(), attempt({ elapsedMs: 5_000 })), true)
  assert.equal(isUntouched(attempt(), attempt({ completed: true, completedAt: 1 })), false)
})

test('a board, note, life, aid, or completion change is a real move', () => {
  assert.equal(isUntouched(attempt(), attempt({ board: { entries: [1, ...Array(80).fill(0)], notes: Array(81).fill(0) } })), false)
  assert.equal(isUntouched(attempt(), attempt({ undo: [{}] })), false)
  assert.equal(isUntouched(attempt(), attempt({ lives: 2 })), false)
  assert.equal(isUntouched(attempt(), attempt({ aids: { hints: true } })), false)
})

test('the same save compares equal regardless of key order', () => {
  const left = attempt({ playOptions: { autoNotes: true, hints: false } })
  const right = {
    ...attempt(),
    completed: false, elapsedMs: 0, format: 1, game: 'sudoku', level: 'puzzle-1', levelRevision: 1,
    ruleset: 1, redo: [], undo: [], board: { notes: Array(81).fill(0), entries: Array(81).fill(0) },
    playOptions: { hints: false, autoNotes: true },
  }
  assert.equal(sameAttemptData(left, right), true)
  assert.equal(sameAttemptData(left, attempt({ board: { entries: [1, ...Array(80).fill(0)], notes: Array(81).fill(0) } })), false)
  assert.equal(sameAttemptData(left, attempt({ elapsedMs: 5_000 })), false)
})
