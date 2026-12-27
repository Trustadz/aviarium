import assert from 'node:assert/strict'
import test from 'node:test'
import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import { formatSeedCode, parseSeedCode } from '../../game-sdk/src/seed-code.js'
import {
  createZipAttempt, pauseZipHintCooldown, resumeZipHintCooldown, zipGeneratorVersion, zipHintCooldownRemaining,
  zipHintCooldownRemainingWhilePaused, zipSaveSchema,
} from './contracts.js'
import { assessZipContent } from './difficulty.js'
import { generateZipPuzzle, zipCuratedContent, zipCuratedSeeds } from './generation.js'
import { zipCountSolutions } from './graph.js'
import { zipTiers, type ZipContent, type ZipTier } from './rules.js'
import {
  curatedZipLevel, effectivePreferences, formatTemplate, newGameLevel, prepareInitialSave, prepareLevel,
  prepareSeedLevel, presentationFacts, seedRequest, translator, zipShareCode,
} from '../runtime/helpers.js'

function fakeInit(overrides: Record<string, unknown> = {}) {
  return {
    type: 'init', protocolVersion: 3, instanceId: 'instance', attemptId: 'attempt', mode: 'gameplay',
    gameId: 'zip', level: undefined, pack: undefined, initialState: undefined,
    preferences: {}, playOptions: {}, reader: false, reducedMotion: false, themeMode: 'light',
    testMode: false, allowNewGame: true, challenge: false, replay: false,
    capabilities: { reset: true, seedSharing: true, playSeed: true },
    controls: { back: true, autoSolve: true, reset: true, share: true, pauseResume: true },
    theme: { className: 'zip-theme', palette: { light: {}, dark: {} } },
    locale: 'en', defaultLocale: 'en', locales: { en: {}, nl: {} }, platformLabels: {},
    resources: {}, workers: {},
    ...overrides,
  } as unknown as RuntimeInit
}

function code(seed: string, board: Record<string, boolean | number | string> = {}, version = zipGeneratorVersion) {
  return formatSeedCode({ game: 'zip', version, seed, board, options: {} })
}

test('runtime translations resolve platform labels and game locales', () => {
  assert.equal(formatTemplate('{filled} of {total} squares filled.', { filled: 3, total: 25 }, 'en'),
    '3 of 25 squares filled.')
  const init = fakeInit({
    platformLabels: { Hint: 'Platform Hint' },
    locales: { en: { Zip: 'Zip' }, nl: { Zip: 'Zip NL' } },
    locale: 'nl', defaultLocale: 'en',
  })
  const t = translator(init)
  assert.equal(t('Hint'), 'Platform Hint')
  assert.equal(t('Zip'), 'Zip NL')
  assert.equal(t('Unknown copy'), 'Unknown copy')
})

test('Zip presentation settings default on and read booleans only', () => {
  assert.deepEqual(effectivePreferences(fakeInit()), { zipHints: true, zipTimer: true })
  assert.deepEqual(effectivePreferences(fakeInit({ preferences: { zipHints: false, zipTimer: false } })),
    { zipHints: false, zipTimer: false })
  assert.deepEqual(effectivePreferences(fakeInit({ preferences: { zipHints: 'off', zipTimer: 0 } })),
    { zipHints: true, zipTimer: true })
})

test('every tier has an instant curated fallback board with a unique solution', () => {
  for (const tier of zipTiers) {
    const level = curatedZipLevel(tier)
    assert.ok(level, 'could not prepare ' + tier)
    assert.equal(level.difficulty, tier)
    assert.equal(level.title, tier)
    assert.equal(level.generatorVersion, zipGeneratorVersion)
    assert.equal(zipCountSolutions(level.content, 2, 2_000_000).solutions.length, 1)
  }
  assert.ok(zipCuratedSeeds.Easy.every(seed => zipCuratedContent[seed]))
})

test('Quick Play with no provided seed prepares the requested curated tier', async () => {
  for (const tier of ['Easy', 'Medium'] as const) {
    const level = await prepareSeedLevel(fakeInit({
      mode: 'seed-review', seedInput: { board: { difficulty: tier } },
    }))
    assert.equal(level.difficulty, tier)
    assert.equal(level.source, 'Generated')
    assert.ok(level.seed)
    assert.equal(zipCountSolutions(level.content, 2, 2_000_000).solutions.length, 1)
  }
})

test('a provided Quick Play seed reproduces the generated board and tier', async () => {
  const seed = 'z1.cbc31e27d496cd97f983'
  const expected = generateZipPuzzle(seed).content
  const level = await prepareSeedLevel(fakeInit({
    mode: 'seed-review', seedInput: { seed, version: zipGeneratorVersion, board: { difficulty: 'Easy' } },
  }))
  assert.equal(level.seed, seed)
  assert.equal(level.difficulty, 'Easy')
  assert.deepEqual(level.content, expected)
})

test('a shared seed code regenerates the board and shows its measured tier', async () => {
  const seed = 'z1.cbc31e27d496cd97f983'
  const expected = generateZipPuzzle(seed).content
  const request = seedRequest(fakeInit(), { code: code(seed) })
  assert.equal(request.seed, seed)
  assert.equal(request.assessTier, true)
  const level = await prepareSeedLevel(fakeInit({ mode: 'seed-review', seedInput: { code: code(seed) } }))
  assert.equal(level.seed, seed)
  assert.deepEqual(level.content, expected)
  assert.equal(level.difficulty, assessZipContent(expected).tier)
  assert.equal(level.title, level.difficulty)
})

test('seed input rejects wrong games, unsupported versions and unknown board settings', () => {
  assert.throws(() => seedRequest(fakeInit(), { code: code('seed', {}, zipGeneratorVersion - 1) }),
    /seed_unsupported-version/)
  assert.throws(() => seedRequest(fakeInit(), {
    code: formatSeedCode({ game: 'sudoku', version: zipGeneratorVersion, seed: 'seed', board: {}, options: {} }),
  }), /seed_wrong-game/)
  assert.throws(() => seedRequest(fakeInit(), { code: code('seed', { difficulty: 'Easy' }) }),
    /seed_invalid_options/)
  assert.throws(() => seedRequest(fakeInit(), { board: { difficulty: 'Impossible' } }),
    /seed_invalid_options/)
  assert.throws(() => seedRequest(fakeInit(), { board: { variation: 'classic' } }),
    /seed_invalid_options/)
  assert.throws(() => seedRequest(fakeInit(), { version: zipGeneratorVersion - 1, board: { difficulty: 'Easy' } }),
    /seed_unsupported-version/)
})

test('share codes round-trip current generated boards and their play options', () => {
  const level = curatedZipLevel('Easy')!
  const init = fakeInit({ preferences: { zipHints: false, zipTimer: true } })
  const shared = zipShareCode(init, level)!
  assert.deepEqual(parseSeedCode(shared, 'zip', zipGeneratorVersion), {
    ok: true,
    value: { game: 'zip', version: zipGeneratorVersion, seed: level.seed, board: {}, options: { zipHints: false, zipTimer: true } },
  })
  assert.equal(zipShareCode(init, { ...level, source: 'Built-in' }), undefined)
  assert.equal(zipShareCode(init, { ...level, generatorVersion: zipGeneratorVersion - 1 }), undefined)
})

test('hint accounting is sent as a completion fact only when hints were used', () => {
  const level = curatedZipLevel('Medium')!
  const save = createZipAttempt(level)
  assert.deepEqual(presentationFacts(save), { version: 1, facts: [] })
  assert.deepEqual(presentationFacts({ ...save, hints: 3 }), {
    version: 1, facts: [{ key: 'hintsUsed', value: 3, format: 'number' }],
  })
})

test('preparing a save restores hints and a paused hint cooldown', () => {
  const level = curatedZipLevel('Medium')!
  const fresh = prepareInitialSave(fakeInit(), level)
  assert.equal(fresh.path.length, 1)
  assert.equal(fresh.hints, 0)
  const content = level.content
  const paused = {
    ...createZipAttempt(level), hints: 2, elapsedMs: 1234,
    hintCooldownUntil: 10_000, hintCooldownPausedAt: 1_000,
    path: [content.checkpoints[0]!],
  }
  const restored = prepareInitialSave(fakeInit({ initialState: paused }), level)
  assert.equal(restored.hints, 2)
  assert.equal(restored.hintCooldownPausedAt, undefined)
  assert.ok(Math.abs(zipHintCooldownRemaining(restored) - 9_000) < 2_000)
})

test('hint cooldown pauses without consuming paused time', () => {
  const save = { hintCooldownUntil: 8_000 }
  const paused = pauseZipHintCooldown(save, 1_000)
  assert.equal(paused.hintCooldownPausedAt, 1_000)
  assert.equal(zipHintCooldownRemainingWhilePaused(paused, 100_000), 7_000)
  const resumed = resumeZipHintCooldown(paused, 100_000)
  assert.equal(resumed.hintCooldownPausedAt, undefined)
  assert.equal(resumed.hintCooldownUntil, 107_000)
  const expired = pauseZipHintCooldown({ hintCooldownUntil: 4_000 }, 5_000)
  assert.equal(expired.hintCooldownPausedAt, undefined)
  assert.equal(zipSaveSchema.parse({ ...createZipAttempt(curatedZipLevel('Easy')!), hintCooldownUntil: 5_000 }).hintCooldownUntil, 5_000)
})

test('New game keeps the measured tier and avoids the current board when possible', () => {
  const level = curatedZipLevel('Hard')!
  const next = newGameLevel(fakeInit(), level)
  assert.equal(next.difficulty, 'Hard')
  assert.equal(next.title, 'Hard')
  assert.notEqual(next.seed, level.seed)
  assert.equal(next.generatorVersion, zipGeneratorVersion)
})

test('prepareLevel keeps an existing approved level', async () => {
  const level = curatedZipLevel('Easy')!
  assert.equal(await prepareLevel(fakeInit({ level, mode: 'gameplay' })), level)
  await assert.rejects(() => prepareLevel(fakeInit({ mode: 'gameplay' })), /level_missing/)
})
