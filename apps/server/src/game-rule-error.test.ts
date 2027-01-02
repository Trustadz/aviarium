import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRuleError } from '../../../packages/game-sdk/src/game.js'
import { apiMessages } from '../../../packages/game-sdk/src/api-messages.js'
import { HttpError } from './auth.js'
import { GameRuleHttpError, gameRuleHttpError } from './game-rule-error.js'

test('a game-owned rule error keeps the game code and resolves its English message', () => {
  const failure = gameRuleHttpError('zip', new GameRuleError('zip_path_incomplete'))
  assert.ok(failure instanceof GameRuleHttpError)
  assert.equal(failure.game, 'zip')
  assert.equal(failure.code, 'zip_path_incomplete')
  assert.equal(failure.message, 'Fill every square and finish on the last number.')
})

test('a game-owned error without a dictionary entry gets a generic platform fallback', () => {
  const failure = gameRuleHttpError('zip', new GameRuleError('unknown_game_rule'))
  assert.ok(failure instanceof GameRuleHttpError)
  assert.equal(failure.message, apiMessages.game_rule_invalid)
  assert.equal(failure.code, 'unknown_game_rule')
})

test('a shared platform rule code used by a game stays a platform error', () => {
  const failure = gameRuleHttpError('sudoku', new GameRuleError('pack_empty'))
  assert.ok(failure instanceof HttpError)
  assert.equal(failure.code, 'pack_empty')
  assert.equal(failure.message, 'Add at least one puzzle before publishing.')
})

test('the test-only reference game owns its error messages', () => {
  const failure = gameRuleHttpError('tap-three', new GameRuleError('tap_three_incomplete'))
  assert.ok(failure instanceof GameRuleHttpError)
  assert.equal(failure.game, 'tap-three')
  assert.ok(failure.message.startsWith('This Tap Three run is complete'))
})
