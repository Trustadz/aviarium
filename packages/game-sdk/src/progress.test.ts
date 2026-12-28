import assert from 'node:assert/strict'
import test from 'node:test'
import { attemptEnded, attemptResumable, isResumable } from './progress.js'

const base = {
  game: 'test', level: 'level', levelRevision: 1, ruleset: 1, format: 1, elapsedMs: 0, completed: false,
}

test('completed attempts are terminal unless the game declares otherwise', () => {
  assert.equal(attemptEnded(base), false)
  assert.equal(attemptResumable(base), true)
  assert.equal(attemptEnded({ ...base, completed: true }), true)
  assert.equal(attemptResumable({ ...base, completed: true }), false)
})

test('games can end an attempt without completing it and control resumability', () => {
  const ended = { ...base, ended: true }
  assert.equal(attemptEnded(ended), true)
  assert.equal(attemptResumable(ended), false)
  assert.equal(attemptResumable({ ...ended, resumable: true }), true)
  assert.equal(isResumable({ data: base, archived: false }), true)
  assert.equal(isResumable({ data: { ...base, ended: true }, archived: false }), false)
  assert.equal(isResumable({ data: base, archived: true }), false)
})
