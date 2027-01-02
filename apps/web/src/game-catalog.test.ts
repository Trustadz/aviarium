import assert from 'node:assert/strict'
import test from 'node:test'
import { availableGameList } from './game-catalog.js'

test('an empty game catalog stays empty in production and test environments', () => {
  assert.deepEqual(availableGameList([], false), [])
  assert.deepEqual(availableGameList([], true), [])
})

test('game catalog filtering keeps production and test-only entries separate', () => {
  const catalog = [
    { id: 'stable', testOnly: false },
    { id: 'reference', testOnly: true },
  ]
  assert.deepEqual(availableGameList(catalog, false).map(game => game.id), ['stable'])
  assert.deepEqual(availableGameList(catalog, true).map(game => game.id), ['stable', 'reference'])
})
