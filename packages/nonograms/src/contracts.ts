import { z } from 'zod'
import type { GameLevel } from '../../game-sdk/src/index.js'
import { definePackSchemas, packLevelFields, packLevelId, progressionRules, type PackRevision } from '../../game-sdk/src/packs.js'
import { attemptIdentity, attemptOutcome, attemptPlayOptions, challengeMutationField, mutationHeader, packRevisionField, type PlayOptions } from '../../game-sdk/src/progress.js'
import { pixelColors, type PixelColor } from './colors.js'
import {
  fromColorPicture, fromPicture, isColorPuzzle, randomColorPuzzle, randomDifficulties, randomPuzzle, randomSizes,
  type Cell, type ColorPuzzle, type ColorRun, type Puzzle, type PuzzleContent,
} from './puzzles.js'
import { sha256 } from '../../game-sdk/src/sha256.js'
import { difficultyLabels, type DifficultyLabel, type DifficultyLevel } from './difficulty/config.js'
import { createRandom, generatePuzzle, tierSizes } from './difficulty/generate.js'

export const nonogramsId = 'nonograms'
/** A new hint can be requested again after this many milliseconds. */
export const hintCooldownMs = 8_000
export const gridSizeSchema = z.literal(randomSizes)
const largestGridSize = Math.max(...randomSizes)
const line = z.array(z.number().int().min(0).max(largestGridSize)).min(1).max(Math.ceil(largestGridSize / 2))
const lines = z.array(line).max(largestGridSize)
export const puzzleSchema = z.object({ rows: lines, columns: lines }).refine(({ rows, columns }) =>
  gridSizeSchema.safeParse(rows.length).success && rows.length === columns.length &&
  [...rows, ...columns].every(runs => (runs.length === 1 && runs[0] === 0) ||
    (runs.every(run => run > 0) && runs.reduce((sum, run) => sum + run, runs.length - 1) <= rows.length)))

const colorRunSchema = z.object({
  length: z.number().int().min(1).max(largestGridSize),
  color: z.enum(pixelColors),
})
const colorLineSchema = z.array(colorRunSchema).max(largestGridSize)
const colorListSchema = z.array(z.enum(pixelColors)).min(1).max(pixelColors.length)
  .refine(colors => new Set(colors).size === colors.length)
export const colorPuzzleSchema = z.object({
  colors: colorListSchema,
  rows: z.array(colorLineSchema).max(largestGridSize),
  columns: z.array(colorLineSchema).max(largestGridSize),
}).refine(({ colors, rows, columns }) =>
  gridSizeSchema.safeParse(rows.length).success && rows.length === columns.length &&
  [...rows, ...columns].every(runs => {
    const used = runs.every(run => colors.includes(run.color))
    // Different colors may touch; only two runs of the same color need a gap.
    const minimum = runs.reduce((sum, run) => sum + run.length, 0) +
      runs.slice(0, -1).filter((run, index) => run.color === runs[index + 1].color).length
    return used && minimum <= rows.length
  }))
export const puzzleContentSchema = z.union([puzzleSchema, colorPuzzleSchema])

const marksSchema = z.array(z.literal([0, 1, 2])).max(largestGridSize ** 2)
const colorMarksSchema = z.array(z.number().int().min(0).max(pixelColors.length + 1)).max(largestGridSize ** 2)
const saveFields = {
  ...attemptIdentity, ...attemptOutcome, ...attemptPlayOptions, packRevision: packRevisionField,
  game: z.literal(nonogramsId), ruleset: z.literal(1),
  /**
   * How many distinct hints this attempt has requested. Informational only;
   * older saves and clients omit it, so it stays optional.
   */
  hintsUsed: z.number().int().min(0).max(100_000).optional(),
  /** Wall-clock time when the next new hint becomes available. */
  hintCooldownUntil: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
}
export const nonogramSaveSchema = z.discriminatedUnion('format', [
  z.object({ ...saveFields, format: z.literal(1), board: marksSchema, undo: z.array(marksSchema).max(100) }),
  z.object({ ...saveFields, format: z.literal(2), board: colorMarksSchema, undo: z.array(colorMarksSchema).max(100) }),
])
export type NonogramSave = z.infer<typeof nonogramSaveSchema>

/** Remaining cooldown before another new hint can be requested. */
export function hintCooldownRemaining(save: Pick<NonogramSave, 'hintCooldownUntil'>, now = Date.now()) {
  return Math.max(0, (save.hintCooldownUntil ?? 0) - now)
}

/**
 * Challenge rules override the player's own presentation preferences. Only
 * booleans are valid challenge rule values; unknown keys and non-boolean values
 * are ignored.
 */
export function challengePreferences(rules: Record<string, unknown> | undefined) {
  const result: { nonogramHints?: boolean; nonogramTimer?: boolean } = {}
  for (const key of ['nonogramHints', 'nonogramTimer'] as const) {
    const value = rules?.[key]
    if (typeof value === 'boolean') result[key] = value
  }
  return result
}

/**
 * Clear the player's marks while keeping the attempt intact. Outcome and
 * identity fields (elapsed time, completion, revisions, pack) are preserved. A
 * solved run is already not resettable.
 */
export function resetNonogramInput(save: NonogramSave): NonogramSave {
  if (save.completed) return save
  return { ...save, board: Array<0>(save.board.length).fill(0), undo: [] }
}

export const quickVariations = ['classic', 'color'] as const
/** The frozen pre-rating settings shape, still used by old v1 descriptors. */
export const quickSettingsSchema = z.object({
  size: gridSizeSchema,
  difficulty: z.enum(randomDifficulties),
  variation: z.enum(quickVariations).default('classic'),
})
/**
 * Version 1 keeps the original classic and color boards byte-identical. Color
 * Quick Play and color seeds stay on this version because the measured tier
 * engine only rates monochrome classic puzzles.
 */
export const legacyQuickDescriptor = quickSettingsSchema.extend({ seed: z.uuid(), version: z.literal(1) })
/** Version 2 is a classic, difficulty-owned Quick Play board. */
export const quickDescriptorV2 = z.object({
  seed: z.uuid(), difficulty: z.enum(difficultyLabels), version: z.literal(2),
})
export const quickDescriptor = z.union([quickDescriptorV2, legacyQuickDescriptor])
export const nonogramMutation = mutationHeader.extend({ data: nonogramSaveSchema, ...challengeMutationField, quickPlay: quickDescriptor.optional() })
export type QuickDescriptor = z.infer<typeof quickDescriptor>
export type LegacyQuickDescriptor = z.infer<typeof legacyQuickDescriptor>
export type TierQuickDescriptor = z.infer<typeof quickDescriptorV2>

const pictureSchema = z.array(z.string().regex(/^[.#]+$/).max(largestGridSize)).max(largestGridSize)
const colorPictureSchema = z.array(z.string().regex(/^[.bgnoprty]+$/).max(largestGridSize)).max(largestGridSize)
export const nonogramRulesSchema = progressionRules.extend({
  hints: z.boolean().optional(),
  hideClueConflicts: z.boolean().optional(),
  timeTrial: z.boolean().optional(),
})
export type NonogramRules = z.infer<typeof nonogramRulesSchema>
const entry = z.object({
  ...packLevelFields,
  rules: nonogramRulesSchema.omit({ inOrder: true }).partial().optional(),
  ruleset: z.literal(1),
  content: puzzleContentSchema,
  picture: pictureSchema.optional(),
  colorPicture: colorPictureSchema.optional(),
})
  .refine(({ picture, colorPicture, content }) => {
    if (isColorPuzzle(content)) {
      if (!colorPicture) return true
      try {
        return JSON.stringify(fromColorPicture(colorPicture, content.colors)) === JSON.stringify(content)
      } catch {
        return false
      }
    }
    return !picture || (picture.length === content.rows.length &&
      picture.every(row => row.length === picture.length) && JSON.stringify(fromPicture(picture)) === JSON.stringify(content))
  })
export const nonogramPacks = definePackSchemas(nonogramsId, z.enum(['default', 'cockatoos']),
  nonogramRulesSchema, entry, entry)
export type NonogramEntry = z.infer<typeof entry>
export type NonogramPack = PackRevision<z.infer<typeof nonogramPacks.published>>

export interface NonogramLevel extends GameLevel {
  content: PuzzleContent
  difficulty?: DifficultyLabel
}

export function nonogramLevels(pack: NonogramPack): NonogramLevel[] {
  const levels: NonogramLevel[] = []
  for (const chapter of pack.data.chapters) {
    for (const [index, entry] of chapter.puzzles.entries()) {
      levels.push({
        game: nonogramsId, id: entry.levelId ?? packLevelId(pack.id, chapter.id, index + 1),
        revision: entry.levelRevision ?? pack.revision,
        title: entry.title, ruleset: entry.ruleset, content: entry.content, source: pack.builtIn ? 'Built-in' : 'Creator',
        pack: { id: pack.id, revision: pack.revision, stop: levels.length + 1, chapter: chapter.id },
      })
    }
  }
  return levels
}

export function sameNonogramLevel(entry: NonogramEntry, rules: NonogramRules, previous: NonogramEntry, oldRules: NonogramRules) {
  return JSON.stringify(entry.content) === JSON.stringify(previous.content) &&
    (rules.hints !== false) === (oldRules.hints !== false) &&
    Boolean(rules.hideClueConflicts) === Boolean(oldRules.hideClueConflicts) &&
    Boolean(rules.timeTrial) === Boolean(oldRules.timeTrial)
}

export function createNonogramAttempt(level: NonogramLevel, pack?: PackRevision, playOptions?: PlayOptions): NonogramSave {
  const color = isColorPuzzle(level.content)
  const length = level.content.rows.length * level.content.columns.length
  const common = {
    game: nonogramsId, level: level.id, levelRevision: level.revision, ruleset: 1,
    elapsedMs: 0, completed: false, packRevision: pack?.revision,
    ...(playOptions ? { playOptions } : {}),
  } as const
  return color
    ? { ...common, format: 2, board: Array<number>(length).fill(0), undo: [] }
    : { ...common, format: 1, board: Array<0>(length).fill(0), undo: [] }
}

export async function quickNonogram(descriptor: QuickDescriptor): Promise<NonogramLevel | undefined> {
  return descriptor.version === 2
    ? tierQuickNonogram(descriptor)
    : legacyQuickNonogram(descriptor)
}

/** Frozen v1 generation: old classic and color seeds must keep their boards. */
async function legacyQuickNonogram(descriptor: LegacyQuickDescriptor): Promise<NonogramLevel | undefined> {
  const { seed, size, difficulty, variation } = descriptor
  // Classic keeps its original seed digest so old seed codes still make the
  // exact same board and level id. Color gets a separate digest.
  const key = variation === 'color'
    ? JSON.stringify([1, seed, size, difficulty, 'color'])
    : JSON.stringify([1, seed, size, difficulty])
  const bytes = await sha256(new TextEncoder().encode(key))
  let state = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0)
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
  const content = variation === 'color'
    ? randomColorPuzzle({ size, difficulty }, random)
    : randomPuzzle({ size, difficulty }, random)
  if (!content) return undefined
  return {
    game: nonogramsId, id: quickId(bytes), title: variation === 'color' ? 'Color' : 'Random puzzle',
    ruleset: 1, revision: 1, source: 'Generated', seed, generatorVersion: 1, content, difficulty,
  }
}

/**
 * The tier generation path, classic monochrome only. The requested difficulty
 * is a target: the generator only returns a board whose measured difficulty
 * equals it. The board size is part of the difficulty profile.
 */
async function tierQuickNonogram(descriptor: TierQuickDescriptor): Promise<NonogramLevel | undefined> {
  const { seed, difficulty } = descriptor
  const level = (difficultyLabels.indexOf(difficulty) + 1) as DifficultyLevel
  const key = JSON.stringify([2, seed, difficulty])
  const bytes = await sha256(new TextEncoder().encode(key))
  const id = quickId(bytes)
  const sizes = [...tierSizes[level]]
  // Hard has two supported sizes; the seed chooses which one is tried first so
  // both appear in Quick Play. The fallback keeps generation deterministic.
  if (sizes.length > 1 && bytes[0]! % 2 === 1) sizes.reverse()
  for (const size of sizes) {
    const random = createRandom('nonograms|2|' + seed + '|' + difficulty + '|' + size)
    const generated = generatePuzzle({ width: size, height: size, target: level, random })
    if (generated.status !== 'generated') continue
    return {
      game: nonogramsId, id, title: 'Random puzzle', ruleset: 1, revision: 1,
      source: 'Generated', seed, generatorVersion: 2, content: generated.content, difficulty,
    }
  }
  return undefined
}

function quickId(bytes: Uint8Array) {
  return 'nonograms-quick-' + [...bytes.slice(0, 16)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

export type { Cell, ColorPuzzle, ColorRun, PixelColor, Puzzle, PuzzleContent }
