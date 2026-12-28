import assert from 'node:assert/strict'
import test from 'node:test'
import { betaGamesEnabled, platformPreferences, showBetaGamesKey, visibleGames } from './preferences.js'

test('beta games are hidden until an account opts in outside test mode', () => {
  assert.equal(betaGamesEnabled(undefined), false)
  assert.equal(betaGamesEnabled({}), false)
  assert.equal(betaGamesEnabled({ [showBetaGamesKey]: false }), false)
  assert.equal(betaGamesEnabled({ [showBetaGamesKey]: true }), true)
  // Only a boolean value is an account choice; a malformed value follows the mode.
  assert.equal(betaGamesEnabled({ [showBetaGamesKey]: 'true' }), false)
})

test('beta games are shown until an account opts out in test mode', () => {
  assert.equal(betaGamesEnabled(undefined, true), true)
  assert.equal(betaGamesEnabled({}, true), true)
  assert.equal(betaGamesEnabled({ [showBetaGamesKey]: true }, true), true)
  assert.equal(betaGamesEnabled({ [showBetaGamesKey]: false }, true), false)
  // A malformed value is not an opt-out, so the test-mode default still applies.
  assert.equal(betaGamesEnabled({ [showBetaGamesKey]: 'false' }, true), true)
})

test('the platform preference schema accepts a boolean beta switch and per-game settings', () => {
  assert.deepEqual(platformPreferences.parse({ showBetaGames: false }), { showBetaGames: false })
  assert.deepEqual(platformPreferences.parse({ showBetaGames: true }), { showBetaGames: true })
  assert.deepEqual(platformPreferences.parse({
    showBetaGames: false, gameSettings: { sudoku: { hints: false, timer: true } },
  }), { showBetaGames: false, gameSettings: { sudoku: { hints: false, timer: true } } })
  assert.deepEqual(platformPreferences.parse({ showBetaGames: false, favoriteGames: ['sudoku', 'zip'] }),
    { showBetaGames: false, favoriteGames: ['sudoku', 'zip'] })
  assert.throws(() => platformPreferences.parse({ showBetaGames: 'yes' }))
  assert.throws(() => platformPreferences.parse({ showBetaGames: false, gameSettings: { sudoku: { hints: 'no' } } }))
  assert.throws(() => platformPreferences.parse({ showBetaGames: false, favoriteGames: ['sudoku', 'sudoku'] }))
  assert.throws(() => platformPreferences.parse({}))
})

test('several games can be beta at the same time', () => {
  const games = [{ id: 'alpha', beta: true }, { id: 'beta', beta: true }, { id: 'release' }]
  assert.deepEqual(visibleGames(games, true).map(game => game.id), ['alpha', 'beta', 'release'])
  assert.deepEqual(visibleGames(games, false).map(game => game.id), ['release'])
  assert.deepEqual(visibleGames([], false), [])
})
