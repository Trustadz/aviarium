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
  parseSokobanContent, sokobanBoard, sokobanDirections, sokobanReplay, sokobanRulesVersion, sokobanTiers,
  type SokobanContent, type SokobanTier,
} from './board.js'
import { generateSokobanPuzzle } from './generator.js'
import { seedHash, sokobanGeneratorVersion } from './random.js'

export const sokobanId = 'sokoban'
export const sokobanSaveFormat = 1
export const sokobanLevelRevision = 1
export const sokobanMaxHistory = 20_000
export const sokobanSeedCodeSchema = z.string().trim().min(1).max(200).regex(/^[A-Za-z0-9._~-]+$/)
export const sokobanDirectionSchema = z.enum(sokobanDirections)
export const sokobanTierSchema = z.enum(sokobanTiers)

export { sokobanGeneratorVersion, sokobanRulesVersion, sokobanTiers }
export type { SokobanContent, SokobanTier }

export const quickDescriptor = z.object({
  seed: sokobanSeedCodeSchema,
  version: z.literal(sokobanGeneratorVersion),
  difficulty: sokobanTierSchema,
})
export type SokobanQuickDescriptor = z.infer<typeof quickDescriptor>

const entry = z.object({
  ...packLevelFields,
  ruleset: z.literal(sokobanRulesVersion),
  content: z.object({
    width: z.number().int().min(5).max(10),
    height: z.number().int().min(5).max(12),
    rows: z.array(z.string().min(5).max(10)).min(5).max(12),
  }),
})
export type SokobanEntry = z.infer<typeof entry>

export const sokobanPacks = definePackSchemas(sokobanId, z.literal('classic'), progressionRules, entry, entry)

export interface SokobanLevel extends GameLevel {
  content: SokobanContent
  difficulty?: SokobanTier
}

export function sokobanLevelId(seed: string, difficulty: SokobanTier, version = sokobanGeneratorVersion) {
  return 'sokoban-' + seedHash(version + '|' + difficulty + '|' + seed, version)
}

export function sokobanLevelFromContent(seed: string, content: SokobanContent, difficulty: SokobanTier,
  version = sokobanGeneratorVersion): SokobanLevel {
  return {
    game: sokobanId,
    id: sokobanLevelId(seed, difficulty, version),
    revision: sokobanLevelRevision,
    ruleset: sokobanRulesVersion,
    title: difficulty,
    source: 'Generated',
    seed,
    generatorVersion: version,
    difficulty,
    content,
  }
}

/** Synchronous so the game menu can prepare and launch offline. */
export function quickSokoban(seed: string, difficulty: SokobanTier, version = sokobanGeneratorVersion): SokobanLevel {
  const puzzle = generateSokobanPuzzle(seed, difficulty, version)
  return sokobanLevelFromContent(seed, puzzle.content, difficulty, version)
}

export const sokobanSaveSchema = z.object({
  ...attemptIdentity,
  ...attemptOutcome,
  ...attemptPlayOptions,
  packRevision: packRevisionField,
  game: z.literal(sokobanId),
  ruleset: z.literal(sokobanRulesVersion),
  format: z.literal(sokobanSaveFormat),
  /** Every successful player step, including pushes. */
  history: z.array(sokobanDirectionSchema).max(sokobanMaxHistory),
  /** Undo and reset actions. Informational for the result. */
  undos: z.number().int().min(0).max(1_000_000),
})
export type SokobanSave = z.infer<typeof sokobanSaveSchema>

export function createSokobanAttempt(level: SokobanLevel, playOptions?: PlayOptions): SokobanSave {
  parseSokobanContent(level.content)
  return {
    game: sokobanId,
    level: level.id,
    levelRevision: level.revision,
    ruleset: sokobanRulesVersion,
    format: sokobanSaveFormat,
    elapsedMs: 0,
    completed: false,
    history: [],
    undos: 0,
    ...(playOptions ? { playOptions } : {}),
  }
}

/**
 * The server's source of truth: replay every step from the level start. A
 * completed save must end with every box on a target; a partial save may stop
 * anywhere. This proves the player could reach behind every box it pushed.
 */
export function validateSokobanAttempt(input: unknown, level: SokobanLevel): void {
  const save = sokobanSaveSchema.parse(input)
  if (save.level !== level.id || save.levelRevision !== level.revision ||
      save.ruleset !== level.ruleset || save.format !== sokobanSaveFormat)
    throw new GameRuleError('sokoban_level_invalid')
  const content = parseSokobanContent(level.content)
  const board = sokobanBoard(content)
  let replay
  try { replay = sokobanReplay(board, save.history) } catch { throw new GameRuleError('sokoban_move_invalid') }
  if (save.completed && !replay.solved) throw new GameRuleError('sokoban_save_incomplete')
  if (!save.completed && replay.solved) throw new GameRuleError('sokoban_save_not_completed')
}

export function sokobanPackLevel(entry: SokobanEntry, pack: { id: string; revision: number; builtIn: boolean },
  stop: number): SokobanLevel {
  return {
    game: sokobanId,
    id: entry.levelId ?? ('pack:' + pack.id + ':' + stop),
    revision: entry.levelRevision ?? pack.revision,
    ruleset: entry.ruleset,
    title: entry.title,
    source: pack.builtIn ? 'Built-in' : 'Creator',
    content: entry.content,
    pack: { id: pack.id, revision: pack.revision, stop },
  }
}

export const sokobanPackDocument = sokobanPacks.published as unknown as z.ZodType<PackDocument>
export type SokobanPackEntry = PackEntry & { content: SokobanContent }

export function sokobanGeneratedPuzzle(seed: string, difficulty: SokobanTier, version = sokobanGeneratorVersion) {
  return generateSokobanPuzzle(seed, difficulty, version)
}
