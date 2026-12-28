import { z } from 'zod'
import type { PoolClient } from 'pg'
import { GameRuleError, type GameDefinition, type GameResult, type StoredLevel } from '../../../packages/game-sdk/src/game.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { LeaderboardBoardKey, LeaderboardRecord } from '../../../packages/game-sdk/src/leaderboards.js'
import type { PackDocument, PackRevision, ProgressionRules } from '../../../packages/game-sdk/src/packs.js'
import { challengeMutationField, mutationIdentity, mutationStatus, type AttemptMutation, type GameAttempt } from '../../../packages/game-sdk/src/progress.js'
import { presentationFactsSchema, type PresentationFacts } from '../../../packages/game-sdk/src/presentation.js'
import { HttpError } from './auth.js'
import type { LevelRecord, ServerGame } from './game-runtime.js'
import { createGeneratedLevel } from './generated-level.js'

function defaultBoard(level: LevelRecord): LeaderboardBoardKey {
  return { key: 'level:' + level.id + ':' + level.revision, kind: 'level', meta: {},
    levelId: level.id, levelRevision: level.revision }
}

function defaultParseBoard(key: string): LeaderboardBoardKey | undefined {
  if (!key.startsWith('level:')) return undefined
  const rest = key.slice('level:'.length)
  const separator = rest.lastIndexOf(':')
  if (separator < 1) return undefined
  const levelId = rest.slice(0, separator)
  const levelRevision = Number(rest.slice(separator + 1))
  if (!/^[a-z0-9:-]{1,64}$/.test(levelId) || !Number.isInteger(levelRevision) || levelRevision < 1) return undefined
  return { key, kind: 'level', meta: {}, levelId, levelRevision }
}

/** Server-side view of one GameDefinition for pack, save, progress and leaderboard modules. */
export function serverGameFromDefinition(
  definition: GameDefinition<any, any, any, any>,
  options: { seedSharing?: boolean } = {},
): ServerGame {
  function facts(value: PresentationFacts | undefined) {
    return value === undefined ? undefined : presentationFactsSchema.parse(value)
  }
  const packs = definition.packs
  const boardKey = (level: LevelRecord) =>
    definition.leaderboard?.board?.(level as GameLevel) ?? defaultBoard(level)
  const extraResults = definition.leaderboard?.extraResults
  const mutationSchema = z.object({
    ...mutationIdentity,
    data: definition.play.save.schema,
    ...mutationStatus,
    ...challengeMutationField,
    presentation: presentationFactsSchema.optional(),
    cartridgeVersion: z.number().int().positive().optional(),
    // This descriptor is only a fallback for a missing level. A stale
    // generator version cannot invalidate a save against a published board.
    ...(definition.generation?.quickPlay ? { quickPlay: definition.generation.quickPlay.optional().catch(undefined) } : {}),
    // Runtime-generated levels travel as data. The server derives the
    // generation descriptor from the game definition, never from browser logic.
    level: z.unknown().optional(),
  })

  return {
    id: definition.id,
    beta: definition.meta.beta,
    ...(options.seedSharing === undefined ? {} : { seedSharing: options.seedSharing }),
    preferences: definition.preferences,
    ...(definition.presentation ? { presentation: {
      level: level => facts(definition.presentation?.level?.(level as never)),
      pack: pack => facts(definition.presentation?.pack?.(pack as never)),
    } } : {}),
    ...(packs ? { packs: {
      readManifest: (input: unknown) => packs.schemas.manifest.parse(input),
      readDraft: (input: unknown) => packs.schemas.draft.parse(input),
      async verify(input: PackDocument, prior: readonly LevelRecord[]) {
        try {
          return await packs.verify(input, prior as readonly StoredLevel[])
        } catch (error) {
          if (error instanceof GameRuleError)
            throw new HttpError(422, error.code as never, error.values as never)
          throw error
        }
      },
      levels: (pack: PackRevision) => packs.materialize(pack),
      builtIn: packs.builtIn,
    } } : {}),
    leaderboards: definition.leaderboard && {
      cooldown: definition.leaderboard.cooldown ?? true,
      quickBoards: (definition.leaderboard.quickBoards ?? [])
        .filter(board => board.kind === 'quick') as unknown as readonly { key: string; kind: 'quick'; meta: Record<string, string | number> }[],
      boardKey,
      parseBoard: key => definition.leaderboard?.parseBoard?.(key) ?? defaultParseBoard(key),
      record: (level, save, packTitle, rules) => {
        const result = definition.leaderboard!.result(level as never, save as never,
          (rules ?? definition.play.rules.defaults) as never)
        const board = boardKey(level)
        return {
          ...result,
          boardKey: board.key,
          boardKind: board.kind,
          boardMeta: board.meta,
          levelTitle: level.title,
          packTitle,
        } as LeaderboardRecord
      },
      ...(extraResults ? {
        extraRecords: (level, save, packTitle, rules) => extraResults(level as never, save as never,
          (rules ?? definition.play.rules.defaults) as never).map(result => ({
            ...result,
            boardKey: result.board.key,
            boardKind: result.board.kind,
            boardMeta: result.board.meta,
            levelTitle: level.title,
            packTitle,
          }) as LeaderboardRecord),
      } : {}),
    },
    readMutation: input => {
      const mutation = mutationSchema.parse(input) as AttemptMutation & { quickPlay?: unknown; level?: unknown }
      if (mutation.quickPlay === undefined && mutation.level !== undefined && definition.generation?.describe) {
        try {
          const described = definition.generation.describe(mutation.level as never)
          if (described && typeof described === 'object' && 'quickPlay' in described)
            mutation.quickPlay = (described as { quickPlay?: unknown }).quickPlay
        } catch { /* The game definition rejected the supplied level. */ }
      }
      return mutation
    },
    isRetiredLevel(attempt, quickPlay) {
      if (definition.play.save.isRetiredLevel?.(attempt)) return true
      const generation = definition.generation
      if (!definition.meta.beta || !generation?.quickPlay) return false
      const version = (quickPlay as { version?: unknown } | null | undefined)?.version
      if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version >= generation.version)
        return false
      const descriptor = generation.quickPlay.safeParse(quickPlay)
      return !descriptor.success && descriptor.error.issues.some(issue => issue.path.length === 1 && issue.path[0] === 'version')
    },
    async resolveGeneratedLevel(db: PoolClient, mutation: AttemptMutation) {
      const generation = definition.generation
      if (!generation?.quickPlay || mutation.data.levelRevision !== 1) return
      const parsed = generation.quickPlay.safeParse((mutation as AttemptMutation & { quickPlay?: unknown }).quickPlay)
      if (!parsed.success) return
      const descriptor = parsed.data as Record<string, unknown>
      const { seed, version: _version, ...optionInput } = descriptor
      if (typeof seed !== 'string') return
      const options = generation.options.schema.parse(optionInput)
      const level = await createGeneratedLevel(db, definition, seed, options)
      if (!level || level.id !== mutation.data.level) return
      return level
    },
    validateAttempt(input, level, rules) {
      try {
        definition.play.save.validate(input as never, level as never, {
          rules: (rules ?? definition.play.rules.defaults) as never,
        })
      } catch (error) {
        if (error instanceof GameRuleError) throw new HttpError(422, error.code as never, error.values as never)
        throw error
      }
    },
  }
}
