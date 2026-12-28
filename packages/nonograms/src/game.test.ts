import assert from 'node:assert/strict'
import test from 'node:test'
import { validateGameRegistry } from '../../game-sdk/src/game.js'
import { presentationFactsSchema } from '../../game-sdk/src/presentation.js'
import { fromColorPicture, fromPicture, pictureColors, randomDifficulties, randomSizes } from './puzzles.js'
import { nonogramsGame } from './game.js'
import { quickNonogram, type NonogramLevel } from './contracts.js'
import type { Puzzle } from './puzzles.js'

const picture = ['..#..', '..#..', '#####', '..#..', '..#..']
const puzzle = fromPicture(picture)
const level: NonogramLevel = {
  game: 'nonograms', id: 'fixture-nonogram', revision: 1, ruleset: 1, title: 'Fixture',
  source: 'Generated', content: puzzle, difficulty: 'Easy',
}
const options = { size: 5 as const, difficulty: 'Easy' as const }

test('the Nonograms definition passes registry validation', () => {
  assert.doesNotThrow(() => validateGameRegistry([{ definition: nonogramsGame }]))
  assert.equal(nonogramsGame.id, 'nonograms')
  assert.equal(nonogramsGame.meta.id, 'nonograms')
  assert.ok(nonogramsGame.generation)
  assert.ok(nonogramsGame.leaderboard)
  assert.ok(nonogramsGame.challenge)
})

test('Nonogram daily challenges expose an on-by-default hints option', () => {
  const group = nonogramsGame.challenge?.optionGroups?.find(item => item.key === 'nonogramHints')
  assert.ok(group)
  assert.deepEqual(group.defaultEnabled, ['on'])
  assert.equal(group.choices.find(choice => choice.id === 'on')?.value, true)
  assert.equal(group.choices.find(choice => choice.id === 'off')?.value, false)
})

test('Nonograms generation is deterministic and materializes a content level', async () => {
  const generation = nonogramsGame.generation!
  assert.ok(generation.materialize)
  const first = await generation.generate('c'.repeat(64), options)
  const second = await generation.generate('c'.repeat(64), options)
  assert.ok(first)
  assert.ok(second)
  assert.deepEqual(first.content, second.content)
  assert.equal(first.difficulty, 'Easy')
  const materialized = await generation.materialize('c'.repeat(64), options, first)
  assert.deepEqual(materialized.content, first.content)
  assert.equal(materialized.source, 'Generated')
})

test('Nonograms save creation/validation and result use the level content', () => {
  const save = nonogramsGame.play.save.create(level, { rules: nonogramsGame.play.rules.defaults })
  save.board = picture.flatMap(row => Array.from(row, cell => cell === '#' ? 1 : 0))
  save.completed = true
  save.elapsedMs = 4321
  assert.doesNotThrow(() => nonogramsGame.play.save.validate(save, level, { rules: nonogramsGame.play.rules.defaults }))
  const result = nonogramsGame.leaderboard!.result(level, save, nonogramsGame.play.rules.defaults)
  assert.equal(result.value, 4321)
  assert.equal(result.unit, 'ms')
  assert.ok(result.puzzleContent.includes(';'))
})

test('a completed save that does not match the clues is rejected', () => {
  const save = nonogramsGame.play.save.create(level, { rules: nonogramsGame.play.rules.defaults })
  save.board = Array(25).fill(0)
  save.completed = true
  assert.throws(() => nonogramsGame.play.save.validate(save, level, { rules: nonogramsGame.play.rules.defaults }),
    /saved_solution_invalid/)
})

test('built-in Nonogram packs materialize and verify through the contract', async () => {
  const builtIn = nonogramsGame.packs!.builtIn[0]!
  const pack = { id: builtIn.id, revision: builtIn.revision, builtIn: true, data: builtIn.data }
  const levels = nonogramsGame.packs!.materialize(pack)
  assert.equal(levels.length, builtIn.data.chapters.reduce((total, chapter) => total + chapter.puzzles.length, 0))
  const verified = await nonogramsGame.packs!.verify(builtIn.data, [])
  assert.equal(verified.chapters.reduce((total, chapter) => total + chapter.puzzles.length, 0),
    builtIn.data.chapters.reduce((total, chapter) => total + chapter.puzzles.length, 0))
  assert.ok(randomSizes.includes(5) && randomDifficulties.includes('Easy'))
})

test('new v2 Classic levels use the Classic title while v1 keeps its frozen labels', async () => {
  const generation = nonogramsGame.generation!
  const v2Seed = '22222222-2222-4222-8222-222222222222'
  const v2 = await quickNonogram({ seed: v2Seed, difficulty: 'Easy', version: 2 })
  assert.ok(v2)
  assert.equal(v2.title, 'Classic')
  assert.equal(v2.generatorVersion, 2)
  const generated = await generation.generate(v2Seed, { difficulty: 'Easy' })
  assert.ok(generated)
  assert.equal(generated.title, 'Classic')
  const materialized = await generation.materialize!(v2Seed, { difficulty: 'Easy' }, generated)
  assert.equal(materialized.title, 'Classic')
  assert.equal(materialized.id, v2.id)
  assert.deepEqual(materialized.content, v2.content)
  assert.deepEqual(generation.describe!(materialized), {
    quickPlay: { seed: v2Seed, difficulty: 'Easy', version: 2 },
  })

  const v1Seed = '11111111-1111-4111-8111-111111111111'
  const v1Classic = await quickNonogram({ seed: v1Seed, size: 5, difficulty: 'Easy', variation: 'classic', version: 1 })
  assert.ok(v1Classic)
  assert.equal(v1Classic.title, 'Random puzzle')
  const legacyGenerated = await generation.generate(v1Seed, { size: 5, difficulty: 'Easy' })
  assert.ok(legacyGenerated)
  assert.equal(legacyGenerated.title, 'Random puzzle')
  const legacyMaterialized = await generation.materialize!(v1Seed, { size: 5, difficulty: 'Easy' }, legacyGenerated)
  assert.equal(legacyMaterialized.title, 'Random puzzle')
  assert.equal(legacyMaterialized.id, v1Classic.id)
  assert.deepEqual(legacyMaterialized.content, v1Classic.content)
  assert.deepEqual(generation.describe!(legacyMaterialized), {
    quickPlay: { seed: v1Seed, size: 5, difficulty: 'Easy', variation: 'classic', version: 1 },
  })

  const colorSeed = '33333333-3333-4333-8333-333333333333'
  const v1Color = await quickNonogram({ seed: colorSeed, size: 5, difficulty: 'Easy', variation: 'color', version: 1 })
  assert.ok(v1Color)
  assert.equal(v1Color.title, 'Color')
  const colorGenerated = await generation.generate(colorSeed, { size: 5, difficulty: 'Easy', variation: 'color' })
  assert.ok(colorGenerated)
  assert.equal(colorGenerated.title, 'Color')
  const colorMaterialized = await generation.materialize!(
    colorSeed, { size: 5, difficulty: 'Easy', variation: 'color' }, colorGenerated)
  assert.equal(colorMaterialized.title, 'Color')
  assert.equal(colorMaterialized.id, v1Color.id)
  assert.deepEqual(colorMaterialized.content, v1Color.content)
  assert.deepEqual(generation.describe!(colorMaterialized), {
    quickPlay: { seed: colorSeed, size: 5, difficulty: 'Easy', variation: 'color', version: 1 },
  })
})

test('level presentation facts report the grid size and Color palette count', () => {
  const classic = nonogramsGame.presentation?.level?.(level)
  assert.deepEqual(classic, {
    version: 1,
    facts: [{ key: 'gridSize', value: '5x5', format: 'text' }],
  })
  assert.doesNotThrow(() => presentationFactsSchema.parse(classic))

  const colorPicture = ['..oo.', '.obbo', '.obbo', '..oo.', '.ggg.']
  const colorLevel: NonogramLevel = {
    game: 'nonograms', id: 'color-facts', revision: 1, ruleset: 1, title: 'Color facts',
    source: 'Creator', content: fromColorPicture(colorPicture, pictureColors(colorPicture)),
  }
  const color = nonogramsGame.presentation?.level?.(colorLevel)
  assert.deepEqual(color, {
    version: 1,
    facts: [
      { key: 'gridSize', value: '5x5', format: 'text' },
      { key: 'colors', value: 3, format: 'number' },
    ],
  })
  assert.doesNotThrow(() => presentationFactsSchema.parse(color))
  // Nonograms adds no completion facts; its result metrics stay runtime-owned.
  assert.equal(color?.facts.some(fact => fact.key === 'hintsUsed'), false)
  assert.equal(nonogramsGame.presentation?.level?.({ ...level, content: undefined } as unknown as NonogramLevel), undefined)
})

test('generation supports tiered requests and preserves the frozen v1 path', async () => {
  const generation = nonogramsGame.generation!
  const seed = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
  const legacy = await generation.generate(seed, { size: 5, difficulty: 'Easy' })
  assert.ok(legacy)
  assert.equal(legacy.difficulty, 'Easy')
  assert.equal(legacy.generatorVersion, 1)
  const legacyLevel = await generation.materialize!(seed, { size: 5, difficulty: 'Easy' }, legacy)
  assert.deepEqual(legacyLevel.content, legacy.content)
  assert.deepEqual(generation.describe!(legacyLevel), {
    quickPlay: { seed, size: 5, difficulty: 'Easy', variation: 'classic', version: 1 },
  })
  const rating = await generation.rate!(legacy, { size: 5, difficulty: 'Easy' })
  assert.equal(rating.tier, 'Easy')

  const tiered = await generation.generate(seed, { difficulty: 'Genius' })
  assert.ok(tiered)
  assert.equal(tiered.difficulty, 'Genius')
  assert.equal(tiered.generatorVersion, 2)
  assert.equal((tiered.content as Puzzle).rows.length, 15)
  const tieredLevel = await generation.materialize!(seed, { difficulty: 'Genius' }, tiered)
  assert.deepEqual(generation.describe!(tieredLevel), {
    quickPlay: { seed, difficulty: 'Genius', version: 2 },
  })
})
