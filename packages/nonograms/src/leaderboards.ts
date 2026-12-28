import type { GameLevel } from '../../game-sdk/src/index.js'
import type { LeaderboardBoardKey } from '../../game-sdk/src/leaderboards.js'
import { difficultyLabels, type DifficultyLabel } from './difficulty/config.js'
import { gradePuzzle } from './difficulty/grade.js'
import { isColorPuzzle, randomDifficulties, randomSizes, type PuzzleContent } from './puzzles.js'

/**
 * Classic Quick Play groups by measured difficulty tier. The old Classic
 * size/difficulty boards are retired; their results are re-graded into tiers by
 * the server's background migration. Color boards keep their separate
 * size/difficulty keys because Color is not measured by this engine. The seed
 * stays on the result so another player can reopen the exact clue grid.
 */
export const nonogramLeaderboardRulesVersion = 2

function tierBoard(difficulty: DifficultyLabel): LeaderboardBoardKey {
  return { key: 'quick:' + difficulty.toLowerCase(), kind: 'quick', meta: { difficulty } }
}

const quickBoard = (size: number, difficulty: string, color: boolean): LeaderboardBoardKey => ({
  key: 'quick:' + (color ? 'color:' : '') + size + ':' + difficulty,
  kind: 'quick',
  meta: color ? { size, difficulty, variation: 'color', variationLabel: 'Color' } : { size, difficulty },
})

export const nonogramQuickBoards = [
  ...difficultyLabels.map(tierBoard),
  ...randomSizes.flatMap(size =>
    randomDifficulties.map(difficulty => quickBoard(size, difficulty, true))),
]

type BoardLevel = Pick<GameLevel, 'id' | 'revision' | 'source'> & {
  difficulty?: string | null
  content?: PuzzleContent | null
  generatorVersion?: number | null
}

function levelBoard(level: BoardLevel): LeaderboardBoardKey {
  return {
    key: 'level:' + level.id + ':' + level.revision, kind: 'level', meta: {},
    levelId: level.id, levelRevision: level.revision,
  }
}

export function nonogramBoardKey(level: BoardLevel): LeaderboardBoardKey {
  const tier = difficultyLabels.find(value => value === level.difficulty)
  const legacy = randomDifficulties.find(value => value === level.difficulty)
  const size = level.content?.rows.length
  const knownSize = size ? randomSizes.find(value => value === size) : undefined
  const color = level.content ? isColorPuzzle(level.content) : false
  const generated = level.source === 'Generated' || level.source === 'Challenge'
  if (generated && color) {
    return knownSize && legacy ? quickBoard(knownSize, legacy, true) : levelBoard(level)
  }
  if (generated && level.generatorVersion !== 2 && legacy) {
    if (!knownSize || !level.content) return levelBoard(level)
    if (isColorPuzzle(level.content)) return quickBoard(knownSize, legacy, true)
    // A v1 Classic level is re-graded with the current rules so old seeds and
    // old saved attempts post to the measured tier board, not a retired one.
    const report = gradePuzzle(level.content, { computeSweeps: false })
    return report.status === 'rated' && report.difficultyLabel
      ? tierBoard(report.difficultyLabel)
      : levelBoard(level)
  }
  if (generated && tier) return tierBoard(tier)
  return levelBoard(level)
}

export function parseNonogramBoard(key: string): LeaderboardBoardKey | undefined {
  if (key.startsWith('quick:')) {
    const parts = key.split(':')
    if (parts.length === 2) {
      const difficulty = difficultyLabels.find(value => value.toLowerCase() === parts[1])
      return difficulty ? tierBoard(difficulty) : undefined
    }
    if (parts.length !== 4 || parts[1] !== 'color') return undefined
    const size = randomSizes.find(value => String(value) === parts[2])
    const difficulty = randomDifficulties.find(value => value === parts[3])
    if (!size || !difficulty) return undefined
    return { key, kind: 'quick', meta: { size, difficulty, variation: 'color', variationLabel: 'Color' } }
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
