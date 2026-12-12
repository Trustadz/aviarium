import assert from 'node:assert/strict'
import test from 'node:test'
import { challengePreferences } from './contracts.js'

test('challenge rules override Nonogram hint and timer preferences', () => {
  assert.deepEqual(challengePreferences({ nonogramHints: false, nonogramTimer: false }),
    { nonogramHints: false, nonogramTimer: false })
  assert.deepEqual(challengePreferences({ nonogramHints: true, nonogramTimer: true }),
    { nonogramHints: true, nonogramTimer: true })
})

test('only boolean challenge rules override preferences', () => {
  assert.deepEqual(challengePreferences({ nonogramHints: 'off', nonogramTimer: null }), {})
  assert.deepEqual(challengePreferences({ nonogramHints: 0, nonogramTimer: 'true' }), {})
  assert.deepEqual(challengePreferences(undefined), {})
})
