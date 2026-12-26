import assert from 'node:assert/strict'
import test from 'node:test'
import { autoSolveTwenty48 } from './auto-solve.js'
import { createTwenty48Attempt, quickTwenty48, validateTwenty48Attempt } from './contracts.js'
import { createRandom } from './random.js'
import { applyMove, noMoves, type Direction } from './rules.js'

function completedWithAutoSolve(seed: string, prefix: readonly number[] = []) {
  const level = quickTwenty48(seed, 1)
  const random = createRandom(seed, 1)
  let board: number[] = [...level.content.start]
  let score = 0
  const moves: number[] = []
  for (const direction of prefix) {
    const result = applyMove(board, direction as Direction, random)
    if (!result.moved) continue
    board = [...result.board]
    score += result.gain
    moves.push(direction)
  }
  const save = { ...createTwenty48Attempt(level), board, score, moves, elapsedMs: 2_000 }
  const completion = autoSolveTwenty48(level, save)
  assert.ok(completion, 'the deterministic direction cycle reaches game over')
  assert.equal(noMoves(completion.board), true)
  assert.ok(completion.moves.length > save.moves.length)
  const completed = {
    ...save,
    board: completion.board,
    score: completion.score,
    moves: completion.moves,
    completed: true,
    completedAt: 2_000,
    ...(completion.newlyReached2048 ? { reached2048At: 2_000 } : {}),
  }
  validateTwenty48Attempt(completed, level)
  return { level, save, completion, completed }
}

test('Auto Solve produces a complete server-verifiable run from a fresh save', () => {
  const { completion } = completedWithAutoSolve('auto-solve-fresh')
  assert.equal(completion.reached2048, false)
  assert.equal(completion.newlyReached2048, false)
})

test('Auto Solve continues a saved run and is deterministic', () => {
  const first = completedWithAutoSolve('auto-solve-prefix', [0, 1, 2, 3, 0, 1])
  const second = completedWithAutoSolve('auto-solve-prefix', [0, 1, 2, 3, 0, 1])
  assert.deepEqual(first.completion, second.completion)
})

test('Auto Solve refuses an inconsistent save instead of inventing a terminal board', () => {
  const level = quickTwenty48('auto-solve-invalid', 1)
  const save = { ...createTwenty48Attempt(level), score: 4 }
  assert.equal(autoSolveTwenty48(level, save), undefined)
})
