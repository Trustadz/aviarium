import assert from 'node:assert/strict'
import test from 'node:test'
import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import { formatSeedCode, parseSeedCode } from '../../game-sdk/src/seed-code.js'
import {
  createMinesweeperAttempt, minesweeperId, quickMinesweeper, quickPlayVersion,
} from './contracts.js'
import { minesweeperGame } from './game.js'
import {
  newGameLevel, prepareInitialSave, prepareLevel, prepareSeedLevel, presentationFacts, shareCode, translator,
} from '../runtime/helpers.js'

function fakeInit(overrides: Record<string, unknown> = {}) {
  return {
    mode: 'gameplay', preferences: {}, playOptions: {}, locale: 'en', defaultLocale: 'en',
    locales: { en: {}, nl: {} }, platformLabels: {}, pack: undefined, seedInput: undefined,
    initialState: undefined, testMode: false, challenge: false, replay: false, allowNewGame: true,
    reader: false, reducedMotion: false, themeMode: 'light', workers: {}, resources: {},
    theme: { className: 'minesweeper-theme', palette: { light: {}, dark: {} } },
    capabilities: { reset: false, seedSharing: true, playSeed: true },
    ...overrides,
  } as unknown as RuntimeInit
}

const level = quickMinesweeper('e.test-seed', 'easy')

test('runtime translations resolve platform labels, game locales and defaults', () => {
  const init = fakeInit({
    platformLabels: { Time: 'Platform time' },
    locales: { en: { Mines: 'Platform mines', 'Row {row}, column {column}': 'Row {row}, column {column}' }, nl: {} },
    locale: 'en',
  })
  const t = translator(init)
  assert.equal(t('Time'), 'Platform time')
  assert.equal(t('Mines'), 'Platform mines')
  assert.equal(t('Row {row}, column {column}', { row: 2, column: 4 }), 'Row 2, column 4')
  assert.equal(t('Unknown copy'), 'Unknown copy')
})

test('share codes carry the game, version, seed and difficulty', () => {
  const code = shareCode(fakeInit(), level)
  assert.ok(code)
  assert.deepEqual(parseSeedCode(code, 'minesweeper', quickPlayVersion), { ok: true, value: {
    game: 'minesweeper', version: quickPlayVersion, seed: 'e.test-seed',
    board: { difficulty: 'easy' }, options: {},
  } })
  assert.equal(shareCode(fakeInit(), { ...level, source: 'Built-in' }), undefined)
  assert.equal(shareCode(fakeInit(), { ...level, seed: undefined }), undefined)
})

test('seed review prepares raw seeds and shared seed codes', () => {
  const raw = prepareSeedLevel(fakeInit({ seedInput: { seed: 'shared-seed', version: quickPlayVersion, board: { difficulty: 'medium' } } }))
  assert.equal(raw.seed, 'm.shared-seed')
  assert.equal(raw.difficulty, 'Medium')
  assert.equal(raw.content.width, 16)
  assert.equal(raw.content.mineCount, 40)

  const code = formatSeedCode({
    game: minesweeperId, version: quickPlayVersion, seed: 'shared-code-seed',
    board: { difficulty: 'hard' }, options: {},
  })
  const shared = prepareSeedLevel(fakeInit({ mode: 'seed-review', seedInput: { code } }))
  assert.equal(shared.seed, 'h.shared-code-seed')
  assert.equal(shared.difficulty, 'Hard')

  const otherGame = formatSeedCode({
    game: 'sokoban', version: quickPlayVersion, seed: 'other', board: { difficulty: 'easy' }, options: {},
  })
  assert.throws(() => prepareSeedLevel(fakeInit({ seedInput: { code: otherGame } })), /seed_wrong-game/)
  const oldVersion = formatSeedCode({
    game: minesweeperId, version: 2, seed: 'old', board: { difficulty: 'easy' }, options: {},
  })
  assert.throws(() => prepareSeedLevel(fakeInit({ seedInput: { code: oldVersion } })), /seed_unsupported-version/)
  assert.throws(() => prepareSeedLevel(fakeInit({
    seedInput: { seed: 'seed', version: quickPlayVersion, board: { difficulty: 'easy', extra: true } },
  })), /seed_invalid_options/)
  assert.throws(() => prepareSeedLevel(fakeInit({
    seedInput: { seed: 'seed', version: quickPlayVersion, board: { difficulty: 'impossible' } },
  })), /seed_invalid_options/)
})

test('prepared levels match the server materialization identity', async () => {
  const init = fakeInit({
    seedInput: { seed: 'server-match', version: quickPlayVersion, board: { difficulty: 'hard' } },
  })
  const prepared = prepareSeedLevel(init)
  const generation = minesweeperGame.generation!
  if (!generation.rate || !generation.materialize) throw new Error('generation is incomplete')
  const content = await generation.generate('server-match', { difficulty: 'hard' })
  if (!content) throw new Error('generation returned no content')
  const rating = await generation.rate(content, { difficulty: 'hard' })
  if (!rating) throw new Error('generation returned no rating')
  content.difficulty = rating.tier
  const server = await generation.materialize('server-match', { difficulty: 'hard' }, content)
  assert.equal(prepared.id, server.id)
  assert.equal(prepared.difficulty, server.difficulty)
  assert.deepEqual(prepared.content, server.content)
})

test('approved levels are reused without regeneration', () => {
  assert.equal(prepareLevel(fakeInit({ level })), level)
  assert.throws(() => prepareLevel(fakeInit()), /level_missing/)
})

test('saves restore for the matching level and reject a different one', () => {
  const save = createMinesweeperAttempt(level)
  const restored = prepareInitialSave(fakeInit({ initialState: save }), level)
  assert.deepEqual(restored, save)
  const other = quickMinesweeper('e.other-seed', 'easy')
  assert.throws(() => prepareInitialSave(fakeInit({ initialState: save }), other), /save_level_mismatch/)
})

test('presentation facts report the placed flag count', () => {
  const save = { ...createMinesweeperAttempt(level), flags: [0, 1, 2] }
  assert.deepEqual(presentationFacts(save).facts, [{ key: 'flags', value: 3, format: 'number' }])
})

test('new games keep the difficulty and use a fresh seed', () => {
  const next = newGameLevel(fakeInit(), level)
  assert.equal(next.difficulty, 'Easy')
  assert.equal(next.content.width, 9)
  assert.notEqual(next.seed, level.seed)
  assert.equal(next.source, 'Generated')
})
