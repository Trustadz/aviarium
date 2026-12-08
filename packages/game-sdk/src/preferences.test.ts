import assert from 'node:assert/strict'
import test from 'node:test'
import { betaGamesEnabled, platformPreferences, showBetaGamesKey, visibleGames } from './preferences.js'

test('beta games are hidden until an account opts in', () => {
  assert.equal(betaGamesEnabled(undefined), false)
  assert.equal(betaGamesEnabled({}), false)
  assert.equal(betaGamesEnabled({ [showBetaGamesKey]: false }), false)
  assert.equal(betaGamesEnabled({ [showBetaGamesKey]: true }), true)
  // Only the boolean opt-in enables beta games; a malformed value stays hidden.
  assert.equal(betaGamesEnabled({ [showBetaGamesKey]: 'true' }), false)
})

test('the platform preference schema accepts only a boolean beta switch', () => {
  assert.deepEqual(platformPreferences.parse({ showBetaGames: false }), { showBetaGames: false })
  assert.deepEqual(platformPreferences.parse({ showBetaGames: true }), { showBetaGames: true })
  assert.throws(() => platformPreferences.parse({ showBetaGames: 'yes' }))
  assert.throws(() => platformPreferences.parse({}))
})

test('several games can be beta at the same time', () => {
  const games = [{ id: 'alpha', beta: true }, { id: 'beta', beta: true }, { id: 'release' }]
  assert.deepEqual(visibleGames(games, true).map(game => game.id), ['alpha', 'beta', 'release'])
  assert.deepEqual(visibleGames(games, false).map(game => game.id), ['release'])
  assert.deepEqual(visibleGames([], false), [])
})
