import assert from 'node:assert/strict'
import test from 'node:test'
import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import { formatSeedCode, parseSeedCode } from '../../game-sdk/src/seed-code.js'
import { nonogramBuiltInPacks } from './built-in-packs.js'
import {
  hintCooldownRemaining, hintCooldownRemainingWhilePaused, nonogramLevels, quickNonogram,
  type NonogramLevel, type NonogramPack, type NonogramSave, type QuickDescriptor,
} from './contracts.js'
import { hintStateFrom } from './hint-state.js'
import { fromColorPicture, fromPicture, isColorPuzzle, pictureColors } from './puzzles.js'
import {
  chapterTitle, displayTime, effectivePreferences, formatTemplate, generateWithWorker, levelTitle, newGameLevel,
  packLocationFor, packTitle, prepareInitialSave, prepareLevel, prepareSeedLevel, seedDescriptor, shareCode, translator,
} from '../runtime/helpers.js'

const V1_SEED = '11111111-1111-4111-8111-111111111111'
const V2_SEED = '22222222-2222-4222-8222-222222222222'
const COLOR_SEED = '33333333-3333-4333-8333-333333333333'
const V1_CLASSIC_ID = 'nonograms-quick-03c320aa59fc2c59ee6b2381b8e34473'
const V1_COLOR_ID = 'nonograms-quick-e027970cd25b23746c67ff5ac4ef9548'
const V2_EASY_ID = 'nonograms-quick-0bb95c3c6d50a6c47cdecdce6242a30f'

// Fixed AVS1 payloads in the pre-Phase-5 shape. Their ids and content are the
// frozen v1/v2 generator outputs; the v2 title change must not alter them.
const v1ClassicCode = 'AVS1.eyJnYW1lIjoibm9ub2dyYW1zIiwidmVyc2lvbiI6MSwic2VlZCI6IjExMTExMTExLTExMTEtNDExMS04MTExLTExMTExMTExMTExMSIsImJvYXJkIjp7ImRpZmZpY3VsdHkiOiJFYXN5Iiwic2l6ZSI6NSwidmFyaWF0aW9uIjoiY2xhc3NpYyJ9LCJvcHRpb25zIjp7Im5vbm9ncmFtSGludHMiOnRydWUsIm5vbm9ncmFtVGltZXIiOnRydWV9fQ'
const v1ColorCode = 'AVS1.eyJnYW1lIjoibm9ub2dyYW1zIiwidmVyc2lvbiI6MSwic2VlZCI6IjMzMzMzMzMzLTMzMzMtNDMzMy04MzMzLTMzMzMzMzMzMzMzMyIsImJvYXJkIjp7ImRpZmZpY3VsdHkiOiJFYXN5Iiwic2l6ZSI6NSwidmFyaWF0aW9uIjoiY29sb3IifSwib3B0aW9ucyI6eyJub25vZ3JhbUhpbnRzIjp0cnVlLCJub25vZ3JhbVRpbWVyIjp0cnVlfX0'
const v2EasyCode = 'AVS1.eyJnYW1lIjoibm9ub2dyYW1zIiwidmVyc2lvbiI6Miwic2VlZCI6IjIyMjIyMjIyLTIyMjItNDIyMi04MjIyLTIyMjIyMjIyMjIyMiIsImJvYXJkIjp7ImRpZmZpY3VsdHkiOiJFYXN5In0sIm9wdGlvbnMiOnsibm9ub2dyYW1IaW50cyI6dHJ1ZSwibm9ub2dyYW1UaW1lciI6dHJ1ZX19'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const classicPicture = ['..#..', '..#..', '#####', '..#..', '..#..']
const colorPicture = ['..oo.', '.obbo', '.obbo', '..oo.', '.ggg.']
const classicPuzzle = fromPicture(classicPicture)
const colorPuzzle = fromColorPicture(colorPicture, pictureColors(colorPicture))

const classicLevel: NonogramLevel = {
  game: 'nonograms', id: 'fixture-classic', revision: 1, ruleset: 1, title: 'Fixture Classic',
  source: 'Creator', content: classicPuzzle,
}
const colorLevel: NonogramLevel = {
  game: 'nonograms', id: 'fixture-color', revision: 1, ruleset: 1, title: 'Fixture Color',
  source: 'Creator', content: colorPuzzle,
}

const builtIn = nonogramBuiltInPacks[1]!
const pack = { id: builtIn.id, revision: builtIn.revision, builtIn: true, data: builtIn.data } as unknown as NonogramPack
const packLevels = nonogramLevels(pack)

function fakeInit(overrides: Record<string, unknown> = {}) {
  return {
    type: 'init', protocolVersion: 2, instanceId: 'instance', attemptId: 'attempt', mode: 'gameplay',
    gameId: 'nonograms', level: undefined, pack: undefined, initialState: undefined,
    preferences: {}, playOptions: {}, reader: false, reducedMotion: false, themeMode: 'light',
    testMode: false, allowNewGame: true, challenge: false, replay: false,
    capabilities: { reset: true, seedSharing: true, playSeed: true },
    controls: { back: true, autoSolve: true, reset: true, share: true, pauseResume: true },
    theme: { className: 'nonogram-theme', palette: { light: {}, dark: {} } },
    locale: 'en', defaultLocale: 'en', locales: { en: {}, nl: {} }, platformLabels: {},
    resources: {}, workers: {},
    ...overrides,
  } as unknown as RuntimeInit
}

function v1(descriptor: QuickDescriptor) {
  if (descriptor.version !== 1) throw new Error('expected a v1 descriptor')
  return descriptor
}

function v2(descriptor: QuickDescriptor) {
  if (descriptor.version !== 2) throw new Error('expected a v2 descriptor')
  return descriptor
}

test('runtime translations resolve platform labels, game locales and ICU plurals', () => {
  assert.equal(formatTemplate('{count, plural, one {# color} other {# colors}}', { count: 1 }, 'en'), '1 color')
  assert.equal(formatTemplate('{count, plural, one {# color} other {# colors}}', { count: 3 }, 'en'), '3 colors')
  assert.equal(formatTemplate('{count, plural, one {# color} other {# colors}}', { count: 0 }, 'en'), '0 colors')
  assert.equal(formatTemplate('{count, plural, one {# kleur} other {# kleuren}}', { count: 1 }, 'nl'), '1 kleur')
  assert.equal(formatTemplate('{count, plural, one {# kleur} other {# kleuren}}', { count: 2 }, 'nl'), '2 kleuren')
  assert.equal(formatTemplate('Fill row {row}, column {column}.', { row: 2, column: 4 }, 'en'), 'Fill row 2, column 4.')
  assert.equal(formatTemplate('Plain {missing}', undefined, 'en'), 'Plain {missing}')

  const init = fakeInit({
    platformLabels: { Classic: 'Platform Classic', Colors: 'Platform Colors' },
    locales: {
      en: { 'Cockatoo Egg': 'Cockatoo Egg', 'Nest Hollow': 'Nest Hollow' },
      nl: { 'Cockatoo Egg': 'Kaketoe-ei' },
    },
    locale: 'nl', defaultLocale: 'en',
  })
  const t = translator(init)
  assert.equal(t('Classic'), 'Platform Classic')
  assert.equal(t('Cockatoo Egg'), 'Kaketoe-ei')
  assert.equal(t('Nest Hollow'), 'Nest Hollow')
  assert.equal(t('Unknown copy'), 'Unknown copy')
  assert.equal(t('{count, plural, one {# color} other {# colors}}', { count: 2 }), '2 colors')
})

test('effective preferences default both Nonogram switches on and read booleans only', () => {
  assert.deepEqual(effectivePreferences(fakeInit()), { nonogramHints: true, nonogramTimer: true })
  assert.deepEqual(effectivePreferences(fakeInit({ preferences: { nonogramHints: false, nonogramTimer: false } })),
    { nonogramHints: false, nonogramTimer: false })
  assert.deepEqual(effectivePreferences(fakeInit({ preferences: { nonogramHints: 'off', nonogramTimer: 0, other: false } })),
    { nonogramHints: true, nonogramTimer: true })
  assert.deepEqual(effectivePreferences(fakeInit({ preferences: { nonogramHints: true, nonogramTimer: false } })),
    { nonogramHints: true, nonogramTimer: false })
})

test('displayTime formats elapsed milliseconds as minutes and seconds', () => {
  assert.equal(displayTime(0), '0:00')
  assert.equal(displayTime(999), '0:00')
  assert.equal(displayTime(65_000), '1:05')
  assert.equal(displayTime(3_600_000), '60:00')
})

test('level, pack and chapter titles translate built-in and generated copy only', () => {
  const init = fakeInit({
    platformLabels: { Classic: 'Klassiek', Color: 'Kleur' },
    locales: {
      en: {
        'Cockatoo Egg': 'Cockatoo Egg', 'In the Nest Hollow': 'In the Nest Hollow',
        'Sulphur-crested Cockatoos': 'Sulphur-crested Cockatoos',
      },
      nl: {
        'Cockatoo Egg': 'Kaketoe-ei', 'In the Nest Hollow': 'In het nesthol',
        'Sulphur-crested Cockatoos': 'Zwavelkuifkaketoes',
      },
    },
    locale: 'nl', defaultLocale: 'en',
  })
  assert.equal(levelTitle(init, { ...classicLevel, source: 'Built-in', title: 'Cockatoo Egg' }), 'Kaketoe-ei')
  assert.equal(levelTitle(init, { ...classicLevel, source: 'Generated', title: 'Classic' }), 'Klassiek')
  assert.equal(levelTitle(init, { ...classicLevel, source: 'Generated', title: 'Color' }), 'Kleur')
  assert.equal(levelTitle(init, { ...classicLevel, source: 'Generated', title: 'Random puzzle' }), 'Random puzzle')
  assert.equal(levelTitle(init, { ...classicLevel, source: 'Creator', title: 'Cockatoo Egg' }), 'Cockatoo Egg')
  assert.equal(packTitle(init, pack), 'Zwavelkuifkaketoes')
  assert.equal(chapterTitle(init, pack, 'In the Nest Hollow'), 'In het nesthol')
  const creatorPack = { ...pack, builtIn: false }
  assert.equal(packTitle(init, creatorPack), 'Sulphur-crested Cockatoos')
  assert.equal(chapterTitle(init, creatorPack, 'In the Nest Hollow'), 'In the Nest Hollow')
})

test('packLocationFor resolves the pack stop, chapter and effective per-level rules', () => {
  const init = fakeInit({ pack, locale: 'nl', locales: { nl: { 'In the Nest Hollow': 'In het nesthol' }, en: {} } })
  const first = packLevels[0]!
  const location = packLocationFor(init, first)
  assert.ok(location)
  assert.equal(location.pack, pack)
  assert.equal(location.location.chapter.id, 'chapter-1')
  assert.equal(location.location.chapterIndex, 0)
  assert.equal(location.location.chapterStop, 1)
  assert.equal(location.location.entry.title, 'Cockatoo Egg')
  assert.deepEqual(location.rules, { inOrder: true })
  assert.equal(chapterTitle(init, location.pack, location.location.chapter.title), 'In het nesthol')

  // Stop 23 hides clue conflicts; stop 42 always shows the timer.
  const hidden = packLevels[22]!
  assert.equal(hidden.title, 'Wheelbarrow')
  assert.deepEqual(packLocationFor(init, hidden)?.rules, { inOrder: true, hideClueConflicts: true })
  const timed = packLevels[41]!
  assert.equal(timed.title, 'Parted Reeds')
  assert.deepEqual(packLocationFor(init, timed)?.rules, { inOrder: true, timeTrial: true })

  assert.equal(packLocationFor(init, { ...first, pack: undefined }), undefined)
  assert.equal(packLocationFor(fakeInit(), first), undefined)
  assert.equal(packLocationFor(init, { ...first, pack: { ...first.pack!, stop: 9_999 } }), undefined)
})

test('previously shared AVS1 v1 and v2 codes replay their exact historical levels and share codes', async () => {
  const fixtures = [
    {
      name: 'v1 Classic',
      code: v1ClassicCode,
      descriptor: { seed: V1_SEED, size: 5, difficulty: 'Easy', variation: 'classic', version: 1 },
      id: V1_CLASSIC_ID, title: 'Random puzzle', generatorVersion: 1, difficulty: 'Easy', color: false,
      content: {
        rows: [[1, 1, 1], [5], [1, 1], [1], [3, 1]],
        columns: [[3, 1], [1, 2], [2, 1], [1], [3, 1]],
      },
    },
    {
      name: 'v1 Color',
      code: v1ColorCode,
      descriptor: { seed: COLOR_SEED, size: 5, difficulty: 'Easy', variation: 'color', version: 1 },
      id: V1_COLOR_ID, title: 'Color', generatorVersion: 1, difficulty: 'Easy', color: true,
      content: {
        colors: ['blue', 'orange'],
        rows: [
          [], [],
          [{ length: 2, color: 'blue' }],
          [{ length: 1, color: 'orange' }],
          [{ length: 2, color: 'orange' }, { length: 1, color: 'orange' }],
        ],
        columns: [
          [{ length: 1, color: 'blue' }, { length: 1, color: 'orange' }],
          [{ length: 1, color: 'blue' }, { length: 1, color: 'orange' }],
          [], [],
          [{ length: 2, color: 'orange' }],
        ],
      },
    },
    {
      name: 'v2 Classic',
      code: v2EasyCode,
      descriptor: { seed: V2_SEED, difficulty: 'Easy', version: 2 },
      id: V2_EASY_ID, title: 'Classic', generatorVersion: 2, difficulty: 'Easy', color: false,
      content: {
        rows: [[5], [1, 1], [2, 1], [1, 2], [1, 3]],
        columns: [[1, 2], [3], [1, 3], [1, 2], [3, 1]],
      },
    },
  ] as const
  const shareInit = fakeInit({ preferences: { nonogramHints: true, nonogramTimer: true } })
  for (const fixture of fixtures) {
    assert.deepEqual(seedDescriptor(fakeInit(), { code: fixture.code }), fixture.descriptor, fixture.name)
    const level = await prepareSeedLevel(fakeInit({ mode: 'seed-review', seedInput: { code: fixture.code } }))
    assert.equal(level.id, fixture.id, fixture.name)
    assert.equal(level.title, fixture.title, fixture.name)
    assert.equal(level.generatorVersion, fixture.generatorVersion, fixture.name)
    assert.equal(level.difficulty, fixture.difficulty, fixture.name)
    assert.equal(level.source, 'Generated', fixture.name)
    assert.equal(level.revision, 1, fixture.name)
    assert.equal(level.ruleset, 1, fixture.name)
    assert.equal(level.seed, fixture.descriptor.seed, fixture.name)
    assert.equal(isColorPuzzle(level.content), fixture.color, fixture.name)
    assert.deepEqual(level.content, fixture.content, fixture.name)
    // Sharing the regenerated level reproduces the historical payload exactly.
    assert.equal(shareCode(shareInit, level), fixture.code, fixture.name)
  }
})

test('share codes carry the level version board and current effective play options', async () => {
  const classic = await prepareSeedLevel(fakeInit({ mode: 'seed-review', seedInput: { code: v1ClassicCode } }))
  const optionsOff = fakeInit({ preferences: { nonogramHints: false, nonogramTimer: true } })
  const classicCode = shareCode(optionsOff, classic)
  assert.ok(classicCode)
  assert.deepEqual(parseSeedCode(classicCode, 'nonograms'), {
    ok: true,
    value: {
      game: 'nonograms', version: 1, seed: V1_SEED,
      board: { size: 5, difficulty: 'Easy', variation: 'classic' },
      options: { nonogramHints: false, nonogramTimer: true },
    },
  })

  const color = await prepareSeedLevel(fakeInit({ mode: 'seed-review', seedInput: { code: v1ColorCode } }))
  assert.deepEqual(parseSeedCode(shareCode(fakeInit(), color)!, 'nonograms'), {
    ok: true,
    value: {
      game: 'nonograms', version: 1, seed: COLOR_SEED,
      board: { size: 5, difficulty: 'Easy', variation: 'color' },
      options: { nonogramHints: true, nonogramTimer: true },
    },
  })

  const tiered = await prepareSeedLevel(fakeInit({ mode: 'seed-review', seedInput: { code: v2EasyCode } }))
  assert.deepEqual(parseSeedCode(shareCode(fakeInit(), tiered)!, 'nonograms'), {
    ok: true,
    value: {
      game: 'nonograms', version: 2, seed: V2_SEED, board: { difficulty: 'Easy' },
      options: { nonogramHints: true, nonogramTimer: true },
    },
  })

  // Authored, challenge and seedless levels are not shareable.
  assert.equal(shareCode(fakeInit(), { ...classic, source: 'Built-in' }), undefined)
  assert.equal(shareCode(fakeInit(), { ...classic, source: 'Challenge' }), undefined)
  assert.equal(shareCode(fakeInit(), { ...classic, source: 'Creator' }), undefined)
  assert.equal(shareCode(fakeInit(), { ...classic, seed: null }), undefined)
  assert.equal(shareCode(fakeInit(), { ...classic, seed: undefined }), undefined)
  assert.equal(shareCode(fakeInit(), { ...tiered, difficulty: 'Impossible' as never }), undefined)
  assert.equal(shareCode(fakeInit(), { ...classic, difficulty: 'Genius' as never }), undefined)
  assert.equal(shareCode(fakeInit(), { ...tiered, content: color.content }), undefined)
})

test('seed codes validate game, version, board fields and unknown keys', () => {
  const init = fakeInit()
  const invalid = /seed_invalid_options|seed_invalid-options/
  const code = (payload: Parameters<typeof formatSeedCode>[0]) => formatSeedCode(payload)
  assert.throws(() => seedDescriptor(init, { code: 'not-a-code' }), /seed_malformed/)
  assert.throws(() => seedDescriptor(init, { code: code({ game: 'sudoku', version: 1, seed: V1_SEED, board: { size: 5, difficulty: 'Easy' }, options: {} }) }), /seed_wrong-game/)
  assert.throws(() => seedDescriptor(init, { code: code({ game: 'nonograms', version: 3, seed: V1_SEED, board: { difficulty: 'Easy' }, options: {} }) }), /seed_unsupported-version/)
  assert.throws(() => seedDescriptor(init, { code: code({ game: 'nonograms', version: 1, seed: V1_SEED, board: { size: 5, difficulty: 'Easy', grid: 10 }, options: {} }) }), invalid)
  assert.throws(() => seedDescriptor(init, { code: code({ game: 'nonograms', version: 1, seed: V1_SEED, board: { difficulty: 'Easy' }, options: {} }) }), invalid)
  assert.throws(() => seedDescriptor(init, { code: code({ game: 'nonograms', version: 1, seed: V1_SEED, board: { size: 5, difficulty: 'Genius' }, options: {} }) }), invalid)
  assert.throws(() => seedDescriptor(init, { code: code({ game: 'nonograms', version: 1, seed: V1_SEED, board: { size: 5, difficulty: 'Easy', variation: 'sepia' }, options: {} }) }), invalid)
  assert.throws(() => seedDescriptor(init, { code: code({ game: 'nonograms', version: 1, seed: V1_SEED, board: { size: '5', difficulty: 'Easy' }, options: {} }) }), invalid)
  assert.throws(() => seedDescriptor(init, { code: code({ game: 'nonograms', version: 2, seed: V1_SEED, board: { difficulty: 'Easy', size: 10 }, options: {} }) }), invalid)
  assert.throws(() => seedDescriptor(init, { code: code({ game: 'nonograms', version: 2, seed: V1_SEED, board: { difficulty: 'Easy', variation: 'classic' }, options: {} }) }), invalid)
  assert.throws(() => seedDescriptor(init, { code: code({ game: 'nonograms', version: 2, seed: V1_SEED, board: {}, options: {} }) }), invalid)
  assert.throws(() => seedDescriptor(init, { code: code({ game: 'nonograms', version: 2, seed: V1_SEED, board: { difficulty: 'Impossible' }, options: {} }) }), invalid)

  // Variation is optional on a v1 code and defaults to Classic.
  const noVariation = code({ game: 'nonograms', version: 1, seed: V1_SEED, board: { size: 5, difficulty: 'Easy' }, options: {} })
  assert.deepEqual(seedDescriptor(init, { code: noVariation }),
    { seed: V1_SEED, size: 5, difficulty: 'Easy', variation: 'classic', version: 1 })
})

test('raw seed inputs map Quick Play and replay options to v1 or v2 descriptors', () => {
  const init = fakeInit()
  const quick = v2(seedDescriptor(init, { board: { variation: 'classic', difficulty: 'Medium', size: 10 } }))
  assert.equal(quick.difficulty, 'Medium')
  assert.match(quick.seed, uuid)
  assert.equal('size' in quick, false)
  const extreme = v2(seedDescriptor(init, { board: { variation: 'classic', difficulty: 'Extreme', size: 15 } }))
  assert.equal(extreme.difficulty, 'Extreme')
  assert.equal('size' in extreme, false)
  const defaults = v2(seedDescriptor(init, { board: {} }))
  assert.equal(defaults.difficulty, 'Medium')
  assert.match(defaults.seed, uuid)
  const noBoard = v2(seedDescriptor(init, {}))
  assert.equal(noBoard.difficulty, 'Medium')
  assert.notEqual(noBoard.seed, defaults.seed)
  const fixed = v2(seedDescriptor(init, { seed: 'fixed-seed', board: { difficulty: 'Hard' } }))
  assert.equal(fixed.seed, 'fixed-seed')
  assert.equal(fixed.difficulty, 'Hard')

  const classicV1 = v1(seedDescriptor(init, {
    seed: 'raw-v1', version: 1, board: { variation: 'classic', difficulty: 'Hard', size: 10 },
  }))
  assert.deepEqual(classicV1, { seed: 'raw-v1', size: 10, difficulty: 'Hard', variation: 'classic', version: 1 })
  const colorV1 = v1(seedDescriptor(init, {
    seed: 'raw-color', board: { variation: 'color', difficulty: 'Easy', size: 5 },
  }))
  assert.deepEqual(colorV1, { seed: 'raw-color', size: 5, difficulty: 'Easy', variation: 'color', version: 1 })

  // A code takes precedence over raw replay/Quick Play fields.
  const fromCode = v2(seedDescriptor(init, {
    code: v2EasyCode, board: { variation: 'color', difficulty: 'Hard', size: 15 },
  }))
  assert.deepEqual(fromCode, { seed: V2_SEED, difficulty: 'Easy', version: 2 })

  const invalid = /seed_invalid_options|seed_invalid-options/
  assert.throws(() => seedDescriptor(init, { version: 3, board: { difficulty: 'Easy' } }), /seed_unsupported-version/)
  assert.throws(() => seedDescriptor(init, { board: { variation: 'sepia', difficulty: 'Easy' } }), invalid)
  assert.throws(() => seedDescriptor(init, { board: { variation: 'color', difficulty: 'Easy' } }), invalid)
  assert.throws(() => seedDescriptor(init, { board: { variation: 'color', difficulty: 'Extreme', size: 5 } }), invalid)
  assert.throws(() => seedDescriptor(init, { board: { variation: 'classic', difficulty: 'Impossible' } }), invalid)
  assert.throws(() => seedDescriptor(init, { board: { variation: 'classic', difficulty: 'Easy', grid: 5 } }), invalid)
  assert.throws(() => seedDescriptor(init, { version: 1, board: { variation: 'classic', difficulty: 'Easy' } }), invalid)
  assert.throws(() => seedDescriptor(init, { version: 1, board: { variation: 'classic', difficulty: 'Genius', size: 5 } }), invalid)
  assert.throws(() => seedDescriptor(init, { version: 2, board: { variation: 'color', difficulty: 'Easy', size: 5 } }), invalid)
})

test('prepareLevel reuses approved levels and prepareSeedLevel generates through the helper', async () => {
  const existing = { ...classicLevel, id: 'approved-level' }
  assert.equal(await prepareLevel(fakeInit({ mode: 'gameplay', level: existing })), existing)
  await assert.rejects(() => prepareLevel(fakeInit({ mode: 'gameplay' })), /level_missing/)

  const fromCode = await prepareLevel(fakeInit({ mode: 'seed-review', seedInput: { code: v2EasyCode } }))
  assert.equal(fromCode.id, V2_EASY_ID)
  assert.equal(fromCode.title, 'Classic')
  assert.equal(fromCode.seed, V2_SEED)
  assert.deepEqual(fromCode.presentation, {
    version: 1,
    facts: [{ key: 'gridSize', value: '5x5', format: 'text' }],
  }, 'a locally prepared level carries the same facts as a server-materialized one')

  const fromRaw = await prepareSeedLevel(fakeInit({
    mode: 'seed-review', seedInput: { seed: V2_SEED, board: { difficulty: 'Easy' } },
  }))
  assert.equal(fromRaw.id, V2_EASY_ID)
  assert.equal(fromRaw.seed, V2_SEED)

  // An empty seed input prepares a random v2 Medium level.
  const random = await prepareSeedLevel(fakeInit({ mode: 'seed-review' }))
  assert.equal(random.generatorVersion, 2)
  assert.equal(random.difficulty, 'Medium')
  assert.match(random.seed ?? '', uuid)

  // Quick Play Classic ignores the legacy size; Color keeps its v1 size.
  const quickClassic = await prepareLevel(fakeInit({
    mode: 'seed-review', seedInput: { board: { variation: 'classic', difficulty: 'Easy', size: 15 } },
  }))
  assert.equal(quickClassic.generatorVersion, 2)
  assert.equal(quickClassic.difficulty, 'Easy')
  assert.equal(quickClassic.title, 'Classic')
  assert.equal(quickClassic.content.rows.length, 5)
  const quickColor = await prepareLevel(fakeInit({
    mode: 'seed-review', seedInput: { board: { variation: 'color', difficulty: 'Easy', size: 5 } },
  }))
  assert.equal(quickColor.generatorVersion, 1)
  assert.equal(quickColor.title, 'Color')
  assert.equal(quickColor.difficulty, 'Easy')
  assert.ok(isColorPuzzle(quickColor.content))
  assert.deepEqual(quickColor.presentation, {
    version: 1,
    facts: [
      { key: 'gridSize', value: '5x5', format: 'text' },
      { key: 'colors', value: quickColor.content.colors.length, format: 'number' },
    ],
  })

  // A seed code wins over raw board fields.
  const codeWins = await prepareSeedLevel(fakeInit({
    mode: 'seed-review', seedInput: { code: v2EasyCode, board: { difficulty: 'Hard', variation: 'color', size: 15 } },
  }))
  assert.equal(codeWins.id, V2_EASY_ID)
})

test('newGameLevel mirrors the legacy new-game choices for v2, v1 Classic and Color', async () => {
  const init = fakeInit({ mode: 'gameplay' })
  const baseV2 = await prepareSeedLevel(fakeInit({ mode: 'seed-review', seedInput: { code: v2EasyCode } }))
  const baseClassic = await prepareSeedLevel(fakeInit({ mode: 'seed-review', seedInput: { code: v1ClassicCode } }))
  const baseColor = await prepareSeedLevel(fakeInit({ mode: 'seed-review', seedInput: { code: v1ColorCode } }))

  const nextV2 = await newGameLevel(init, baseV2)
  assert.equal(nextV2.generatorVersion, 2)
  assert.equal(nextV2.difficulty, 'Easy')
  assert.equal(nextV2.title, 'Classic')
  assert.equal(nextV2.source, 'Generated')
  assert.equal(nextV2.content.rows.length, 5)
  assert.match(nextV2.seed ?? '', uuid)
  assert.notEqual(nextV2.seed, baseV2.seed)
  assert.notEqual(nextV2.id, baseV2.id)

  const nextClassic = await newGameLevel(init, baseClassic)
  assert.equal(nextClassic.generatorVersion, 1)
  assert.equal(nextClassic.title, 'Random puzzle')
  assert.equal(nextClassic.difficulty, 'Easy')
  assert.equal(nextClassic.content.rows.length, 5)
  assert.equal(isColorPuzzle(nextClassic.content), false)
  assert.match(nextClassic.seed ?? '', uuid)
  assert.notEqual(nextClassic.seed, baseClassic.seed)

  const nextColor = await newGameLevel(init, baseColor)
  assert.equal(nextColor.generatorVersion, 1)
  assert.equal(nextColor.title, 'Color')
  assert.equal(nextColor.difficulty, 'Easy')
  assert.equal(nextColor.content.rows.length, 5)
  assert.ok(isColorPuzzle(nextColor.content))
  assert.match(nextColor.seed ?? '', uuid)
  assert.notEqual(nextColor.seed, baseColor.seed)
})

test('prepareInitialSave creates attempts with captured options and pack revision', () => {
  const created = prepareInitialSave(fakeInit({ playOptions: { nonogramHints: false, nonogramTimer: true } }), classicLevel)
  assert.equal(created.game, 'nonograms')
  assert.equal(created.level, classicLevel.id)
  assert.equal(created.levelRevision, classicLevel.revision)
  assert.equal(created.ruleset, 1)
  assert.equal(created.format, 1)
  assert.deepEqual(created.board, Array(25).fill(0))
  assert.deepEqual(created.undo, [])
  assert.equal(created.elapsedMs, 0)
  assert.equal(created.completed, false)
  assert.deepEqual(created.playOptions, { nonogramHints: false, nonogramTimer: true })

  const colorCreated = prepareInitialSave(fakeInit(), colorLevel)
  assert.equal(colorCreated.format, 2)
  assert.equal(colorCreated.board.length, 25)

  const packLevel = packLevels[0]!
  const withPack = prepareInitialSave(fakeInit({ pack }), packLevel)
  assert.equal(withPack.level, packLevel.id)
  assert.equal(withPack.packRevision, pack.revision)
})

test('prepareInitialSave reuses a matching save and rejects a different level', () => {
  const existing: NonogramSave = {
    game: 'nonograms', level: classicLevel.id, levelRevision: classicLevel.revision, ruleset: 1, format: 1,
    board: Array(25).fill(0).map((_, index) => index === 0 ? 1 : 0), undo: [Array(25).fill(0)],
    elapsedMs: 4_321, completed: false, hintsUsed: 2, hintCooldownUntil: 50_000, packRevision: 1,
    playOptions: { nonogramHints: false },
  }
  const prepared = prepareInitialSave(fakeInit({ initialState: existing }), classicLevel)
  assert.deepEqual(prepared.board, existing.board)
  assert.deepEqual(prepared.undo, existing.undo)
  assert.equal(prepared.elapsedMs, 4_321)
  assert.equal(prepared.hintsUsed, 2)
  assert.equal(prepared.hintCooldownUntil, 50_000)
  assert.equal(prepared.packRevision, 1)
  assert.deepEqual(prepared.playOptions, { nonogramHints: false })

  for (const [label, bad] of [
    ['game', { ...existing, game: 'sudoku' }],
    ['level', { ...existing, level: 'other-level' }],
    ['revision', { ...existing, levelRevision: existing.levelRevision + 1 }],
    ['ruleset', { ...existing, ruleset: 2 }],
  ] as const) {
    assert.throws(() => prepareInitialSave(fakeInit({ initialState: bad }), classicLevel),
      /save_level_mismatch/, label)
  }
})

test('gameplay resumes a paused hint cooldown while review keeps the saved pause state', () => {
  const hintState = hintStateFrom({
    deduction: {
      orientation: 'row', line: 0, indexes: [0, 1, 2, 3, 4], technique: 'full', width: 5,
      forced: [0, 1, 2, 3, 4].map(index => ({ index, value: 1 })),
    },
    stage: 1, revealed: 2,
  }, true)
  const paused: NonogramSave = {
    game: 'nonograms', level: classicLevel.id, levelRevision: classicLevel.revision, ruleset: 1, format: 1,
    board: Array(25).fill(0), undo: [], elapsedMs: 1_000, completed: false,
    hintCooldownUntil: 5_000, hintCooldownPausedAt: 1_000, hintState,
  }
  const before = Date.now()
  const gameplay = prepareInitialSave(fakeInit({ mode: 'gameplay', initialState: paused }), classicLevel)
  assert.equal(gameplay.hintCooldownPausedAt, undefined)
  assert.ok((gameplay.hintCooldownUntil ?? 0) >= before + 3_900)
  assert.ok((gameplay.hintCooldownUntil ?? 0) <= Date.now() + 4_100)
  assert.equal(hintCooldownRemaining(gameplay, Date.now()) > 0, true)
  assert.deepEqual(gameplay.hintState, hintState)

  const review = prepareInitialSave(fakeInit({ mode: 'review', initialState: paused }), classicLevel)
  assert.equal(review.hintCooldownPausedAt, 1_000)
  assert.equal(review.hintCooldownUntil, 5_000)
  assert.equal(hintCooldownRemainingWhilePaused(review, Date.now()), 4_000)
  assert.deepEqual(review.hintState, hintState)
})

test('historical pre-hint saves prepare without inventing hint state', () => {
  const historical = {
    game: 'nonograms', level: classicLevel.id, levelRevision: classicLevel.revision, ruleset: 1, format: 1,
    board: Array(25).fill(0), undo: [], elapsedMs: 1_234, completed: false,
    hintsUsed: 1, hintCooldownUntil: 99_000,
  }
  const prepared = prepareInitialSave(fakeInit({ mode: 'gameplay', initialState: historical }), classicLevel)
  assert.equal(prepared.hintState, undefined)
  assert.equal(prepared.hintCooldownPausedAt, undefined)
  assert.equal(prepared.hintsUsed, 1)
  assert.equal(prepared.hintCooldownUntil, 99_000)
  assert.equal(prepared.elapsedMs, 1_234)
  assert.deepEqual(prepared.board, historical.board)
})

class FakeWorker {
  static instances: FakeWorker[] = []
  static handler: (request: QuickDescriptor & { id?: string }) => Promise<unknown> =
    async request => ({ id: request.id, level: await quickNonogram(request) })
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  onmessageerror: (() => void) | null = null
  terminated = false
  posted: unknown
  constructor(readonly url: string) {
    FakeWorker.instances.push(this)
  }
  postMessage(request: QuickDescriptor & { id?: string }) {
    this.posted = request
    void FakeWorker.handler(request).then(reply => {
      if (!this.terminated) this.onmessage?.({ data: reply })
    }, () => {
      if (!this.terminated) this.onerror?.()
    })
  }
  terminate() {
    this.terminated = true
  }
}

test('the declared quick-play worker prepares levels and reports generation errors', async () => {
  const global = globalThis as { self?: unknown }
  const original = global.self
  const replies: unknown[] = []
  let resolveReply: ((value: Record<string, unknown>) => void) | undefined
  const scope = {
    onmessage: null as ((event: { data: Record<string, unknown> & { id?: string } }) => void) | null,
    postMessage: (value: unknown) => {
      replies.push(value)
      resolveReply?.(value as Record<string, unknown>)
    },
  }
  try {
    global.self = scope
    await import('../runtime/worker/quick-play.js')
    assert.equal(typeof scope.onmessage, 'function')
    const nextReply = () => new Promise<Record<string, unknown>>(resolve => { resolveReply = resolve })

    let pending = nextReply()
    scope.onmessage!({ data: { id: 'request-1', seed: V2_SEED, difficulty: 'Easy', version: 2 } })
    const prepared = await pending as { id?: unknown; level?: NonogramLevel }
    assert.equal(prepared.id, 'request-1')
    assert.equal(prepared.level?.id, V2_EASY_ID)
    assert.equal(prepared.level?.title, 'Classic')

    pending = nextReply()
    scope.onmessage!({ data: { id: 'request-2', seed: V2_SEED, difficulty: 'Impossible', version: 2 } })
    const failed = await pending as { id?: unknown; error?: unknown }
    assert.equal(failed.id, 'request-2')
    assert.equal(typeof failed.error, 'string')
    assert.ok(String(failed.error).length > 0)
    assert.equal(replies.length, 2)
  } finally {
    global.self = original
  }
})

test('generateWithWorker runs the declared Blob worker and maps its replies', async () => {
  const global = globalThis as { Worker?: unknown }
  const original = global.Worker
  try {
    global.Worker = FakeWorker
    FakeWorker.instances = []
    FakeWorker.handler = async request => ({ id: request.id, level: await quickNonogram(request) })
    const init = fakeInit({ workers: { 'nonogram-quick-play': 'self.onmessage = () => {}' } })
    const level = await generateWithWorker(init, { seed: V2_SEED, difficulty: 'Easy', version: 2 })
    assert.equal(level.id, V2_EASY_ID)
    assert.equal(FakeWorker.instances.length, 1)
    const worker = FakeWorker.instances[0]!
    assert.equal(worker.terminated, true)
    assert.ok(worker.url.startsWith('blob:'))
    assert.equal((worker.posted as { id?: unknown } | undefined)?.id, 'generate')
    assert.deepEqual(worker.posted, { id: 'generate', seed: V2_SEED, difficulty: 'Easy', version: 2 })

    // Seed review prepares through the same worker.
    const seeded = await prepareLevel(fakeInit({
      mode: 'seed-review', seedInput: { code: v2EasyCode },
      workers: { 'nonogram-quick-play': 'worker-source' },
    }))
    assert.equal(seeded.id, V2_EASY_ID)
    assert.equal(FakeWorker.instances.length, 2)

    // A worker error reply falls back to the same deterministic generator on
    // the main thread; the worker is still torn down.
    FakeWorker.handler = async request => ({ id: request.id, error: 'generation_failed' })
    const fallback = await generateWithWorker(init, { seed: V2_SEED, difficulty: 'Easy', version: 2 })
    assert.equal(fallback.id, V2_EASY_ID)
    assert.equal(FakeWorker.instances.at(-1)?.terminated, true)

    // A worker that crashes during startup also falls back.
    FakeWorker.handler = async () => { throw new Error('worker_failed') }
    const afterCrash = await generateWithWorker(init, { seed: V2_SEED, difficulty: 'Easy', version: 2 })
    assert.equal(afterCrash.id, V2_EASY_ID)

    // A missing worker source runs the generator directly.
    const direct = await generateWithWorker(fakeInit({ workers: {} }),
      { seed: V2_SEED, difficulty: 'Easy', version: 2 })
    assert.equal(direct.id, V2_EASY_ID)

    // If the browser blocks worker construction, the same fallback prepares it.
    global.Worker = class { constructor() { throw new Error('worker_blocked') } }
    const blocked = await generateWithWorker(init, { seed: V2_SEED, difficulty: 'Easy', version: 2 })
    assert.equal(blocked.id, V2_EASY_ID)

    // When both the worker and main-thread generator fail, the error surfaces.
    global.Worker = FakeWorker
    FakeWorker.handler = async request => ({ id: request.id, error: 'generation_failed' })
    await assert.rejects(() => generateWithWorker(init,
      { seed: V2_SEED, difficulty: 'Impossible' as never, version: 2 }), /generation_failed/)
  } finally {
    global.Worker = original
  }
})
