import assert from 'node:assert/strict'
import test from 'node:test'
import { clearSentPreferences, samePreferenceValue } from './preference-sync.js'
import type { ProfilePreferences } from './storage.js'

test('nested pending preferences clear after the server accepts an equal clone', () => {
  // IndexedDB returns a fresh object for the same nested value.
  const pending = {
    showBetaGames: true,
    gameSettings: { nonograms: { nonogramHints: false, nonogramTimer: true } },
  }
  const sent = {
    showBetaGames: true,
    gameSettings: { nonograms: { nonogramHints: false, nonogramTimer: true } },
  }
  assert.equal(samePreferenceValue(pending.gameSettings, sent.gameSettings), true)
  assert.deepEqual(clearSentPreferences(pending, sent), {})
})

test('newer pending edits and unsent keys survive a preference response', () => {
  const sent = { showBetaGames: true, gameSettings: { nonograms: { nonogramHints: false } } }
  const pending: Partial<ProfilePreferences> = {
    showBetaGames: true,
    gameSettings: { nonograms: { nonogramHints: false, nonogramTimer: false } },
    locale: 'nl',
  }
  assert.deepEqual(clearSentPreferences(pending, sent), {
    gameSettings: { nonograms: { nonogramHints: false, nonogramTimer: false } },
    locale: 'nl',
  })
  // Key order inside the nested record does not matter.
  assert.deepEqual(clearSentPreferences(
    { gameSettings: { nonograms: { nonogramTimer: true, nonogramHints: false } } },
    { gameSettings: { nonograms: { nonogramHints: false, nonogramTimer: true } } },
  ), {})
})

test('primitive and array preference values compare by value', () => {
  assert.equal(samePreferenceValue('nl', 'nl'), true)
  assert.equal(samePreferenceValue(1, 1), true)
  assert.equal(samePreferenceValue(null, null), true)
  assert.equal(samePreferenceValue(undefined, undefined), true)
  assert.equal(samePreferenceValue('nl', 'en'), false)
  assert.equal(samePreferenceValue(1, '1'), false)
  assert.equal(samePreferenceValue(null, undefined), false)
  assert.equal(samePreferenceValue({ a: 1 }, { a: 1, b: 2 }), false)
  assert.equal(samePreferenceValue({ a: 1 }, { a: 2 }), false)
})
