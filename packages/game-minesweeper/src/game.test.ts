import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRuleError } from '../../game-sdk/src/game.js'
import { createGameRegistry } from '../../../apps/server/src/game-registry.js'
import {
  contentSchema, createMinesweeperAttempt, difficultyFromSeed, levelDifficulty, minesweeperId,
  normalizeMinesweeperSeed, quickMinesweeper, quickPlayVersion, seedForTier,
} from './contracts.js'
import { minesweeperGame } from './game.js'
import {
  minesweeperBoardKey, minesweeperPuzzleContent, minesweeperQuickBoards, minesweeperResult,
  parseMinesweeperBoard,
} from './leaderboards.js'
import {
  applyMinesweeperMove, areaOf, encodeMove, initialMinesweeperState, replayMinesweeper,
  sortedCells,
} from './rules.js'
import { analyzeMinesweeperBoard, autoSolveMinesweeper, difficultyBandForScore } from './difficulty.js'
import { minesweeperDifficulties } from './types.js'
import type { MinesweeperLevel, MinesweeperSave } from './types.js'

const level = quickMinesweeper('game-test', 'easy')
const difficulty = levelDifficulty(level)

function play(level: MinesweeperLevel, actions: readonly { kind: 'reveal' | 'flag' | 'chord'; cell: number }[]) {
  let state = initialMinesweeperState()
  const moves: number[] = []
  for (const action of actions) {
    state = applyMinesweeperMove(level.content, level.seed!, level.generatorVersion ?? quickPlayVersion,
      difficulty, state, action)
    moves.push(encodeMove(action.kind, action.cell, areaOf(level.content)))
  }
  return { state, moves }
}

function winSave(level: MinesweeperLevel): MinesweeperSave {
  let state = initialMinesweeperState()
  const moves: number[] = []
  const first = applyMinesweeperMove(level.content, level.seed!, quickPlayVersion, difficulty,
    state, { kind: 'reveal', cell: 40 })
  state = first
  moves.push(encodeMove('reveal', 40, areaOf(level.content)))
  for (let cell = 0; cell < areaOf(level.content); cell += 1) {
    if (state.revealed.has(cell) || state.mines.has(cell)) continue
    state = applyMinesweeperMove(level.content, level.seed!, quickPlayVersion, difficulty, state,
      { kind: 'reveal', cell })
    moves.push(encodeMove('reveal', cell, areaOf(level.content)))
  }
  return {
    ...createMinesweeperAttempt(level),
    elapsedMs: 42_000,
    completed: true,
    completedAt: 50_000,
    moves,
    firstClick: state.firstClick,
    mines: sortedCells(state.mines),
    revealed: sortedCells(state.revealed),
    flags: sortedCells(state.flags),
    exploded: null,
    won: true,
  }
}

function lossSave(level: MinesweeperLevel): MinesweeperSave {
  const first = applyMinesweeperMove(level.content, level.seed!, quickPlayVersion, difficulty,
    initialMinesweeperState(), { kind: 'reveal', cell: 40 })
  const mine = [...first.mines][0]!
  const state = applyMinesweeperMove(level.content, level.seed!, quickPlayVersion, difficulty, first,
    { kind: 'reveal', cell: mine })
  return {
    ...createMinesweeperAttempt(level),
    elapsedMs: 9_000,
    completed: false,
    moves: [encodeMove('reveal', 40, areaOf(level.content)), encodeMove('reveal', mine, areaOf(level.content))],
    firstClick: state.firstClick,
    mines: sortedCells(state.mines),
    revealed: sortedCells(state.revealed),
    flags: sortedCells(state.flags),
    exploded: state.exploded,
    won: false,
    lives: 0,
  }
}

test('the definition generates, verifies, materializes and describes a level', async () => {
  const generation = minesweeperGame.generation!
  const content = await generation.generate('shared-seed', { difficulty: 'medium' })
  assert.ok(content)
  assert.equal(content.difficulty, 'Medium')
  assert.equal(content.generatorVersion, quickPlayVersion)
  assert.deepEqual(contentSchema.parse(content.content).mineCount, 40)
  await generation.verify!(content, { difficulty: 'medium' })
  const materialized = await generation.materialize!('shared-seed', { difficulty: 'medium' }, content)
  assert.equal(materialized.game, minesweeperId)
  assert.equal(materialized.id, quickMinesweeper('shared-seed', 'medium').id)
  assert.equal(materialized.difficulty, 'Medium')
  assert.deepEqual(materialized.content, content.content)
  assert.deepEqual(generation.describe!(materialized), {
    quickPlay: { seed: 'm.shared-seed', version: quickPlayVersion, difficulty: 'medium' },
  })
  assert.equal(generation.describe!({ ...materialized, source: 'Built-in' }), undefined)
})

test('a valid win and a valid loss pass server validation', () => {
  const win = winSave(level)
  minesweeperGame.play.save.validate(win, level, { rules: {} })
  const loss = lossSave(level)
  minesweeperGame.play.save.validate(loss, level, { rules: {} })
})

test('forged snapshots and finish states are rejected', () => {
  const win = winSave(level)
  const forged = win.revealed.slice(1)
  assert.throws(() => minesweeperGame.play.save.validate({ ...win, revealed: forged }, level,
    { rules: {} }), (error: unknown) => error instanceof GameRuleError && error.code === 'minesweeper_state_invalid')

  assert.throws(() => minesweeperGame.play.save.validate({ ...win, completed: false }, level, { rules: {} }),
    (error: unknown) => error instanceof GameRuleError && error.code === 'minesweeper_finished_invalid')

  const loss = lossSave(level)
  assert.throws(() => minesweeperGame.play.save.validate({ ...loss, completed: true }, level, { rules: {} }),
    (error: unknown) => error instanceof GameRuleError && error.code === 'minesweeper_finished_invalid')
  assert.throws(() => minesweeperGame.play.save.validate({ ...loss, lives: undefined }, level, { rules: {} }),
    (error: unknown) => error instanceof GameRuleError && error.code === 'minesweeper_finished_invalid')
  assert.throws(() => minesweeperGame.play.save.validate({ ...win, mines: win.mines.slice(1) }, level,
    { rules: {} }))
  assert.throws(() => minesweeperGame.play.save.validate({ ...win, width: 16 }, level, { rules: {} }),
    (error: unknown) => error instanceof GameRuleError && error.code === 'minesweeper_state_invalid')
})

test('a flag placed before the first reveal is a valid resumable save', () => {
  const save: MinesweeperSave = {
    ...createMinesweeperAttempt(level),
    flags: [5],
    moves: [encodeMove('flag', 5, areaOf(level.content))],
  }
  const parsed = minesweeperGame.play.save.schema.parse(save)
  assert.deepEqual(parsed.flags, [5])
  assert.equal(parsed.firstClick, null)
  minesweeperGame.play.save.validate(save, level, { rules: {} })
})

test('the save schema rejects duplicate and out-of-range cells', () => {
  const save = winSave(level)
  assert.throws(() => minesweeperGame.play.save.schema.parse({ ...save, revealed: [0, 0] }))
  assert.throws(() => minesweeperGame.play.save.schema.parse({ ...save, flags: [81] }))
  assert.throws(() => minesweeperGame.play.save.schema.parse({ ...save, lives: 1 }))
})

test('the result is a time result with board and seed metadata', () => {
  const save = winSave(level)
  const result = minesweeperResult(level, save)
  assert.equal(result.unit, 'ms')
  assert.equal(result.lowerIsBetter, true)
  assert.equal(result.value, save.elapsedMs)
  assert.equal(result.rulesVersion, 1)
  assert.equal(result.seedCode, 'MSW3-easy-e.game-test')
  assert.equal(result.puzzleContent, minesweeperPuzzleContent(level))
  assert.deepEqual(result.aids, {
    difficulty: 'easy', width: 9, height: 9, mineCount: 10, cleared: 71, flags: 0, clicks: save.moves.length,
    difficultyScore: level.content.difficultyScore,
    threeBv: level.content.threeBv,
    guesses: level.content.guesses,
  })
  assert.equal(minesweeperBoardKey(level).key, 'quick:easy')
  assert.deepEqual(parseMinesweeperBoard('quick:easy'), minesweeperBoardKey(level))
  assert.deepEqual(minesweeperQuickBoards.map(board => board.key),
    ['quick:easy', 'quick:medium', 'quick:hard', 'quick:extreme', 'quick:genius'])
  // Board size is an implementation detail of the difficulty preset, not a
  // separate leaderboard category.
  assert.ok(minesweeperQuickBoards.every(board => !('size' in board.meta)))
})

test('the game is challenge-capable and a fresh attempt is empty', () => {
  const registry = createGameRegistry([minesweeperGame])
  assert.deepEqual(registry.challengeCapable().map(game => game.definition.id), ['minesweeper'])
  assert.equal(minesweeperGame.challenge?.options?.difficulty, 'medium')
  const attempt = minesweeperGame.play.save.create(level, { rules: {} })
  assert.equal(attempt.completed, false)
  assert.equal(attempt.firstClick, null)
  assert.deepEqual(attempt.moves, [])
  assert.equal(attempt.won, false)
  assert.equal(attempt.lives, undefined)
})


test('the five states get a calculated rating and matching band', () => {
  for (const difficulty of minesweeperDifficulties) {
    const generated = quickMinesweeper('rating-' + difficulty, difficulty)
    const rating = analyzeMinesweeperBoard(generated.content, generated.seed!, generated.generatorVersion!, difficulty)
    assert.ok(rating.score >= 0 && rating.score <= 100, difficulty + ' score range')
    assert.equal(generated.content.difficultyBand, difficulty, difficulty + ' generated band')
    assert.equal(difficultyBandForScore(rating.score), rating.band)
    assert.ok(rating.threeBv > 0)
    assert.ok(rating.openings > 0)
  }
  const easy = quickMinesweeper('rating-order', 'easy').content.difficultyScore!
  const genius = quickMinesweeper('rating-order', 'genius').content.difficultyScore!
  assert.ok(genius > easy)
})

test('the test auto-solver builds a valid winning save', () => {
  const solved = autoSolveMinesweeper(level.content, level.seed!, level.generatorVersion!, difficulty,
    initialMinesweeperState())
  assert.equal(solved.state.won, true)
  const save: MinesweeperSave = {
    ...createMinesweeperAttempt(level),
    elapsedMs: 1234,
    completed: true,
    completedAt: 2000,
    moves: solved.moves,
    firstClick: solved.state.firstClick,
    mines: sortedCells(solved.state.mines),
    revealed: sortedCells(solved.state.revealed),
    flags: sortedCells(solved.state.flags),
    exploded: null,
    won: true,
  }
  minesweeperGame.play.save.validate(save, level, { rules: {} })
  assert.equal(minesweeperResult(level, save).unit, 'ms')
})


test('pool seeds carry their difficulty and remain deterministic', () => {
  const seed = seedForTier('hard', 'pool-nonce')
  assert.equal(seed, 'h.pool-nonce')
  const level = quickMinesweeper(seed, 'hard')
  assert.equal(level.seed, seed)
  assert.equal(level.content.difficultyBand, 'hard')
  assert.equal(normalizeMinesweeperSeed('raw', 'medium').seed, 'm.raw')
  assert.equal(difficultyFromSeed('x.raw'), 'extreme')
  assert.equal(quickMinesweeper('raw', 'medium').seed, 'm.raw')
})
