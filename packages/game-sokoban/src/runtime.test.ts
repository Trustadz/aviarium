import assert from 'node:assert/strict'
import test from 'node:test'
import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import { formatSeedCode } from '../../game-sdk/src/seed-code.js'
import { prepareLevel } from '../runtime/helpers.js'
import { quickSokoban, sokobanGeneratorVersion, type SokobanLevel } from './contracts.js'

function init(overrides: Record<string, unknown> = {}) {
  return { mode: 'seed-review', level: null, ...overrides } as unknown as RuntimeInit
}

test('preparation reuses existing approved level data without regenerating it', () => {
  const existing = quickSokoban('approved-seed', 'Hard')
  assert.equal(prepareLevel(init({ level: existing, seedInput: { seed: 'ignored' } })), existing)
})

test('preparation generates from a raw seed, version and board options', () => {
  const level = prepareLevel(init({ seedInput: {
    seed: 'raw-seed', version: sokobanGeneratorVersion, board: { difficulty: 'Medium' },
  } })) as SokobanLevel
  assert.equal(level.seed, 'raw-seed')
  assert.equal(level.difficulty, 'Medium')
  assert.equal(level.generatorVersion, sokobanGeneratorVersion)
  assert.equal(level.source, 'Generated')
  assert.deepEqual(level.content, quickSokoban('raw-seed', 'Medium').content)
  assert.equal((prepareLevel(init({ seedInput: { seed: 'raw-default' } })) as SokobanLevel).difficulty, 'Easy')
})

test('preparation accepts a seed code and a player board override', () => {
  const code = formatSeedCode({
    game: 'sokoban', version: sokobanGeneratorVersion, seed: 'code-seed',
    board: { difficulty: 'Easy' }, options: {},
  })
  const fromCode = prepareLevel(init({ seedInput: { code } })) as SokobanLevel
  assert.equal(fromCode.seed, 'code-seed')
  assert.equal(fromCode.difficulty, 'Easy')
  const overridden = prepareLevel(init({ seedInput: { code, board: { difficulty: 'Genius' } } })) as SokobanLevel
  assert.equal(overridden.seed, 'code-seed')
  assert.equal(overridden.difficulty, 'Genius')
})

test('preparation generates a random Quick Play seed when no seed is supplied', () => {
  const first = prepareLevel(init({ seedInput: {} })) as SokobanLevel
  const second = prepareLevel(init({ seedInput: {} })) as SokobanLevel
  assert.equal(first.source, 'Generated')
  assert.ok(first.seed)
  assert.notEqual(first.seed, second.seed)
})

test('preparation rejects unsupported versions and invalid options', () => {
  assert.throws(() => prepareLevel(init({ seedInput: { seed: 'seed', version: 2 } })),
    /seed_unsupported-version/)
  assert.throws(() => prepareLevel(init({ seedInput: { seed: 'seed', board: { difficulty: 'Impossible' } } })),
    /seed_invalid_options/)
})

test('guide demos prepare fixed practice content and reject unknown demo ids', () => {
  const demo = prepareLevel(init({ mode: 'guide-demo', demoId: 'blocked' })) as SokobanLevel
  assert.equal(demo.id, 'sokoban-guide-blocked')
  assert.equal(demo.content.rows.length, 5)
  assert.throws(() => prepareLevel(init({ mode: 'guide-demo', demoId: 'missing' })), /unknown_guide_demo/)
})
