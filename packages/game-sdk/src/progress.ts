import { z } from 'zod'
import { presentationFactsSchema, type PresentationFacts } from './presentation.js'

export const attemptIdentity = {
  level: z.string().min(1).max(64),
  levelRevision: z.number().int().positive(),
  ruleset: z.number().int().positive(),
  format: z.number().int().positive(),
}

export const attemptOutcome = {
  elapsedMs: z.number().int().min(0).max(365 * 86400_000),
  completed: z.boolean(),
  completedAt: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  /** The game has ended this run (win, loss, manual finish or other terminal state). */
  ended: z.boolean().optional(),
  /** The game allows this attempt to continue; defaults to !attemptEnded(attempt). */
  resumable: z.boolean().optional(),
}

export const packRevisionField = z.number().int().positive().optional()

/** Player-selected presentation options captured with a generated attempt. */
export const playOptionValue = z.union([z.boolean(), z.number(), z.string(), z.null()])
export const playOptionsSchema = z.record(z.string(), playOptionValue)
export type PlayOptions = Record<string, boolean | number | string | null>
export const attemptPlayOptions = { playOptions: playOptionsSchema.optional() }

export const attemptHeader = z.object({ game: z.string().min(1).max(64), ...attemptIdentity, ...attemptOutcome,
  ...attemptPlayOptions, packRevision: packRevisionField })
export type GameAttempt = z.infer<typeof attemptHeader>

export interface SavedAttempt<Attempt extends GameAttempt = GameAttempt> {
  id: string
  revision: number
  data: Attempt
  parentId?: string
  archived: boolean
  updatedAt?: number | null
  /** Optional data-only facts for platform surfaces; never authoritative gameplay state. */
  presentation?: PresentationFacts | null
  /**
   * Platform-owned origin metadata: the cartridge package version that first
   * created this save. It is not game data and is not shown to the runtime.
   */
  cartridgeVersion?: number
  /** Present when this save belongs to a daily-challenge claim. */
  challenge?: {
    attemptId: string
    /** Server status after a sync; optional for a locally claimed attempt. */
    status?: 'started' | 'completed' | 'closed'
    ranked?: boolean
    invalid?: boolean
    slotId?: string
    occurrenceId?: string
    endsAt?: string
    game?: string
  }
}

export const mutationIdentity = {
  mutationId: z.uuid(), sessionId: z.uuid(), baseRevision: z.number().int().nonnegative(),
}
export const mutationStatus = {
  archived: z.boolean(), updatedAt: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  archiveIfUnchanged: z.literal(true).optional(),
  /** Test deployments only: backdate the leaderboard posting time for seeded data. */
  seedRecordedAt: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
}
export const challengeMutationField = {
  /** Daily-challenge claim; absent for normal practice/Quick Play. */
  challenge: z.object({ attemptId: z.uuid() }).optional(),
}
export const mutationHeader = z.object({ ...mutationIdentity, data: attemptHeader, ...mutationStatus, ...challengeMutationField,
  /** Data-only facts for shared surfaces, kept separate from game-owned save data. */
  presentation: presentationFactsSchema.optional(),
  /** Platform-owned origin cartridge version; never part of the game save. */
  cartridgeVersion: z.number().int().positive().optional() })
export type AttemptMutation<Attempt extends GameAttempt = GameAttempt> =
  Omit<z.infer<typeof mutationHeader>, 'data'> & { data: Attempt }

export const levelKey = (level: string, revision: number) => level + ':' + revision
/**
 * Generic attempt lifecycle. Games may end a run without marking it completed
 * (for example a loss); the platform never infers that from game-owned fields.
 */
export function attemptEnded(attempt: Pick<GameAttempt, 'completed' | 'ended'>) {
  return attempt.ended ?? attempt.completed
}

export function attemptResumable(attempt: Pick<GameAttempt, 'completed' | 'ended' | 'resumable'>) {
  return attempt.resumable ?? !attemptEnded(attempt)
}

export function isResumable(attempt: Pick<SavedAttempt, 'data' | 'archived'>) {
  return !attempt.archived && attemptResumable(attempt.data)
}
