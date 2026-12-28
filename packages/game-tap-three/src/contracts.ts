import { z } from 'zod'
import type { GameLevel } from '../../game-sdk/src/index.js'
import {
  attemptIdentity, attemptOutcome, attemptPlayOptions, packRevisionField, type PlayOptions,
} from '../../game-sdk/src/progress.js'
import { GameRuleError } from '../../game-sdk/src/game.js'

export const tapThreeId = 'tap-three'
export const tapThreeRulesVersion = 1
export const tapThreeSaveFormat = 1
export const tapThreeGeneratorVersion = 1
export const tapThreeTarget = 3

export const seedSchema = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9._~-]+$/)

export const quickDescriptor = z.object({
  seed: seedSchema,
  version: z.literal(tapThreeGeneratorVersion),
})
export type QuickDescriptor = z.infer<typeof quickDescriptor>

export const tapThreeSaveSchema = z.object({
  ...attemptIdentity,
  ...attemptOutcome,
  ...attemptPlayOptions,
  packRevision: packRevisionField,
  game: z.literal(tapThreeId),
  ruleset: z.literal(tapThreeRulesVersion),
  format: z.literal(tapThreeSaveFormat),
  /** Number of taps made toward the three-tap goal. */
  taps: z.number().int().min(0).max(tapThreeTarget),
})
export type TapThreeSave = z.infer<typeof tapThreeSaveSchema>

export interface TapThreeLevel extends GameLevel {
  content: { target: 3 }
}

/** Stable generated-level id shared by the server, runtime and offline preparation. */
export function tapThreeLevelId(seed: string) {
  let hash = 2166136261
  for (const character of seed) {
    hash ^= character.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return 'tap-three-' + (hash >>> 0).toString(16).padStart(8, '0')
}

export function quickTapThree(seed: string, version = tapThreeGeneratorVersion): TapThreeLevel {
  return {
    game: tapThreeId,
    id: tapThreeLevelId(seed),
    revision: 1,
    ruleset: tapThreeRulesVersion,
    title: 'Tap Three',
    source: 'Generated',
    seed,
    generatorVersion: version,
    content: { target: tapThreeTarget },
  }
}

export function createTapThreeAttempt(level: TapThreeLevel, playOptions?: PlayOptions): TapThreeSave {
  return {
    game: tapThreeId,
    level: level.id,
    levelRevision: level.revision,
    ruleset: tapThreeRulesVersion,
    format: tapThreeSaveFormat,
    elapsedMs: 0,
    completed: false,
    taps: 0,
    ...(playOptions ? { playOptions } : {}),
  }
}

export function validateTapThreeAttempt(attempt: TapThreeSave) {
  if (attempt.completed && attempt.taps !== tapThreeTarget)
    throw new GameRuleError('tap_three_incomplete')
  if (!attempt.completed && attempt.taps >= tapThreeTarget)
    throw new GameRuleError('tap_three_should_complete')
}
