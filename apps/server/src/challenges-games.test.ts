import assert from 'node:assert/strict'
import test from 'node:test'
import { fixtureGame } from '../../../packages/game-fixture/src/index.js'
import { createGameRegistry, gameRegistry } from './game-registry.js'
import { challengeGameFromDefinition } from './challenges/definition.js'
import { challengeGames, challengeGamesFromRegistry } from './challenges/registry.js'
import { zipGame } from '../../../packages/game-zip/src/game.js'
import { minesweeperGame } from '../../../packages/game-minesweeper/src/game.js'
import { seedForTier } from '../../../packages/game-minesweeper/src/contracts.js'
import { zipPathIssue, type ZipContent } from '../../../packages/game-zip/src/rules.js'
import { generateZipPuzzle } from '../../../packages/game-zip/src/generation.js'
import { zipCountSolutions } from '../../../packages/game-zip/src/graph.js'

const seed = 'a'.repeat(64)
const sudokuRecipe = {
  seriesId: 'daily', occurrenceId: '00000000-0000-4000-8000-000000000000', periodKey: '2026-11-24',
  game: 'sudoku', seed,
  selection: { groups: { difficulty: 'Medium' }, options: { difficulty: 'Medium' }, rules: {} },
}
const nonogramRecipe = {
  seriesId: 'daily', occurrenceId: '00000000-0000-4000-8000-000000000000', periodKey: '2026-11-24',
  game: 'nonograms', seed,
  selection: { groups: { difficulty: 'Medium' }, options: { difficulty: 'Medium' }, rules: {} },
}

test('the challenge registry is derived from the game registry', () => {
  assert.deepEqual(challengeGames.map(game => game.id), ['sudoku', 'nonograms', '2048', 'zip'])
  for (const game of challengeGames) {
    for (const group of game.optionGroups) {
      assert.ok(group.choices.length > 0)
      assert.ok(group.defaultEnabled.length > 0)
    }
  }
})

test('beta games are exempt from production daily challenges but available in test mode', () => {
  const betaFixture = {
    ...fixtureGame,
    id: 'beta-fixture',
    meta: { ...fixtureGame.meta, id: 'beta-fixture', beta: true },
  }
  const registry = createGameRegistry([fixtureGame, betaFixture])
  assert.deepEqual(challengeGamesFromRegistry(registry).map(game => game.id), ['fixture'])
  assert.deepEqual(challengeGamesFromRegistry(registry, true).map(game => game.id), ['fixture', 'beta-fixture'])
})

test('Sudoku challenge generation is deterministic and records elapsed time', async () => {
  const sudoku = challengeGames.find(game => game.id === 'sudoku')!
  const first = await sudoku.generate(sudokuRecipe)
  const second = await sudoku.generate(sudokuRecipe)
  assert.equal(first.grid?.length, 81)
  assert.equal(first.grid, second.grid)
  assert.equal(first.difficulty, 'Medium')
  const save = {
    game: 'sudoku', level: 'challenge-test', levelRevision: 1, ruleset: 1, format: 1,
    board: { entries: Array(81).fill(0), notes: Array(81).fill(0) }, undo: [], redo: [],
    elapsedMs: 1234, completed: true, aids: { hints: true, autoNotes: true, mistakes: true },
  }
  const result = sudoku.record({ ...first, id: 'challenge-test', revision: 1, source: 'Challenge' }, save, {})
  assert.equal(result.value, 1234)
  assert.equal(result.unit, 'ms')
  assert.match(result.puzzleContent, /\|1$/)
})

test('Sudoku challenges offer Mini Sudoku with its supported difficulties', async () => {
  const sudoku = challengeGames.find(game => game.id === 'sudoku')!
  const size = sudoku.optionGroups.find(group => group.key === 'size')!
  assert.equal(size.label, 'Variation')
  assert.equal(size.mode, 'single')
  assert.deepEqual(size.choices.map(choice => choice.id), ['9', '6'])
  assert.deepEqual(size.choices.map(choice => choice.label), ['Classic Sudoku', 'Mini Sudoku'])
  assert.deepEqual(size.defaultEnabled, ['9'])
  const difficulty = sudoku.optionGroups.find(group => group.key === 'difficulty')!
  assert.deepEqual(difficulty.choices.find(choice => choice.id === 'Hard')?.requires, { size: ['9'] })
  assert.equal(difficulty.choices.find(choice => choice.id === 'Easy')?.requires, undefined)

  assert.equal(sudoku.validateOptions({ size: 6, difficulty: 'Easy' }), true)
  assert.equal(sudoku.validateOptions({ size: 6, difficulty: 'Medium' }), true)
  assert.equal(sudoku.validateOptions({ size: 6, difficulty: 'Hard' }), false)

  const recipe = {
    ...sudokuRecipe,
    selection: { groups: { size: '6', difficulty: 'Easy' }, options: { size: 6, difficulty: 'Easy' }, rules: {} },
  }
  const first = await sudoku.generate(recipe)
  const second = await sudoku.generate(recipe)
  assert.equal(first.grid?.length, 36)
  assert.equal(first.ruleset, 3)
  assert.equal(first.difficulty, 'Easy')
  assert.equal(first.grid, second.grid)
})

test('Nonograms challenges expose the five difficulty tiers and no size group', () => {
  const nonograms = challengeGames.find(game => game.id === 'nonograms')!
  assert.deepEqual(nonograms.optionGroups.map(group => group.key), ['difficulty', 'nonogramHints', 'nonogramTimer'])
  const difficulty = nonograms.optionGroups[0]!
  assert.equal(difficulty.kind, 'generation')
  assert.deepEqual(difficulty.choices.map(choice => choice.id), ['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'])
  assert.deepEqual(difficulty.defaultEnabled, ['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'])
  assert.equal(nonograms.optionGroups.some(group => group.key === 'size'), false)
})

test('Nonograms challenge generation is deterministic and records elapsed time', async () => {
  const nonograms = challengeGames.find(game => game.id === 'nonograms')!
  const first = await nonograms.generate(nonogramRecipe)
  const second = await nonograms.generate(nonogramRecipe)
  const content = first.content as { rows: number[][]; columns: number[][] }
  assert.equal(content.rows.length, 10)
  assert.equal(content.columns.length, 10)
  assert.deepEqual(content, second.content)
  assert.equal(first.difficulty, 'Medium')
  const save = {
    game: 'nonograms', level: 'challenge-test', levelRevision: 1, ruleset: 1, format: 1,
    elapsedMs: 4321, completed: true, board: Array(100).fill(0), undo: [],
  }
  const result = nonograms.record({ ...first, id: 'challenge-test', revision: 1, source: 'Challenge' }, save, {})
  assert.equal(result.value, 4321)
  assert.equal(result.unit, 'ms')
  assert.ok(result.puzzleContent.includes(';'))
})

test('2048 challenge generation uses the score result', async () => {
  const game = challengeGames.find(item => item.id === '2048')!
  const recipe = {
    seriesId: 'daily', occurrenceId: '00000000-0000-4000-8000-000000000000', periodKey: '2026-11-24',
    game: '2048', seed,
    selection: { groups: {}, options: {}, rules: {} },
  }
  const first = await game.generate(recipe)
  const second = await game.generate(recipe)
  assert.deepEqual(first.content, second.content)
  assert.equal(first.difficulty, 'Classic')
  const level = {
    id: 'challenge-2048', revision: 1, ruleset: 1, title: 'Daily challenge',
    source: 'Challenge' as const, seed, generatorVersion: 1,
    content: first.content,
  }
  const save = {
    game: '2048', level: level.id, levelRevision: 1, ruleset: 1, format: 1,
    board: (first.content as { start: number[] }).start, score: 512, moves: [], elapsedMs: 1000,
    completed: false,
  }
  const result = game.record(level, save, {})
  assert.equal(result.value, 512)
  assert.equal(result.unit, 'score')
  assert.equal(result.lowerIsBetter, false)
})

test('Zip challenge generation matches the requested measured tier and records a time result', async () => {
  const game = challengeGamesFromRegistry(createGameRegistry([zipGame])).find(item => item.id === 'zip')!
  assert.equal(game.optionGroups.length, 3)
  assert.deepEqual(game.optionGroups.map(group => group.key), ['tier', 'zipHints', 'zipTimer'])
  const recipe = {
    seriesId: 'daily', occurrenceId: '00000000-0000-4000-8000-000000000000', periodKey: '2026-11-24',
    game: 'zip', seed,
    selection: {
      groups: { tier: 'Medium', zipHints: 'off', zipTimer: 'off' },
      options: { tier: 'Medium' }, rules: { zipHints: false, zipTimer: false },
    },
  }
  const first = await game.generate(recipe)
  const second = await game.generate(recipe)
  assert.deepEqual(first.content, second.content)
  assert.equal(first.difficulty, 'Medium')
  assert.deepEqual(first.rules, { zipHints: false, zipTimer: false })
  const content = first.content as ZipContent
  const solved = zipCountSolutions(content, 1, 1_500_000).solutions[0]!
  assert.equal(zipPathIssue(content, solved, true), undefined)
  const level = {
    id: 'challenge-zip', revision: 1, ruleset: first.ruleset, title: 'Daily challenge',
    source: 'Challenge' as const, seed, generatorVersion: first.generatorVersion,
    difficulty: first.difficulty, content,
  }
  const save = {
    game: 'zip', level: level.id, levelRevision: 1, ruleset: 2, format: 2,
    path: solved, undos: 1, elapsedMs: 9000, completed: true,
  }
  const result = game.record(level, save, {})
  assert.equal(result.value, 9000)
  assert.equal(result.unit, 'ms')
  assert.equal(result.lowerIsBetter, true)
  const aids = result.aids as { hints?: number }
  assert.equal(aids.hints, 0)
})

test('a rated challenge reserves an unplayed approved pool seed', async () => {
  const calls: unknown[][] = []
  const game = challengeGameFromDefinition(zipGame, {
    draw: async (gameId, version, tier, selectionKey) => {
      calls.push([gameId, version, tier, selectionKey])
      return { seed: 'pool-seed', tier }
    },
  })!
  const recipe = {
    seriesId: 'daily', occurrenceId: '00000000-0000-4000-8000-000000000000', periodKey: '2026-11-24',
    game: 'zip', seed,
    selection: { groups: { tier: 'Hard' }, options: { tier: 'Hard' }, rules: {} },
  }
  const result = await game.generate(recipe)
  assert.equal(result.difficulty, 'Hard')
  assert.deepEqual(result.content, generateZipPuzzle('pool-seed').content)
  assert.deepEqual(calls, [['zip', 8, 'Hard', seed]])
})

test('Minesweeper challenge generation uses the seeded board options', async () => {
  const testGames = challengeGamesFromRegistry(gameRegistry, true)
  const game = testGames.find(item => item.id === 'minesweeper')!
  const recipe = {
    seriesId: 'daily', occurrenceId: '00000000-0000-4000-8000-000000000000', periodKey: '2026-11-24',
    game: 'minesweeper', seed,
    selection: { groups: { difficulty: 'medium' }, options: { difficulty: 'medium' }, rules: {} },
  }
  const first = await game.generate(recipe)
  const second = await game.generate(recipe)
  assert.equal(first.difficulty, 'medium')
  assert.deepEqual(first.content, second.content)
  assert.equal(game.validateOptions({ difficulty: 'genius' }), true)
  assert.equal(game.validateOptions({ difficulty: 'nope' }), false)
  const group = game.optionGroups.find(item => item.key === 'difficulty')!
  assert.equal(group.mode, 'single')
  assert.deepEqual(group.defaultEnabled, ['medium'])
  assert.deepEqual(group.choices.map(choice => choice.id), ['easy', 'medium', 'hard', 'extreme', 'genius'])

})


test('Minesweeper rated challenges reserve a tier-encoded pool seed', async () => {
  const calls: unknown[][] = []
  const game = challengeGameFromDefinition(minesweeperGame, {
    draw: async (gameId, version, tier, selectionKey) => {
      calls.push([gameId, version, tier, selectionKey])
      return { seed: seedForTier('medium', 'pool'), tier }
    },
  })!
  const recipe = {
    seriesId: 'daily', occurrenceId: '00000000-0000-4000-8000-000000000000', periodKey: '2026-11-24',
    game: 'minesweeper', seed,
    selection: { groups: { difficulty: 'medium' }, options: { difficulty: 'medium' }, rules: {} },
  }
  const result = await game.generate(recipe)
  assert.equal(result.difficulty, 'medium')
  assert.equal((result.content as { difficultyBand?: string }).difficultyBand, 'medium')
  assert.deepEqual(calls, [['minesweeper', 3, 'medium', seed]])
})


test('Minesweeper challenges fall back locally when the rated pool is empty', async () => {
  const game = challengeGameFromDefinition(minesweeperGame, { draw: async () => undefined })!
  const recipe = {
    seriesId: 'daily', occurrenceId: '00000000-0000-4000-8000-000000000000', periodKey: '2026-11-24',
    game: 'minesweeper', seed,
    selection: { groups: { difficulty: 'medium' }, options: { difficulty: 'medium' }, rules: {} },
  }
  const result = await game.generate(recipe)
  assert.equal(result.difficulty, 'medium')
  assert.equal((result.content as { difficultyBand?: string }).difficultyBand, 'medium')
})
