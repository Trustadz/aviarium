import { quickPlayVersion, type Twenty48Level, type Twenty48Save } from './contracts.js'
import { createRandom } from './random.js'
import { applyMove, noMoves, type Board, type Direction } from './rules.js'

/** The maximum move log the 2048 save schema accepts. */
const maxMoves = 50_000

export interface Twenty48AutoSolve {
  board: number[]
  score: number
  moves: number[]
  reached2048: boolean
  /** True when the simulated continuation was the first to reach 2048. */
  newlyReached2048: boolean
}

/**
 * Test-environment Auto Solve. Replays the saved moves with the deterministic
 * generator, then follows a fixed direction cycle until no legal move remains.
 * The result is a complete, server-verifiable turn log rather than an invented
 * terminal board. The cycle ends quickly in practice; an unfinished simulation
 * returns undefined so the caller can report a test-completion failure.
 */
export function autoSolveTwenty48(level: Twenty48Level, save: Twenty48Save): Twenty48AutoSolve | undefined {
  if (!level.seed || save.completed) return undefined
  const random = createRandom(level.seed, level.generatorVersion ?? quickPlayVersion)
  let board: Board = [...level.content.start]
  let score = 0
  const moves: number[] = []
  let reached = false
  for (const direction of save.moves) {
    if (direction < 0 || direction > 3 || !Number.isInteger(direction)) return undefined
    const result = applyMove(board, direction as Direction, random)
    if (!result.moved) return undefined
    board = result.board
    score += result.gain
    if (result.reached2048) reached = true
    moves.push(direction)
  }
  if (board.join(',') !== save.board.join(',') || score !== save.score) return undefined
  if (reached !== (save.reached2048At !== undefined)) return undefined
  if (moves.length >= maxMoves) return undefined
  const initiallyReached = reached
  let direction: Direction = 0
  while (!noMoves(board)) {
    let moved = false
    for (let tries = 0; tries < 4; tries += 1) {
      const result = applyMove(board, direction, random)
      if (result.moved) {
        board = result.board
        score += result.gain
        if (result.reached2048) reached = true
        moves.push(direction)
        direction = ((direction + 1) % 4) as Direction
        moved = true
        break
      }
      direction = ((direction + 1) % 4) as Direction
    }
    if (!moved) return undefined
    if (moves.length >= maxMoves) return undefined
  }
  return { board: [...board], score, moves, reached2048: reached, newlyReached2048: reached && !initiallyReached }
}
