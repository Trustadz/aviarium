import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRuleError } from '../../game-sdk/src/game.js'
import {
  createMinesweeperAttempt, levelDifficulty, materializeMinesweeper, minesweeperSaveSchema,
  quickMinesweeper, quickPlayVersion,
} from './contracts.js'
import {
  adjacentMines, applyMinesweeperMove, areaOf, clearedSafeCells, decodeMove, encodeMove,
  generateMines, initialMinesweeperState, neighbors, openingMines, presetFor,
  replayMinesweeper, sameCells, sortedCells,
} from './rules.js'
import type { MinesweeperDifficulty, MinesweeperLevel, MinesweeperSave } from './types.js'

const difficulty: MinesweeperDifficulty = 'easy'
const level = quickMinesweeper('test-seed', difficulty)
const content = level.content

function attemptFor(level: MinesweeperLevel, actions: readonly { kind: 'reveal' | 'flag' | 'chord'; cell: number }[],
  elapsedMs = 2_500): MinesweeperSave {
  const difficulty = levelDifficulty(level)
  let state = initialMinesweeperState()
  const moves: number[] = []
  for (const action of actions) {
    state = applyMinesweeperMove(level.content, level.seed ?? level.id, level.generatorVersion ?? quickPlayVersion,
      difficulty, state, action)
    moves.push(encodeMove(action.kind, action.cell, areaOf(level.content)))
  }
  return {
    ...createMinesweeperAttempt(level),
    elapsedMs,
    completed: state.won,
    ...(state.won ? { completedAt: 1_000 } : {}),
    moves,
    firstClick: state.firstClick,
    mines: sortedCells(state.mines),
    revealed: sortedCells(state.revealed),
    flags: sortedCells(state.flags),
    exploded: state.exploded,
    won: state.won,
    ...(state.exploded !== null ? { lives: 0 as const } : {}),
  } as MinesweeperSave
}

test('difficulties use the five Sudoku-style board presets', () => {
  assert.deepEqual(presetFor('easy'), { key: 'easy', label: 'Easy', width: 9, height: 9, mineCount: 10 })
  assert.deepEqual(presetFor('medium'), { key: 'medium', label: 'Medium', width: 16, height: 16, mineCount: 40 })
  assert.deepEqual(presetFor('hard'), { key: 'hard', label: 'Hard', width: 20, height: 16, mineCount: 60 })
  assert.deepEqual(presetFor('extreme'), { key: 'extreme', label: 'Extreme', width: 30, height: 16, mineCount: 99 })
  assert.deepEqual(presetFor('genius'), { key: 'genius', label: 'Genius', width: 30, height: 20, mineCount: 140 })
})

test('generation is deterministic per seed and difficulty', () => {
  const first = generateMines('seed-a', 'easy', 2)
  const second = generateMines('seed-a', 'easy', 2)
  const other = generateMines('seed-b', 'easy', 2)
  assert.deepEqual(first, second)
  assert.notDeepEqual(first, other)
  assert.equal(first.length, 10)
  assert.equal(new Set(first).size, 10)
  assert.deepEqual(first, [...first].sort((left, right) => left - right))
  const genius = generateMines('seed-a', 'genius', 2)
  assert.equal(genius.length, 140)
  assert.ok(genius.every(cell => cell >= 0 && cell < 30 * 20))
  assert.equal(quickMinesweeper('seed-a', 'easy').id, quickMinesweeper('seed-a', 'easy').id)
  assert.notEqual(quickMinesweeper('seed-a', 'easy').id, quickMinesweeper('seed-a', 'medium').id)
})

test('the opening reveal clears a safe 3 by 3 neighbourhood', () => {
  const clicked = 40
  const adjusted = openingMines(content, clicked, 'test-seed', quickPlayVersion, difficulty)
  assert.equal(adjusted.length, content.mineCount)
  const safe = new Set([clicked, ...neighbors(content, clicked)])
  assert.ok(adjusted.every(cell => !safe.has(cell)))
  assert.deepEqual(adjusted, [...adjusted].sort((left, right) => left - right))
  assert.deepEqual(adjusted, openingMines(content, clicked, 'test-seed', quickPlayVersion, difficulty))

  const result = applyMinesweeperMove(content, 'test-seed', quickPlayVersion, difficulty, initialMinesweeperState(),
    { kind: 'reveal', cell: clicked })
  assert.equal(result.firstClick, clicked)
  assert.equal(result.exploded, null)
  assert.equal(adjacentMines(result.mines, content, clicked), 0)
  for (const cell of safe) assert.ok(result.revealed.has(cell), 'the opening neighborhood is revealed')
})

test('opening relocation is deterministic and only changes the clicked neighbourhood', () => {
  const clicked = 13
  const adjusted = new Set(openingMines(content, clicked, 'test-seed', 1, difficulty))
  const safe = new Set([clicked, ...neighbors(content, clicked)])
  const moved = content.mines.filter(cell => !adjusted.has(cell))
  assert.ok(moved.every(cell => safe.has(cell)))
  assert.equal(adjusted.size, content.mineCount)
  assert.deepEqual(openingMines(content, clicked, 'test-seed', 1, difficulty),
    openingMines(content, clicked, 'test-seed', 1, difficulty))
})

test('a flag toggles and cannot be placed on a revealed cell', () => {
  let state = applyMinesweeperMove(content, level.seed!, quickPlayVersion, difficulty, initialMinesweeperState(),
    { kind: 'reveal', cell: 40 })
  const hidden = [...state.revealed].length ? Array.from({ length: areaOf(content) }, (_, index) => index)
    .find(cell => !state.revealed.has(cell))! : 0
  state = applyMinesweeperMove(content, level.seed!, quickPlayVersion, difficulty, state, { kind: 'flag', cell: hidden })
  assert.ok(state.flags.has(hidden))
  state = applyMinesweeperMove(content, level.seed!, quickPlayVersion, difficulty, state, { kind: 'flag', cell: hidden })
  assert.ok(!state.flags.has(hidden))
  const revealedCell = [...state.revealed][0]!
  assert.throws(() => applyMinesweeperMove(content, level.seed!, quickPlayVersion, difficulty, state,
    { kind: 'flag', cell: revealedCell }), GameRuleError)
})

test('a chord opens the remaining neighbours when the flags match the number', () => {
  let state = applyMinesweeperMove(content, level.seed!, quickPlayVersion, difficulty, initialMinesweeperState(),
    { kind: 'reveal', cell: 40 })
  const numberCell = [...state.revealed].find(cell => adjacentMines(state.mines, content, cell) > 0 &&
    neighbors(content, cell).some(neighbour => !state.revealed.has(neighbour) && !state.mines.has(neighbour)))
  assert.ok(numberCell !== undefined)
  const hiddenNeighbours = neighbors(content, numberCell!).filter(cell => !state.revealed.has(cell))
  const mineNeighbours = hiddenNeighbours.filter(cell => state.mines.has(cell))
  for (const cell of mineNeighbours) state = applyMinesweeperMove(content, level.seed!, quickPlayVersion, difficulty, state,
    { kind: 'flag', cell })
  const before = state.revealed.size
  state = applyMinesweeperMove(content, level.seed!, quickPlayVersion, difficulty, state, { kind: 'chord', cell: numberCell! })
  assert.ok(state.revealed.size > before)
})

test('revealing every safe cell wins; the next move is rejected', () => {
  let state = applyMinesweeperMove(content, level.seed!, quickPlayVersion, difficulty, initialMinesweeperState(),
    { kind: 'reveal', cell: 40 })
  const actions = [{ kind: 'reveal' as const, cell: 40 }]
  for (let cell = 0; cell < areaOf(content); cell += 1) {
    if (state.revealed.has(cell) || state.mines.has(cell)) continue
    state = applyMinesweeperMove(content, level.seed!, quickPlayVersion, difficulty, state, { kind: 'reveal', cell })
    actions.push({ kind: 'reveal', cell })
  }
  assert.equal(state.won, true)
  assert.equal(clearedSafeCells(state), areaOf(content) - content.mineCount)
  assert.throws(() => applyMinesweeperMove(content, level.seed!, quickPlayVersion, difficulty, state,
    { kind: 'flag', cell: 0 }), GameRuleError)

  const save = attemptFor(level, actions)
  assert.equal(save.completed, true)
  assert.equal(save.won, true)
  assert.equal(save.lives, undefined)
})

test('revealing a mine ends the run as an unranked, non-resumable attempt', () => {
  const first = applyMinesweeperMove(content, level.seed!, quickPlayVersion, difficulty, initialMinesweeperState(),
    { kind: 'reveal', cell: 40 })
  const mine = [...first.mines][0]!
  const state = applyMinesweeperMove(content, level.seed!, quickPlayVersion, difficulty, first, { kind: 'reveal', cell: mine })
  assert.equal(state.exploded, mine)
  assert.equal(state.won, false)
  const save = attemptFor(level, [{ kind: 'reveal', cell: 40 }, { kind: 'reveal', cell: mine }])
  assert.equal(save.completed, false)
  assert.equal(save.lives, 0)
  assert.equal(save.won, false)
  assert.equal(minesweeperSaveSchema.parse(save).exploded, mine)
})

test('move codes round-trip and replay reproduces the snapshot', () => {
  const area = areaOf(content)
  for (const kind of ['reveal', 'flag', 'chord'] as const) {
    const code = encodeMove(kind, 37, area)
    assert.deepEqual(decodeMove(code, area), { kind, cell: 37 })
  }
  const actions = [{ kind: 'reveal' as const, cell: 40 }, { kind: 'flag' as const, cell: 0 }]
  const save = attemptFor(level, actions)
  const state = replayMinesweeper(content, level.seed!, quickPlayVersion, difficulty, save.moves)
  assert.equal(state.firstClick, 40)
  assert.deepEqual(sortedCells(state.revealed), save.revealed)
  assert.deepEqual(sortedCells(state.flags), save.flags)
  assert.ok(sameCells(save.mines, state.mines))
})
