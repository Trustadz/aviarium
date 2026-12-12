import type { GameLevel } from '../../game-sdk/src/index.js'
import type { LeaderboardBoardKey } from '../../game-sdk/src/leaderboards.js'
import { formatSeedCode } from '../../game-sdk/src/seed-code.js'
import {
  zipCellCount, zipShapeName, zipShapeTitles, zipTiers, zipPuzzleContent,
  type ZipContent, type ZipTier,
} from './rules.js'
import { zipGeneratorVersion } from './random.js'
import { zipId, type ZipLevel } from './contracts.js'

export const zipLeaderboardRulesVersion = 2

function quickBoard(tier: ZipTier): LeaderboardBoardKey {
  return {
    key: 'quick:' + tier.toLowerCase(),
    kind: 'quick',
    meta: { difficulty: tier },
  }
}

/** One board per measured difficulty tier. Shape and size vary inside a tier. */
export const zipQuickBoards = zipTiers.map(quickBoard)

type BoardLevel = Pick<GameLevel, 'id' | 'revision' | 'source'> & {
  difficulty?: string | null
  content?: ZipContent | null
  generatorVersion?: number | null
}

function tierOf(level: BoardLevel): ZipTier | undefined {
  return zipTiers.includes(level.difficulty as ZipTier) ? level.difficulty as ZipTier : undefined
}

export function zipBoardKey(level: BoardLevel): LeaderboardBoardKey {
  const tier = tierOf(level)
  if ((level.source === 'Generated' || level.source === 'Challenge') && tier)
    return quickBoard(tier)
  return { key: 'level:' + level.id + ':' + level.revision, kind: 'level', meta: {},
    levelId: level.id, levelRevision: level.revision }
}

export function parseZipBoard(key: string): LeaderboardBoardKey | undefined {
  const quick = /^quick:(easy|medium|hard|extreme|genius)$/.exec(key)
  if (quick) {
    const tier = quick[1]!.replace(/^./, letter => letter.toUpperCase()) as ZipTier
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

export function zipPuzzleKey(level: BoardLevel) {
  const content = level.content
  if (!content) return 'zip|v' + zipGeneratorVersion + '|' + level.id + ':' + level.revision
  return zipPuzzleContent(content, level.generatorVersion ?? zipGeneratorVersion)
}

export function zipSeedCode(level: BoardLevel & { seed?: string | null; generatorVersion?: number | null }) {
  if (!level.seed) return undefined
  if (level.generatorVersion && level.generatorVersion !== zipGeneratorVersion) return undefined
  return formatSeedCode({
    game: zipId,
    version: level.generatorVersion ?? zipGeneratorVersion,
    seed: level.seed,
    board: {},
    options: {},
  })
}

export function zipResultAids(level: ZipLevel, undos: number) {
  const content = level.content
  return {
    difficulty: tierOf(level as BoardLevel),
    shape: zipShapeName(content),
    shapeTitle: zipShapeTitles[zipShapeName(content)],
    size: content.width,
    width: content.width,
    height: content.height,
    cells: zipCellCount(content),
    checkpoints: content.checkpoints.length,
    walls: content.walls.length,
    undos,
  }
}
