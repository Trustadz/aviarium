import assert from 'node:assert/strict'
import test from 'node:test'
import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import { formatSeedCode, parseSeedCode } from '../../game-sdk/src/seed-code.js'
import { createSave } from './save.js'
import {
  effectivePreferences, formatTemplate, levelTitle, prepareInitialSave, presentationFacts, seedDescriptor, shareCode, translator,
} from '../runtime/helpers.js'
import { quickPlayId, quickPlayLevel } from './seed-code.js'
import { generateQuickPuzzle } from './quick-play.js'
import { hintCooldownRemaining, hintCooldownRemainingWhilePaused, pauseHintCooldown, resumeHintCooldown } from './contracts.js'

const level = quickPlayLevel('quick-test', '0'.repeat(81), {
  seed: 'seed', difficulty: 'Medium', version: 2,
})
const mini = quickPlayLevel('quick-mini', '0'.repeat(36), {
  seed: 'seed', difficulty: 'Easy', version: 2, size: 6,
})
// Fixed AVS1 payloads in the pre-Phase-4 format. Their grid and ID values are
// the historical version-2 outputs; generation and seed syntax stayed fixed.
const legacyClassicCode = 'AVS1.eyJnYW1lIjoic3Vkb2t1IiwidmVyc2lvbiI6Miwic2VlZCI6ImxlZ2FjeS1zaGFyZWQtY2xhc3NpYy03IiwiYm9hcmQiOnsiZGlmZmljdWx0eSI6IkhhcmQifSwib3B0aW9ucyI6eyJhdXRvTm90ZURlbGV0aW9uIjp0cnVlLCJhdXRvTm90ZXMiOmZhbHNlLCJoaW50cyI6dHJ1ZSwibWlzdGFrZXMiOnRydWUsInRpbWVyIjpmYWxzZX19'
const legacyClassicGrid = '010005000007304008804090600000200000009050703000007506050000400000100030002080000'
const legacyMiniCode = 'AVS1.eyJnYW1lIjoic3Vkb2t1IiwidmVyc2lvbiI6Miwic2VlZCI6ImxlZ2FjeS1zaGFyZWQtbWluaS0zIiwiYm9hcmQiOnsiZGlmZmljdWx0eSI6Ik1lZGl1bSIsInNpemUiOjZ9LCJvcHRpb25zIjp7ImF1dG9Ob3RlRGVsZXRpb24iOmZhbHNlLCJhdXRvTm90ZXMiOnRydWUsImhpbnRzIjpmYWxzZSwibWlzdGFrZXMiOmZhbHNlLCJ0aW1lciI6dHJ1ZX19'
const legacyMiniGrid = '100020003006000004050201040600200040'

function fakeInit(overrides: Record<string, unknown> = {}) {
  return {
    mode: 'gameplay', preferences: {}, playOptions: {}, locale: 'en', defaultLocale: 'en',
    locales: { en: {}, nl: {} }, platformLabels: {}, pack: undefined, seedInput: undefined,
    initialState: undefined, testMode: false, challenge: false, replay: false, allowNewGame: true,
    reader: false, reducedMotion: false, themeMode: 'light', workers: {}, resources: {},
    theme: { className: 'sudoku-theme', palette: { light: {}, dark: {} } },
    capabilities: { reset: true, seedSharing: true, playSeed: true },
    ...overrides,
  } as unknown as RuntimeInit
}

test('runtime translations resolve platform labels, locales and simple plural forms', () => {
  assert.equal(formatTemplate('{count, plural, one {# life} other {# lives}} left.', { count: 1 }, 'en'), '1 life left.')
  assert.equal(formatTemplate('{count, plural, one {# life} other {# lives}} left.', { count: 3 }, 'en'), '3 lives left.')
  assert.equal(formatTemplate('Row {row}, column {column}', { row: 2, column: 4 }, 'en'), 'Row 2, column 4')
  const init = fakeInit({
    platformLabels: { Hint: 'Platform hint' },
    locales: { en: { 'Mini Sudoku': 'Small Sudoku' }, nl: { 'Mini Sudoku': 'Mini-sudoku' } },
    locale: 'nl', defaultLocale: 'en',
  })
  const t = translator(init)
  assert.equal(t('Hint'), 'Platform hint')
  assert.equal(t('Mini Sudoku'), 'Mini-sudoku')
  assert.equal(t('Unknown copy'), 'Unknown copy')
  assert.equal(translator(fakeInit({ locales: { en: { Copy: 'English' }, nl: {} }, locale: 'nl' }))('Copy'), 'English')
})

test('effective preferences merge stored booleans over game defaults', () => {
  const preferences = effectivePreferences(fakeInit({ preferences: { hints: false, timer: false, autoNotes: 'yes' } }))
  assert.equal(preferences.hints, false)
  assert.equal(preferences.timer, false)
  assert.equal(preferences.autoNotes, true)
  assert.equal(preferences.mistakes, true)
})

test('share codes carry difficulty, variation and played options', () => {
  const init = fakeInit({ preferences: { hints: true, autoNotes: false, autoNoteDeletion: true, mistakes: true, timer: false } })
  const code = shareCode(init, level)
  assert.ok(code)
  assert.deepEqual(parseSeedCode(code, 'sudoku', 2), { ok: true, value: {
    game: 'sudoku', version: 2, seed: 'seed', board: { difficulty: 'Medium' },
    options: { hints: true, autoNotes: false, autoNoteDeletion: true, mistakes: true, timer: false },
  } })
  const miniCode = shareCode(init, mini)
  assert.ok(miniCode)
  assert.deepEqual(parseSeedCode(miniCode, 'sudoku', 2), { ok: true, value: {
    game: 'sudoku', version: 2, seed: 'seed', board: { difficulty: 'Easy', size: 6 },
    options: { hints: true, autoNotes: false, autoNoteDeletion: true, mistakes: true, timer: false },
  } })
  assert.equal(shareCode(init, { ...level, source: 'Built-in' }), undefined)
  assert.equal(shareCode(init, { ...level, seed: undefined }), undefined)
})

test('seed review descriptors validate versions, options and Play Seed codes', () => {
  const init = fakeInit()
  const raw = seedDescriptor(init, { seed: 'seed', version: 2, board: { difficulty: 'Hard' } })
  assert.deepEqual(raw, { difficulty: 'Hard', seed: 'seed', version: 2 })
  const defaults = seedDescriptor(init, { board: { difficulty: 'Easy' } })
  assert.equal(defaults.difficulty, 'Easy')
  assert.equal(typeof defaults.seed, 'string')
  assert.ok(defaults.seed!.length > 0)
  const code = formatSeedCode({
    game: 'sudoku', version: 2, seed: 'shared', board: { difficulty: 'Easy', size: 6 }, options: {},
  })
  assert.deepEqual(seedDescriptor(init, { code }), {
    difficulty: 'Easy', seed: 'shared', size: 6, version: 2,
  })
  assert.throws(() => seedDescriptor(init, { seed: 'seed', version: 1, board: { difficulty: 'Easy' } }),
    /seed_unsupported-version/)
  assert.throws(() => seedDescriptor(init, { seed: 'seed', version: 2, board: { difficulty: 'Hard', size: 6 } }),
    /seed_invalid_options/)
  const unsupported = formatSeedCode({
    game: 'sudoku', version: 1, seed: 'old', board: { difficulty: 'Medium' }, options: {},
  })
  assert.throws(() => seedDescriptor(init, { code: unsupported }), /seed_unsupported-version/)
})

test('a pre-hint-state save keeps its accounting and invents no hint on load', () => {
  const historical = {
    game: 'sudoku', level: 'quick-test', levelRevision: 1, ruleset: 1, format: 1,
    board: { entries: Array(81).fill(0), notes: Array(81).fill(0) }, undo: [], redo: [],
    elapsedMs: 43_210, completed: false, hintsUsed: 2, hintCooldownUntil: 50_000,
    aids: { hints: true, autoNotes: false, mistakes: false },
  }
  const prepared = prepareInitialSave(fakeInit({
    initialState: historical,
    preferences: { hints: false, autoNotes: true, mistakes: true },
  }), level)
  assert.equal(prepared.hintsUsed, 2)
  assert.equal(prepared.hintCooldownUntil, 50_000)
  assert.equal(prepared.hintState, undefined)
  assert.equal(prepared.hintCooldownPausedAt, undefined)
  assert.deepEqual(prepared.aids, { hints: false, autoNotes: true, mistakes: true })
  assert.deepEqual(prepared.board.entries, historical.board.entries)
})

test('previously shared Classic and Mini codes still replay their historical boards', async () => {
  const classic = seedDescriptor(fakeInit(), { code: legacyClassicCode })
  assert.deepEqual(classic, { difficulty: 'Hard', seed: 'legacy-shared-classic-7', version: 2 })
  assert.equal(generateQuickPuzzle(classic.seed, classic.difficulty), legacyClassicGrid)
  assert.equal(await quickPlayId(classic), 'quick-8213a8de652f4356b643b810c8e40d25842a')
  const mini = seedDescriptor(fakeInit(), { code: legacyMiniCode })
  assert.deepEqual(mini, { difficulty: 'Medium', seed: 'legacy-shared-mini-3', size: 6, version: 2 })
  assert.equal(generateQuickPuzzle(mini.seed, mini.difficulty, mini.size), legacyMiniGrid)
  assert.equal(await quickPlayId(mini), 'quick-c3a56c85c00b75df726e7b84d9f6794f78b5')
})

test('saved attempts keep historical fields and resume a paused hint cooldown', () => {
  const save = createSave(level, undefined, undefined)
  const { aids: _aids, ...oldSave } = save
  const init = fakeInit({
    initialState: { ...oldSave, hintCooldownUntil: Date.now() + 5_000 },
    preferences: { hints: false, autoNotes: true, mistakes: false },
  })
  const prepared = prepareInitialSave(init, level)
  assert.equal(prepared.hintsUsed, 0)
  assert.deepEqual(prepared.aids, { hints: false, autoNotes: true, mistakes: false })
  assert.equal(prepared.hintCooldownPausedAt, undefined)

  const paused = pauseHintCooldown({ ...save, hintCooldownUntil: 8_000 }, 1_000)
  assert.equal(paused.hintCooldownPausedAt, 1_000)
  assert.equal(hintCooldownRemainingWhilePaused(paused, 20_000), 7_000)
  assert.equal(hintCooldownRemaining(paused, 20_000), 0)
  const resumed = resumeHintCooldown(paused, 100_000)
  assert.equal(resumed.hintCooldownPausedAt, undefined)
  assert.equal(resumed.hintCooldownUntil, 107_000)
  const restored = prepareInitialSave(fakeInit({ initialState: paused }), level)
  assert.equal(restored.hintCooldownPausedAt, undefined)
  assert.ok((restored.hintCooldownUntil ?? 0) > Date.now())
})

test('attempt presentation facts report known hint counts only', () => {
  const save = createSave(level, undefined, undefined)
  assert.deepEqual(presentationFacts(save).facts, [{ key: 'hintsUsed', value: 0, format: 'number' }])
  const { hintsUsed: _hintsUsed, ...withoutHints } = save
  assert.deepEqual(presentationFacts(withoutHints).facts, [])
})

test('level titles preserve built-in, Mini and Quick Play names', () => {
  const init = fakeInit({
    platformLabels: { 'Quick Play': 'Quick Play', 'Mini Sudoku': 'Mini Sudoku' },
    locales: { en: { 'Garden Perch': 'Garden Perch' }, nl: {} },
  })
  assert.equal(levelTitle(init, level), 'Quick Play')
  assert.equal(levelTitle(init, mini), 'Mini Sudoku')
  assert.equal(levelTitle(init, { ...level, source: 'Built-in', title: 'Garden Perch' }), 'Garden Perch')
})
