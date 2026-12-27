import { z } from 'zod'
import type { GameLevel } from '../../game-sdk/src/index.js'
import {
  definePackSchemas, packLevelFields, progressionRules, type PackDocument, type PackEntry,
} from '../../game-sdk/src/packs.js'
import {
  attemptIdentity, attemptOutcome, attemptPlayOptions, packRevisionField, type PlayOptions,
} from '../../game-sdk/src/progress.js'
import { GameRuleError } from '../../game-sdk/src/game.js'
import {
  parseZipContent, zipCellCount, zipContentSchema, zipMaxCells, zipPathIssue, zipRulesVersion,
  zipShapeName, zipShapeTitles, zipTierSchema, type ZipContent, type ZipTier,
} from './rules.js'
import { generateZipContent, generateZipPuzzle } from './generation.js'
import { seedHash, zipGeneratorVersion } from './random.js'

export const zipId = 'zip'
export const zipSaveFormat = 2
export const zipLevelRevision = 1
export const zipSeedCodeSchema = z.string().trim().min(1).max(200).regex(/^[A-Za-z0-9._~-]+$/)
export const zipRulesSchema = z.object({
  zipHints: z.boolean().default(true),
  zipTimer: z.boolean().default(true),
})
export type ZipRules = z.infer<typeof zipRulesSchema>
export const zipDefaultRules: ZipRules = { zipHints: true, zipTimer: true }

export { zipGeneratorVersion, zipRulesVersion, zipTierSchema }
export type { ZipContent, ZipTier }

export const quickDescriptor = z.object({
  seed: zipSeedCodeSchema,
  // A save from a different generator version stays on the device instead of
  // replaying a different board.
  version: z.literal(zipGeneratorVersion),
})
export type QuickDescriptor = z.infer<typeof quickDescriptor>

const entry = z.object({
  ...packLevelFields,
  ruleset: z.literal(zipRulesVersion),
  content: zipContentSchema,
})
export type ZipEntry = z.infer<typeof entry>

export const zipPacks = definePackSchemas(zipId, z.literal('classic'), progressionRules, entry, entry)

export interface ZipLevel extends GameLevel {
  content: ZipContent
  difficulty?: ZipTier
}

export function zipLevelId(seed: string, version = zipGeneratorVersion) {
  return 'zip-' + seedHash(version + '|' + seed, version)
}

/** Build a level from content that was just generated. */
export function zipLevelFromContent(seed: string, content: ZipContent, difficulty?: ZipTier,
  version = zipGeneratorVersion): ZipLevel {
  const shape = zipShapeTitles[zipShapeName(content)]
  return {
    game: zipId,
    id: zipLevelId(seed, version),
    revision: zipLevelRevision,
    ruleset: zipRulesVersion,
    title: difficulty ?? shape,
    source: 'Generated',
    seed,
    generatorVersion: version,
    ...(difficulty ? { difficulty } : {}),
    content,
  }
}

/** Synchronous so the game menu can prepare and launch offline. */
export function quickZip(seed: string, difficulty?: ZipTier, version = zipGeneratorVersion): ZipLevel {
  return zipLevelFromContent(seed, generateZipContent(seed, version), difficulty, version)
}

export const zipSaveSchema = z.object({
  ...attemptIdentity,
  ...attemptOutcome,
  ...attemptPlayOptions,
  packRevision: packRevisionField,
  game: z.literal(zipId),
  ruleset: z.literal(zipRulesVersion),
  format: z.literal(zipSaveFormat),
  /** Cell indices in drawing order. A prefix is a saved, unfinished path. */
  path: z.array(z.number().int().min(0).max(zipMaxCells - 1)).max(zipMaxCells),
  /** Steps reversed by undo, dragging back, or reset. Informational only. */
  undos: z.number().int().min(0).max(1_000_000),
  /** Hints used. Older saves default to none. */
  hints: z.number().int().min(0).max(1_000_000).default(0),
  /** Wall-clock time when the next hint becomes available. Older saves omit it. */
  hintCooldownUntil: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  /**
   * Wall-clock time when Pause froze the hint cooldown. Paused time never
   * consumes the cooldown; older saves omit it.
   */
  hintCooldownPausedAt: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
})
export type ZipSave = z.infer<typeof zipSaveSchema>

/** Remaining cooldown before the next hint can be requested. */
export function zipHintCooldownRemaining(save: Pick<ZipSave, 'hintCooldownUntil'>, now = Date.now()) {
  return Math.max(0, (save.hintCooldownUntil ?? 0) - now)
}

/** Freeze a running hint cooldown while the platform owns the paused state. */
export function pauseZipHintCooldown<T extends Pick<ZipSave, 'hintCooldownUntil'>>(
  save: T & { hintCooldownPausedAt?: number }, now = Date.now(),
): T & { hintCooldownPausedAt?: number } {
  if (save.hintCooldownPausedAt !== undefined) return save
  const remaining = zipHintCooldownRemaining(save, now)
  if (remaining <= 0) return save
  return { ...save, hintCooldownUntil: now + remaining, hintCooldownPausedAt: now }
}

/** The frozen remaining cooldown while paused; normal time otherwise. */
export function zipHintCooldownRemainingWhilePaused(
  save: Pick<ZipSave, 'hintCooldownUntil' | 'hintCooldownPausedAt'>, now = Date.now(),
) {
  if (save.hintCooldownPausedAt === undefined) return zipHintCooldownRemaining(save, now)
  return Math.max(0, (save.hintCooldownUntil ?? 0) - save.hintCooldownPausedAt)
}

/** Resume a frozen cooldown from the same remaining time, not from wall time. */
export function resumeZipHintCooldown<T extends Pick<ZipSave, 'hintCooldownUntil'>>(
  save: T & { hintCooldownPausedAt?: number }, now = Date.now(),
): T & { hintCooldownPausedAt?: number } {
  if (save.hintCooldownPausedAt === undefined) return save
  const remaining = Math.max(0, (save.hintCooldownUntil ?? 0) - save.hintCooldownPausedAt)
  return { ...save, hintCooldownUntil: remaining > 0 ? now + remaining : undefined, hintCooldownPausedAt: undefined }
}

/** Challenge rules override the player's own presentation preferences. */
export function zipChallengePreferences(rules: Record<string, unknown> | undefined) {
  const result: { zipHints?: boolean; zipTimer?: boolean } = {}
  for (const key of ['zipHints', 'zipTimer'] as const) {
    const value = rules?.[key]
    if (typeof value === 'boolean') result[key] = value
  }
  return result
}

export function createZipAttempt(level: ZipLevel, playOptions?: PlayOptions): ZipSave {
  const content = parseZipContent(level.content)
  return {
    game: zipId,
    level: level.id,
    levelRevision: level.revision,
    ruleset: zipRulesVersion,
    format: zipSaveFormat,
    elapsedMs: 0,
    completed: false,
    path: [content.checkpoints[0]!],
    undos: 0,
    hints: 0,
    ...(playOptions ? { playOptions } : {}),
  }
}

/**
 * The server's source of truth. A prefix is checked against the visible walls,
 * playable cells and checkpoint order; a completed path must cover the whole
 * playable area and end on the last checkpoint.
 */
export function validateZipAttempt(input: unknown, level: ZipLevel): void {
  const save = zipSaveSchema.parse(input)
  const content = parseZipContent(level.content)
  if (save.level !== level.id || save.levelRevision !== level.revision ||
      save.ruleset !== level.ruleset || save.format !== zipSaveFormat)
    throw new GameRuleError('zip_level_invalid')
  if (save.path.length > zipCellCount(content)) throw new GameRuleError('zip_path_length')
  const issue = zipPathIssue(content, save.path, save.completed)
  if (issue) throw new GameRuleError(issue)
}

export function zipPackLevel(entry: ZipEntry, pack: { id: string; revision: number; builtIn: boolean },
  stop: number): ZipLevel {
  return {
    game: zipId,
    id: entry.levelId ?? ('pack:' + pack.id + ':' + stop),
    revision: entry.levelRevision ?? pack.revision,
    ruleset: entry.ruleset,
    title: entry.title,
    source: pack.builtIn ? 'Built-in' : 'Creator',
    content: entry.content,
    pack: { id: pack.id, revision: pack.revision, stop },
  }
}

export const zipPackDocument = zipPacks.published as unknown as z.ZodType<PackDocument>
export type ZipPackEntry = PackEntry & { content: ZipContent }

export function zipGeneratedPuzzle(seed: string, version = zipGeneratorVersion) {
  return generateZipPuzzle(seed, version)
}
