import { GameRuleError, type GameResult } from '../../game-sdk/src/game.js'
import type { LeaderboardBoardKey } from '../../game-sdk/src/leaderboards.js'
import {
  formatMinesweeperSeedCode, levelDifficulty, minesweeperSaveSchema, quickPlayVersion,
} from './contracts.js'
import { clearedSafeCells } from './rules.js'
import type { MinesweeperContent, MinesweeperDifficulty, MinesweeperLevel, MinesweeperSave } from './types.js'

export const minesweeperLeaderboardRulesVersion = 1

const labels: Record<MinesweeperDifficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  extreme: 'Extreme',
  genius: 'Genius',
}

function boardFor(difficulty: MinesweeperDifficulty): LeaderboardBoardKey {
  return {
    key: 'quick:' + difficulty,
    kind: 'quick',
    // Difficulty is the fixed preset ladder; board size is an implementation
    // detail of that preset, not a player-selectable leaderboard category.
    meta: { difficulty: labels[difficulty] },
  }
}

export const minesweeperQuickBoards: readonly LeaderboardBoardKey[] = [
  boardFor('easy'), boardFor('medium'), boardFor('hard'), boardFor('extreme'), boardFor('genius'),
]

type BoardLevel = {
  id: string
  revision: number
  source: MinesweeperLevel['source']
  seed?: string | null
  generatorVersion?: number | null
  difficulty?: string | null
  content?: unknown
}

export function minesweeperBoardKey(level: BoardLevel): LeaderboardBoardKey {
  return boardFor(levelDifficulty(level))
}

export function parseMinesweeperBoard(key: string): LeaderboardBoardKey | undefined {
  const difficulty = key.startsWith('quick:') ? key.slice('quick:'.length) : ''
  return difficulty === 'easy' || difficulty === 'medium' || difficulty === 'hard' ||
    difficulty === 'extreme' || difficulty === 'genius' ? boardFor(difficulty) : undefined
}

/** The exact starting puzzle: seed, generator version, difficulty and mine layout. */
export function minesweeperPuzzleContent(level: BoardLevel) {
  const content = level.content as MinesweeperContent
  const seed = (level as MinesweeperLevel).seed ?? 'static'
  const version = (level as MinesweeperLevel).generatorVersion ?? quickPlayVersion
  return [seed, version, levelDifficulty(level), content.mines.join(',')].join('|')
}

export function minesweeperSeedCode(level: BoardLevel) {
  const seed = (level as MinesweeperLevel).seed
  const version = (level as MinesweeperLevel).generatorVersion ?? quickPlayVersion
  return seed ? formatMinesweeperSeedCode(seed, levelDifficulty(level), version) : undefined
}

export function minesweeperResult(level: BoardLevel, attempt: MinesweeperSave): GameResult {
  const save = minesweeperSaveSchema.parse(attempt)
  if (!save.won) throw new GameRuleError('minesweeper_finished_invalid')
  const content = level.content as MinesweeperContent | undefined
  return {
    value: save.elapsedMs,
    unit: 'ms',
    lowerIsBetter: true,
    aids: {
      difficulty: save.difficulty,
      width: save.width,
      height: save.height,
      mineCount: save.mineCount,
      cleared: clearedSafeCells({ mines: new Set(save.mines), revealed: new Set(save.revealed) }),
      flags: save.flags.length,
      clicks: save.moves.length,
      ...(content?.difficultyScore !== undefined ? { difficultyScore: content.difficultyScore } : {}),
      ...(content?.threeBv !== undefined ? { threeBv: content.threeBv } : {}),
      ...(content?.guesses !== undefined ? { guesses: content.guesses } : {}),
    },
    rulesVersion: minesweeperLeaderboardRulesVersion,
    puzzleContent: minesweeperPuzzleContent(level),
    seedCode: minesweeperSeedCode(level),
  }
}
