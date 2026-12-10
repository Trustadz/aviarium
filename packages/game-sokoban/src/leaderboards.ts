import type { GameLevel } from '../../game-sdk/src/index.js'
import type { LeaderboardBoardKey } from '../../game-sdk/src/leaderboards.js'
import { formatSeedCode } from '../../game-sdk/src/seed-code.js'
import { sokobanBoard, sokobanReplay, sokobanTiers, type SokobanContent, type SokobanTier } from './board.js'
import { sokobanGeneratorVersion } from './random.js'
import { sokobanId, sokobanSaveFormat, sokobanSaveSchema, type SokobanLevel, type SokobanSave } from './contracts.js'

export const sokobanLeaderboardRulesVersion = 1

function quickBoard(tier: SokobanTier): LeaderboardBoardKey {
  return { key: 'quick:' + tier.toLowerCase(), kind: 'quick', meta: { difficulty: tier } }
}

/** One board per published difficulty tier. */
export const sokobanQuickBoards = sokobanTiers.map(quickBoard)

type BoardLevel = Pick<GameLevel, 'id' | 'revision' | 'source'> & {
  difficulty?: string | null
  content?: SokobanContent | null
  generatorVersion?: number | null
}

function tierOf(level: BoardLevel): SokobanTier | undefined {
  return sokobanTiers.includes(level.difficulty as SokobanTier) ? level.difficulty as SokobanTier : undefined
}

export function sokobanBoardKey(level: BoardLevel): LeaderboardBoardKey {
  const tier = tierOf(level)
  if ((level.source === 'Generated' || level.source === 'Challenge') && tier)
    return quickBoard(tier)
  return { key: 'level:' + level.id + ':' + level.revision, kind: 'level', meta: {},
    levelId: level.id, levelRevision: level.revision }
}

export function parseSokobanBoard(key: string): LeaderboardBoardKey | undefined {
  const quick = /^quick:(easy|medium|hard|extreme|genius)$/.exec(key)
  if (quick) {
    const tier = quick[1]!.replace(/^./, letter => letter.toUpperCase()) as SokobanTier
    return quickBoard(tier)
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

export function sokobanPuzzleContent(content: SokobanContent, generatorVersion = sokobanGeneratorVersion) {
  return 'sokoban|v' + generatorVersion + '|' + content.width + 'x' + content.height + '|' + content.rows.join('/')
}

export function sokobanPuzzleKey(level: BoardLevel) {
  if (!level.content) return 'sokoban|v' + sokobanGeneratorVersion + '|' + level.id + ':' + level.revision
  return sokobanPuzzleContent(level.content, level.generatorVersion ?? sokobanGeneratorVersion)
}

export function sokobanSeedCode(level: BoardLevel & { seed?: string | null; difficulty?: string | null;
  generatorVersion?: number | null }) {
  if (!level.seed) return undefined
  const tier = tierOf(level) ?? 'Easy'
  return formatSeedCode({
    game: sokobanId,
    version: level.generatorVersion ?? sokobanGeneratorVersion,
    seed: level.seed,
    board: { difficulty: tier },
    options: {},
  })
}

export function sokobanResultAids(level: SokobanLevel, save: SokobanSave) {
  const board = sokobanBoard(level.content)
  const replay = sokobanReplay(board, save.history)
  return {
    difficulty: tierOf(level as BoardLevel),
    width: level.content.width,
    height: level.content.height,
    targets: board.targets.size,
    moves: replay.moves,
    pushes: replay.pushes,
    walking: replay.moves - replay.pushes,
    undos: save.undos,
  }
}
