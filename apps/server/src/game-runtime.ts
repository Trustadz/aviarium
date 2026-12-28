import type { FastifyInstance } from 'fastify'
import type { z } from 'zod'
import type { PoolClient } from 'pg'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { LeaderboardBoardKey, LeaderboardRecord } from '../../../packages/game-sdk/src/leaderboards.js'
import type { BuiltInPack, PackDocument, PackRevision, ProgressionRules } from '../../../packages/game-sdk/src/packs.js'
import type { AttemptMutation, GameAttempt } from '../../../packages/game-sdk/src/progress.js'
import type { PresentationFacts } from '../../../packages/game-sdk/src/presentation.js'

export interface LevelRecord extends GameLevel {
  grid?: string | null
  difficulty?: string | null
  content?: unknown
}

export interface GamePacks {
  readManifest(input: unknown): PackDocument
  readDraft(input: unknown): PackDocument
  verify(input: PackDocument, prior: readonly LevelRecord[]): PackDocument | Promise<PackDocument>
  levels(pack: PackRevision): LevelRecord[]
  builtIn: readonly BuiltInPack[]
}

export interface GameLeaderboards {
  /** Default: true. Set false to post every completion without a repeat cooldown. */
  cooldown?: boolean
  quickBoards: readonly { key: string; kind: 'quick'; meta: Record<string, string | number> }[]
  boardKey(level: LevelRecord): LeaderboardBoardKey
  parseBoard(key: string): LeaderboardBoardKey | undefined
  record(level: LevelRecord, save: GameAttempt, packTitle?: string, rules?: ProgressionRules): LeaderboardRecord
  /** Additional results that may be recorded before the attempt completes. */
  extraRecords?(level: LevelRecord, save: GameAttempt, packTitle?: string,
    rules?: ProgressionRules): readonly LeaderboardRecord[]
}

export interface ServerGame {
  id: string
  beta?: boolean
  /** Manifest seed-sharing capability; exact-board replay and seed codes require it. */
  seedSharing?: boolean
  packs?: GamePacks
  /** Data-only facts for shared level and pack surfaces. */
  presentation?: {
    level?(level: LevelRecord): PresentationFacts | undefined
    pack?(pack: PackRevision): PresentationFacts | undefined
  }
  leaderboards?: GameLeaderboards
  preferences?: z.ZodObject
  routes?(app: FastifyInstance): void
  readMutation(input: unknown): AttemptMutation
  isRetiredLevel?(attempt: GameAttempt, quickPlay?: unknown): boolean
  resolveGeneratedLevel?(db: PoolClient, mutation: AttemptMutation): Promise<LevelRecord | undefined>
  validateAttempt(attempt: GameAttempt, level: LevelRecord, rules?: ProgressionRules): void
}
