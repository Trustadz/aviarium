import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createNonogramAttempt, colorPuzzleSchema, nonogramSaveSchema, quickDescriptor, quickNonogram, resetNonogramInput,
  type NonogramLevel, type NonogramSave,
} from './contracts.js'
import {
  colorClues, colorLinePatterns, findHint, fromColorPicture, hintLineDeduction, isColorPuzzle, lineFitsColorClues,
  lineMatchesColorClues, matchesColorClues, pictureColors, randomColorPuzzle, solvePuzzle,
} from './puzzles.js'
import { nonogramsGame } from './game.js'
import { nonogramPuzzleContent } from './leaderboards.js'
import { sha256 } from '../../game-sdk/src/sha256.js'

const picture = [
  '..oo.',
  '.obbo',
  '.obbo',
  '..oo.',
  '.ggg.',
]
const colors = pictureColors(picture)
const puzzle = fromColorPicture(picture, colors)
const level: NonogramLevel = {
  game: 'nonograms', id: 'color-fixture', revision: 1, ruleset: 1, title: 'Color fixture',
  source: 'Creator', content: puzzle,
}

test('color clues split on a color change and merge only matching colors', () => {
  assert.deepEqual(colorClues(['blue', 'blue', 'orange', null]), [
    { length: 2, color: 'blue' }, { length: 1, color: 'orange' },
  ])
  assert.deepEqual(colorClues(['blue', null, 'blue']), [
    { length: 1, color: 'blue' }, { length: 1, color: 'blue' },
  ])
  assert.deepEqual(colorClues([]), [])
  assert.deepEqual(puzzle.rows[1], [
    { length: 1, color: 'orange' },
    { length: 2, color: 'blue' },
    { length: 1, color: 'orange' },
  ])
})

test('different colors may touch while two runs of one color need a gap', () => {
  assert.equal(colorLinePatterns(3, [
    { length: 1, color: 'blue' }, { length: 1, color: 'orange' },
  ], ['blue', 'orange']).length, 3)
  assert.equal(colorLinePatterns(3, [
    { length: 1, color: 'blue' }, { length: 1, color: 'blue' },
  ], ['blue']).length, 1)
})

test('color clue feedback respects order, color and blank marks', () => {
  const runs = [{ length: 1, color: 'blue' as const }, { length: 1, color: 'orange' as const }]
  assert.equal(lineFitsColorClues([2, 3, 0], runs, colors), true)
  assert.equal(lineFitsColorClues([3, 2, 0], runs, colors), false)
  assert.equal(lineFitsColorClues([2, 0, 3], runs, colors), true)
  assert.equal(lineMatchesColorClues([2, 3, 0], runs, colors), true)
  assert.equal(lineMatchesColorClues([2, 0, 3], runs, colors), true)
  assert.equal(lineMatchesColorClues([2, 1, 0], runs, colors), false)
})

test('the color solver solves the built-in pixel art and reports matching clues', () => {
  const solved = solvePuzzle(puzzle)
  assert.ok(solved)
  assert.ok(solved.passes > 0)
  assert.ok(matchesColorClues(puzzle, solved.cells))
  assert.equal(solved.cells.filter(mark => mark >= 2).length,
    picture.join('').split('').filter(pixel => pixel !== '.').length)
})

test('color saves use format 2, reset to zero and reject a changed color', () => {
  const save = createNonogramAttempt(level)
  assert.equal(save.format, 2)
  assert.deepEqual(save.board, Array(25).fill(0))
  const solved = solvePuzzle(puzzle)
  assert.ok(solved)
  save.board = solved.cells
  save.completed = true
  save.elapsedMs = 4321
  assert.doesNotThrow(() => nonogramsGame.play.save.validate(save, level, { rules: nonogramsGame.play.rules.defaults }))

  const wrong = [...solved.cells]
  const index = wrong.findIndex(mark => mark >= 2)
  wrong[index] = wrong[index] === 2 ? 3 : 2
  assert.throws(() => nonogramsGame.play.save.validate({ ...save, board: wrong }, level,
    { rules: nonogramsGame.play.rules.defaults }), /saved_solution_invalid/)

  const reset = resetNonogramInput({ ...save, completed: false })
  assert.equal(reset.format, 2)
  assert.deepEqual(reset.board, Array(25).fill(0))
  assert.deepEqual(reset.undo, [])
})

test('a color level rejects a monochrome save and an unknown palette slot', () => {
  const save = createNonogramAttempt(level)
  assert.throws(() => nonogramsGame.play.save.validate({ ...save, format: 1 } as unknown as NonogramSave, level,
    { rules: nonogramsGame.play.rules.defaults }), /saved_solution_invalid/)
  assert.throws(() => nonogramSaveSchema.parse({ ...save, board: [10, ...Array(24).fill(0)] }))
  assert.throws(() => nonogramsGame.play.save.validate({ ...save, board: [5, ...Array(24).fill(0)] }, level,
    { rules: nonogramsGame.play.rules.defaults }), /saved_solution_invalid/)
})

test('color puzzles parse, and invalid pictures or duplicate palette entries fail', () => {
  assert.doesNotThrow(() => colorPuzzleSchema.parse(puzzle))
  assert.throws(() => colorPuzzleSchema.parse({ ...puzzle, colors: ['blue', 'blue'] }))
  assert.throws(() => fromColorPicture(['..x'], ['blue']))
  assert.throws(() => fromColorPicture(['..o'], ['blue']))
})

test('the built-in color pack verifies and materializes six playable levels', async () => {
  const builtIn = nonogramsGame.packs!.builtIn.find(pack => pack.id === 'nonograms-color-aviary')
  assert.ok(builtIn)
  const verified = await nonogramsGame.packs!.verify(builtIn.data, [])
  const levels = nonogramsGame.packs!.materialize({ ...builtIn, builtIn: true, data: verified })
  assert.equal(levels.length, 6)
  for (const level of levels) {
    assert.ok(isColorPuzzle(level.content), level.id)
    assert.ok(solvePuzzle(level.content), level.id)
    assert.equal(createNonogramAttempt(level).format, 2)
  }
  const largest = levels.at(-1)!
  assert.equal(largest.content.rows.length, 15)
  assert.ok(nonogramPuzzleContent(largest.content).startsWith('color|'))
})

test('a color puzzle offers a forced hint with a color palette', () => {
  const hint = findHint(puzzle, Array(25).fill(0))
  assert.equal(hint.kind, 'deduction')
  if (hint.kind !== 'deduction') return
  assert.ok(hint.deduction.forced.length)
  assert.ok(hint.deduction.colors?.includes('blue') || hint.deduction.colors?.includes('orange'))
  const line = hintLineDeduction(puzzle, Array(25).fill(0), hint.deduction.orientation, hint.deduction.line)
  assert.equal(line?.kind, 'deduction')
  if (line?.kind === 'deduction') assert.deepEqual(line.deduction, hint.deduction)
})


test('random Color puzzles are deterministic, solvable and use the requested difficulty palette', () => {
  const seed = (value: number) => {
    let state = value >>> 0
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 2 ** 32
    }
  }
  for (const size of [5, 10, 15] as const) {
    for (const difficulty of ['Easy', 'Medium', 'Hard'] as const) {
      const first = randomColorPuzzle({ size, difficulty }, seed(size * 10 + difficulty.length))
      const second = randomColorPuzzle({ size, difficulty }, seed(size * 10 + difficulty.length))
      assert.ok(first, size + ' ' + difficulty)
      assert.deepEqual(first, second)
      assert.equal(first.rows.length, size)
      assert.ok(first.colors.length >= (difficulty === 'Easy' ? 2 : 3), difficulty)
      assert.ok(solvePuzzle(first), size + ' ' + difficulty + ' is solvable')
    }
  }
})

test('Quick Play descriptors default to Classic and carry Color as a separate board', async () => {
  const seed = '58d5c59d-9c9c-4a35-9b6e-f2e7e0f02f4b'
  const classic = quickDescriptor.parse({ seed, size: 10, difficulty: 'Medium', version: 1 })
  assert.equal(classic.version, 1)
  if (classic.version === 1) assert.equal(classic.variation, 'classic')
  const color = quickDescriptor.parse({ seed, size: 10, difficulty: 'Medium', variation: 'color', version: 1 })
  const classicLevel = await quickNonogram(classic)
  const colorLevel = await quickNonogram(color)
  assert.ok(classicLevel && colorLevel)
  assert.ok(!isColorPuzzle(classicLevel.content))
  assert.ok(isColorPuzzle(colorLevel.content))
  assert.equal(colorLevel.content.colors.length, 3)
  assert.equal(createNonogramAttempt(colorLevel).format, 2)
  const repeated = await quickNonogram(color)
  assert.deepEqual(repeated?.content, colorLevel.content)
})

test('the game generator produces Color content for server-side regeneration', async () => {
  const generation = nonogramsGame.generation!
  const options = generation.options.schema.parse({ size: 10, difficulty: 'Medium', variation: 'color' })
  const generated = await generation.generate('58d5c59d-9c9c-4a35-9b6e-f2e7e0f02f4b', options)
  assert.ok(generated)
  assert.ok(isColorPuzzle(generated.content as NonogramLevel['content']))
  assert.equal(generated.ruleset, 1)
  assert.equal(generated.generatorVersion, 1)
})


test('a Classic seed keeps its original digest and board when variation is present', async () => {
  const seed = '58d5c59d-9c9c-4a35-9b6e-f2e7e0f02f4b'
  const bytes = await sha256(new TextEncoder().encode(JSON.stringify([1, seed, 10, 'Medium'])))
  const legacyId = 'nonograms-quick-' + [...bytes.slice(0, 16)].map(byte => byte.toString(16).padStart(2, '0')).join('')
  const parsed = quickDescriptor.parse({ seed, size: 10, difficulty: 'Medium', variation: 'classic', version: 1 })
  const level = await quickNonogram(parsed)
  assert.equal(level?.id, legacyId)
  assert.ok(level && !isColorPuzzle(level.content))
})
