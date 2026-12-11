import type { GameLevel } from '../../game-sdk/src/index.js'
import type { LeaderboardBoardKey } from '../../game-sdk/src/leaderboards.js'
import { difficultyLabels, type DifficultyLabel } from './difficulty/config.js'
import { randomDifficulties, randomSizes, type Puzzle } from './puzzles.js'

/**
 * New Quick Play boards are grouped by measured difficulty only. The nine
 * pre-rating size/difficulty boards stay readable so existing results keep
 * their place and old links keep working, but new generated levels post to the
 * tier boards. A level's generator version decides which family it belongs to.
 */
export const nonogramLeaderboardRulesVersion = 2

function tierBoard(difficulty: DifficultyLabel): LeaderboardBoardKey {
  return { key: 'quick:' + difficulty.toLowerCase(), kind: 'quick', meta: { difficulty } }
}

function legacyBoard(size: number, difficulty: string): LeaderboardBoardKey {
  return { key: 'quick:' + size + ':' + difficulty, kind: 'quick', meta: { size, difficulty } }
}

export const nonogramQuickBoards = [
  ...difficultyLabels.map(tierBoard),
  ...randomSizes.flatMap(size => randomDifficulties.map(difficulty => legacyBoard(size, difficulty))),
]

type BoardLevel = Pick<GameLevel, 'id' | 'revision' | 'source'> & {
  difficulty?: string | null
  content?: Puzzle | null
  generatorVersion?: number | null
}

export function nonogramBoardKey(level: BoardLevel): LeaderboardBoardKey {
  const difficulty = difficultyLabels.find(value => value === level.difficulty)
  const legacy = randomDifficulties.find(value => value === level.difficulty)
  const size = level.content?.rows.length
  const knownSize = size ? randomSizes.find(value => value === size) : undefined
  if ((level.source === 'Generated' || level.source === 'Challenge') && difficulty) {
    if (level.generatorVersion === 1 && legacy && knownSize) return legacyBoard(knownSize, legacy)
    return tierBoard(difficulty)
  }
  return {
    key: 'level:' + level.id + ':' + level.revision, kind: 'level', meta: {},
    levelId: level.id, levelRevision: level.revision,
  }
}

export function parseNonogramBoard(key: string): LeaderboardBoardKey | undefined {
  if (key.startsWith('quick:')) {
    const parts = key.split(':')
    if (parts.length === 2) {
      const difficulty = difficultyLabels.find(value => value.toLowerCase() === parts[1])
      return difficulty ? tierBoard(difficulty) : undefined
    }
    if (parts.length !== 3) return undefined
    const size = randomSizes.find(value => String(value) === parts[1])
    const difficulty = randomDifficulties.find(value => value === parts[2])
    if (!size || !difficulty) return undefined
    return legacyBoard(size, difficulty)
  }
  if (!key.startsWith('level:')) return undefined
  const rest = key.slice('level:'.length)
  const separator = rest.lastIndexOf(':')
  if (separator < 1) return undefined
  const levelId = rest.slice(0, separator)
  const levelRevision = Number(rest.slice(separator + 1))
  if (!/^[a-z0-9:-]{1,64}$/.test(levelId) || !Number.isInteger(levelRevision) || levelRevision < 1) return undefined
  return { key, kind: 'level', meta: {}, levelId, levelRevision }
}

/** Canonical row and column clues for the per-puzzle cooldown. */
export function nonogramPuzzleContent(content: Puzzle) {
  return content.rows.map(row => row.join(',')).join(';') + '|' +
    content.columns.map(column => column.join(',')).join(';')
}
