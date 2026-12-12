import type { GameLevel } from '../../game-sdk/src/index.js'
import type { GameAttempt } from '../../game-sdk/src/progress.js'

export const minesweeperDifficulties = ['easy', 'medium', 'hard', 'extreme', 'genius'] as const
export type MinesweeperDifficulty = typeof minesweeperDifficulties[number]

export interface MinesweeperPreset {
  key: MinesweeperDifficulty
  label: 'Easy' | 'Medium' | 'Hard' | 'Extreme' | 'Genius'
  width: number
  height: number
  mineCount: number
}

export interface MinesweeperContent {
  width: number
  height: number
  mineCount: number
  /** The canonical, seed-derived mine cells, sorted ascending. */
  mines: number[]
  /** Calculated difficulty, independent of the player's chosen first cell. */
  difficultyScore?: number
  difficultyBand?: MinesweeperDifficulty
  threeBv?: number
  openings?: number
  guesses?: number
  technique?: 'single' | 'subset' | 'guess'
}

export interface MinesweeperLevel extends GameLevel {
  content: MinesweeperContent
  difficulty?: string
}

/**
 * The attempt keeps a derived snapshot next to its move log so a resumed game
 * can render immediately. The server replays `moves` and rejects a snapshot
 * that does not match.
 *
 * A loss ends the attempt with `lives: 0` instead of `completed: true`. The
 * platform uses that established signal for a finished-but-unranked run
 * (the same way Sudoku's out-of-lives ends a puzzle): it is not resumable and
 * it never posts a time to the leaderboard.
 */
export interface MinesweeperSave extends GameAttempt {
  game: 'minesweeper'
  ruleset: 1
  format: 2
  width: number
  height: number
  mineCount: number
  difficulty: MinesweeperDifficulty
  /** One encoded action per meaningful input: 0 reveal, 1 flag, 2 chord. */
  moves: number[]
  firstClick: number | null
  mines: number[]
  revealed: number[]
  flags: number[]
  exploded: number | null
  won: boolean
  /** Set to 0 only when a mine ends the run. */
  lives?: 0
}
