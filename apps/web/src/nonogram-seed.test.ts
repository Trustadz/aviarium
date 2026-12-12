import assert from 'node:assert/strict'
import test from 'node:test'
import { formatSeedCode } from '../../../packages/game-sdk/src/seed-code.js'
import { quickNonogram } from '../../../packages/nonograms/src/contracts.js'
import { parseSeed, seedPayload } from './seed.js'
import type { WebGame } from './game-web.js'

const game = { id: 'nonograms', seed: { versions: [1, 2] }, playOptions: [] } as unknown as WebGame
const options = { nonogramTimer: true, nonogramHints: true }
const seed = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

test('Nonogram seed codes accept both the tier and the frozen v1 board', () => {
  const legacy = formatSeedCode({ game: 'nonograms', version: 1, seed,
    board: { size: 10, difficulty: 'Medium' }, options })
  const parsedLegacy = parseSeed(game, legacy)
  assert.equal(parsedLegacy.ok, true)
  if (parsedLegacy.ok) {
    assert.equal(parsedLegacy.value.version, 1)
    assert.deepEqual(parsedLegacy.value.board, { size: 10, difficulty: 'Medium' })
  }

  const tiered = formatSeedCode({ game: 'nonograms', version: 2, seed,
    board: { difficulty: 'Genius' }, options })
  const parsedTiered = parseSeed(game, tiered)
  assert.equal(parsedTiered.ok, true)
  if (parsedTiered.ok) {
    assert.equal(parsedTiered.value.version, 2)
    assert.deepEqual(parsedTiered.value.board, { difficulty: 'Genius' })
  }
})

test('Nonogram seed codes reject unknown versions and invalid legacy boards', () => {
  const future = formatSeedCode({ game: 'nonograms', version: 3, seed, board: { difficulty: 'Medium' }, options })
  assert.deepEqual(parseSeed(game, future), { ok: false, error: 'unsupported-version' })
  const badSize = formatSeedCode({ game: 'nonograms', version: 1, seed, board: { size: 7, difficulty: 'Medium' }, options })
  assert.deepEqual(parseSeed(game, badSize), { ok: false, error: 'invalid-options' })
})

test('Nonogram seed payloads describe v1 and v2 levels correctly', async () => {
  const legacy = await quickNonogram({ seed, size: 5, difficulty: 'Easy', variation: 'classic', version: 1 })
  const tiered = await quickNonogram({ seed, difficulty: 'Medium', version: 2 })
  assert.ok(legacy)
  assert.ok(tiered)
  const legacyPayload = seedPayload(game, legacy, {} as never)
  const tieredPayload = seedPayload(game, tiered, {} as never)
  assert.equal(legacyPayload?.version, 1)
  assert.deepEqual(legacyPayload?.board, { size: 5, difficulty: 'Easy', variation: 'classic' })
  assert.equal(tieredPayload?.version, 2)
  assert.deepEqual(tieredPayload?.board, { difficulty: 'Medium' })
})
