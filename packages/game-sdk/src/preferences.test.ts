import assert from 'node:assert/strict'
import test from 'node:test'
import { betaGamesEnabled, platformPreferences, showBetaGamesKey, visibleGames } from './preferences.js'

test('beta games are visible until an account turns them off', () => {
  assert.equal(betaGamesEnabled(undefined), true)
  assert.equal(betaGamesEnabled({}), true)
  assert.equal(betaGamesEnabled({ [showBetaGamesKey]: true }), true)
  assert.equal(betaGamesEnabled({ [showBetaGamesKey]: false }), false)
  // A value written by an older client must not hide games by accident.
  assert.equal(betaGamesEnabled({ [showBetaGamesKey]: 'false' }), true)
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
