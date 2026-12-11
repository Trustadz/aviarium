import { z } from 'zod'
import type { GameLevel } from '../../game-sdk/src/index.js'
import { definePackSchemas, packLevelFields, packLevelId, progressionRules, type PackRevision } from '../../game-sdk/src/packs.js'
import { attemptIdentity, attemptOutcome, attemptPlayOptions, challengeMutationField, mutationHeader, packRevisionField, type PlayOptions } from '../../game-sdk/src/progress.js'
import { fromPicture, randomDifficulties, randomPuzzle, randomSizes, type Cell, type Puzzle } from './puzzles.js'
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

const marksSchema = z.array(z.literal([0, 1, 2])).max(largestGridSize ** 2)
export const nonogramSaveSchema = z.object({
  ...attemptIdentity, ...attemptOutcome, ...attemptPlayOptions, packRevision: packRevisionField,
  game: z.literal(nonogramsId), ruleset: z.literal(1), format: z.literal(1),
  board: marksSchema, undo: z.array(marksSchema).max(100),
  /**
   * How many distinct hints this attempt has requested. Informational only;
   * older saves and clients omit it, so it stays optional.
   */
  hintsUsed: z.number().int().min(0).max(100_000).optional(),
  /** Wall-clock time when the next new hint becomes available. */
  hintCooldownUntil: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
})
export type NonogramSave = z.infer<typeof nonogramSaveSchema>

/** Remaining cooldown before another new hint can be requested. */
export function hintCooldownRemaining(save: Pick<NonogramSave, 'hintCooldownUntil'>, now = Date.now()) {
  return Math.max(0, (save.hintCooldownUntil ?? 0) - now)
}

/**
 * Clear the player's marks while keeping the attempt intact. Outcome and
 * identity fields (elapsed time, completion, revisions, pack) are preserved. A
 * solved run is already not resettable.
 */
export function resetNonogramInput(save: NonogramSave): NonogramSave {
  if (save.completed) return save
  return { ...save, board: Array<Cell>(save.board.length).fill(0), undo: [] }
}

/** The pre-rating Quick Play descriptor kept for old seeds and saved attempts. */
export const legacyQuickDescriptor = z.object({
  seed: z.uuid(), size: gridSizeSchema, difficulty: z.enum(randomDifficulties), version: z.literal(1),
})
/** A difficulty-owned Quick Play descriptor. The generator picks the board size. */
export const quickDescriptorV2 = z.object({
  seed: z.uuid(), difficulty: z.enum(difficultyLabels), version: z.literal(2),
})
export const quickDescriptor = z.union([quickDescriptorV2, legacyQuickDescriptor])
export const nonogramMutation = mutationHeader.extend({ data: nonogramSaveSchema, ...challengeMutationField, quickPlay: quickDescriptor.optional() })
export type QuickDescriptor = z.infer<typeof quickDescriptor>
export type LegacyQuickDescriptor = z.infer<typeof legacyQuickDescriptor>
export type TierQuickDescriptor = z.infer<typeof quickDescriptorV2>

const pictureSchema = z.array(z.string().regex(/^[.#]+$/).max(largestGridSize)).max(largestGridSize)
export const nonogramRulesSchema = progressionRules.extend({
  hints: z.boolean().optional(),
  hideClueConflicts: z.boolean().optional(),
  timeTrial: z.boolean().optional(),
})
export type NonogramRules = z.infer<typeof nonogramRulesSchema>
const entry = z.object({ ...packLevelFields, rules: nonogramRulesSchema.omit({ inOrder: true }).partial().optional(), ruleset: z.literal(1), content: puzzleSchema, picture: pictureSchema.optional() })
  .refine(({ picture, content }) => !picture || (picture.length === content.rows.length &&
    picture.every(row => row.length === picture.length) && JSON.stringify(fromPicture(picture)) === JSON.stringify(content)))
export const nonogramPacks = definePackSchemas(nonogramsId, z.enum(['default', 'cockatoos']),
  nonogramRulesSchema, entry, entry)
export type NonogramEntry = z.infer<typeof entry>
export type NonogramPack = PackRevision<z.infer<typeof nonogramPacks.published>>

export interface NonogramLevel extends GameLevel {
  content: Puzzle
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
  return {
    game: nonogramsId, level: level.id, levelRevision: level.revision, ruleset: 1, format: 1,
    elapsedMs: 0, completed: false, packRevision: pack?.revision,
    board: Array(level.content.rows.length * level.content.columns.length).fill(0), undo: [],
    ...(playOptions ? { playOptions } : {}),
  }
}

export async function quickNonogram(descriptor: QuickDescriptor): Promise<NonogramLevel | undefined> {
  return descriptor.version === 1 ? legacyQuickNonogram(descriptor) : tierQuickNonogram(descriptor)
}

/** Frozen v1 generation: old seeds and saved attempts must keep their boards. */
async function legacyQuickNonogram(descriptor: LegacyQuickDescriptor): Promise<NonogramLevel | undefined> {
  const { seed, size, difficulty } = descriptor
  const key = JSON.stringify([1, seed, size, difficulty])
  const bytes = await sha256(new TextEncoder().encode(key))
  let state = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0)
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
  const content = randomPuzzle({ size, difficulty }, random)
  if (!content) return undefined
  return {
    game: nonogramsId, id: quickId(bytes), title: 'Random puzzle', ruleset: 1, revision: 1,
    source: 'Generated', seed, generatorVersion: 1, content, difficulty,
  }
}

/**
 * The tier generation path. The requested difficulty is a target: the
 * generator only returns a board whose measured difficulty equals it. The
 * board size is part of the difficulty profile, never a separate setting.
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
