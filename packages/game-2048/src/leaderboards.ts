import type { GameLevel } from '../../game-sdk/src/index.js'
import type { LeaderboardBoardKey } from '../../game-sdk/src/leaderboards.js'
import { formatTwenty48SeedCode, quickPlayVersion, type Twenty48Level } from './contracts.js'

/** Both boards group every Classic seed together. */
export const twenty48LeaderboardRulesVersion = 1
const scoreBoardMeta = { difficulty: 'Classic', size: 4, label: 'Score' }
const timeBoardMeta = { difficulty: 'Classic', size: 4, label: 'Time to 2048' }
export const twenty48TimeBoard = {
  key: 'quick:classic:time',
  kind: 'quick' as const,
  meta: timeBoardMeta,
}
export const twenty48QuickBoards = [{
  key: 'quick:classic',
  kind: 'quick' as const,
  meta: scoreBoardMeta,
}, twenty48TimeBoard]

type BoardLevel = Pick<GameLevel, 'id' | 'revision' | 'source'> & {
  difficulty?: string | null
  content?: { start?: number[] } | null
}

export function twenty48BoardKey(level: BoardLevel): LeaderboardBoardKey {
  if (level.source === 'Generated' || level.source === 'Challenge')
    return { key: 'quick:classic', kind: 'quick', meta: scoreBoardMeta }
  return { key: 'level:' + level.id + ':' + level.revision, kind: 'level', meta: {},
    levelId: level.id, levelRevision: level.revision }
}

/** The time board exists only for Quick Play and daily-challenge runs. */
export function twenty48TimeBoardKey(level: BoardLevel): LeaderboardBoardKey | undefined {
  return level.source === 'Generated' || level.source === 'Challenge' ? twenty48TimeBoard : undefined
}

export function parseTwenty48Board(key: string): LeaderboardBoardKey | undefined {
  if (key === 'quick:classic') return { key, kind: 'quick', meta: scoreBoardMeta }
  if (key === twenty48TimeBoard.key) return twenty48TimeBoard
  if (!key.startsWith('level:')) return undefined
  const rest = key.slice('level:'.length)
  const separator = rest.lastIndexOf(':')
  if (separator < 1) return undefined
  const levelId = rest.slice(0, separator)
  const levelRevision = Number(rest.slice(separator + 1))
  if (!/^[a-z0-9:-]{1,64}$/.test(levelId) || !Number.isInteger(levelRevision) || levelRevision < 1) return undefined
  return { key, kind: 'level', meta: {}, levelId, levelRevision }
}

/** Exact starting board + generator version, used as the puzzle identity. */
export function twenty48PuzzleContent(level: Twenty48Level | BoardLevel) {
  const seed = (level as Twenty48Level).seed
  const version = (level as Twenty48Level).generatorVersion ?? quickPlayVersion
  const start = (level.content?.start ?? []).join(',')
  return (seed ?? 'static') + '|' + version + '|' + start
}

export function twenty48SeedCode(level: Twenty48Level | BoardLevel) {
  const seed = (level as Twenty48Level).seed
  const version = (level as Twenty48Level).generatorVersion ?? quickPlayVersion
  return seed ? formatTwenty48SeedCode(seed, version) : undefined
}
