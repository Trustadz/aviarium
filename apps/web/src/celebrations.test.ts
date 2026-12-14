import assert from 'node:assert/strict'
import test from 'node:test'
import { celebrationAnimations } from './celebrations.js'

test('every shared celebration declares a handoff before it ends', () => {
  assert.ok(celebrationAnimations.length > 0)
  for (const animation of celebrationAnimations) {
    assert.ok(animation.finishedAtMs > 0)
    assert.ok(animation.finishedAtMs < animation.durationMs,
      animation.label + ' must hand off the result before its full animation ends')
  }
})
