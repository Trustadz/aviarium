import assert from 'node:assert/strict'
import test from 'node:test'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import { levelPreparationPlan, preparedLevel, runtimePreferences } from './cartridge-preparation.js'

const level: GameLevel = {
  id: 'sokoban-approved', revision: 1, ruleset: 1, title: 'Easy', source: 'Generated',
}

test('existing approved level data is used directly, without runtime preparation', () => {
  assert.deepEqual(levelPreparationPlan({ level, seedInput: { seed: 'ignored' } }), { kind: 'ready', level })
})

test('a missing level uses the generic runtime preparation input', () => {
  const seedInput = { seed: 'raw-seed', version: 1, board: { difficulty: 'Easy' } }
  assert.deepEqual(levelPreparationPlan({ seedInput }), { kind: 'runtime', seedInput })
  assert.deepEqual(levelPreparationPlan({}), { kind: 'runtime', seedInput: {} })
})

test('prepared levels must carry the standard level envelope', () => {
  assert.equal(preparedLevel(level), level)
  assert.equal(preparedLevel(null), undefined)
  assert.equal(preparedLevel({ ...level, id: '' }), undefined)
  assert.equal(preparedLevel({ ...level, revision: 0 }), undefined)
  assert.equal(preparedLevel({ ...level, source: 'Unknown' }), undefined)
  assert.deepEqual(preparedLevel(level, 'sokoban'), { ...level, game: 'sokoban' })
  assert.equal(preparedLevel({ ...level, game: 'zip' }, 'sokoban'), undefined)
  assert.equal(preparedLevel({ ...level, game: 2 }, 'sokoban'), undefined)
})

test('runtime preferences omit unset values and platform-only per-game settings', () => {
  assert.deepEqual(runtimePreferences({ a: true, b: undefined, c: null, d: 3 }), { a: true, c: null, d: 3 })
  assert.deepEqual(runtimePreferences({ gameSettings: { sudoku: { hints: false } }, hints: true }), { hints: true })
})
