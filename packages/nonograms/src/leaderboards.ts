import type { GameLevel } from '../../game-sdk/src/index.js'
import type { LeaderboardBoardKey } from '../../game-sdk/src/leaderboards.js'
import { difficultyLabels, type DifficultyLabel } from './difficulty/config.js'
import { isColorPuzzle, randomDifficulties, randomSizes, type PuzzleContent } from './puzzles.js'

/**
 * Classic Quick Play now groups by measured difficulty tier. The older classic
 * size/difficulty boards and the Color boards stay readable so existing
 * results and links keep working. The seed stays on the result so another
 * player can reopen the exact clue grid.
 */
export const nonogramLeaderboardRulesVersion = 2

function tierBoard(difficulty: DifficultyLabel): LeaderboardBoardKey {
  return { key: 'quick:' + difficulty.toLowerCase(), kind: 'quick', meta: { difficulty } }
}

const quickBoard = (size: number, difficulty: string, color: boolean): LeaderboardBoardKey => ({
  key: 'quick:' + (color ? 'color:' : '') + size + ':' + difficulty,
  kind: 'quick',
  meta: color ? { size, difficulty, color: 1 } : { size, difficulty },
})

export const nonogramQuickBoards = [
  ...difficultyLabels.map(tierBoard),
  ...randomSizes.flatMap(size =>
    randomDifficulties.flatMap(difficulty => [quickBoard(size, difficulty, false), quickBoard(size, difficulty, true)])),
]

type BoardLevel = Pick<GameLevel, 'id' | 'revision' | 'source'> & {
  difficulty?: string | null
  content?: PuzzleContent | null
  generatorVersion?: number | null
}

export function nonogramBoardKey(level: BoardLevel): LeaderboardBoardKey {
  const tier = difficultyLabels.find(value => value === level.difficulty)
  const legacy = randomDifficulties.find(value => value === level.difficulty)
  const size = level.content?.rows.length
  const knownSize = size ? randomSizes.find(value => value === size) : undefined
  const color = level.content ? isColorPuzzle(level.content) : false
  const generated = level.source === 'Generated' || level.source === 'Challenge'
  if (generated && color && knownSize && legacy) return quickBoard(knownSize, legacy, true)
  if (generated && tier) {
    if (level.generatorVersion === 1 && legacy && knownSize) return quickBoard(knownSize, legacy, false)
    return tierBoard(tier)
  }
  return { key: 'level:' + level.id + ':' + level.revision, kind: 'level', meta: {},
    levelId: level.id, levelRevision: level.revision }
}

export function parseNonogramBoard(key: string): LeaderboardBoardKey | undefined {
  if (key.startsWith('quick:')) {
    const parts = key.split(':')
    if (parts.length === 2) {
      const difficulty = difficultyLabels.find(value => value.toLowerCase() === parts[1])
      return difficulty ? tierBoard(difficulty) : undefined
    }
    const color = parts[1] === 'color'
    const [sizePart, difficultyPart] = color ? [parts[2], parts[3]] : [parts[1], parts[2]]
    if (parts.length !== (color ? 4 : 3)) return undefined
    const size = randomSizes.find(value => String(value) === sizePart)
    const difficulty = randomDifficulties.find(value => value === difficultyPart)
    if (!size || !difficulty) return undefined
    return color
      ? { key, kind: 'quick', meta: { size, difficulty, color: 1 } }
      : { key, kind: 'quick', meta: { size, difficulty } }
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
export function nonogramPuzzleContent(content: PuzzleContent) {
  if (isColorPuzzle(content))
    return 'color|' + content.colors.join(',') + '|' +
      content.rows.map(row => row.map(run => run.color + run.length).join(',')).join(';') + '|' +
      content.columns.map(column => column.map(run => run.color + run.length).join(',')).join(';')
  return content.rows.map(row => row.join(',')).join(';') + '|' +
    content.columns.map(column => column.join(',')).join(';')
}
