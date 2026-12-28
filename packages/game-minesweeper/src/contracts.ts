import { z } from 'zod'
import {
  attemptIdentity, attemptOutcome, attemptPlayOptions, packRevisionField, type PlayOptions,
} from '../../game-sdk/src/progress.js'
import { minesweeperGeneratorVersion, seedHash } from './random.js'
import {
  minesweeperSaveFormat, minesweeperRulesVersion, minesweeperPresets, presetFor,
} from './rules.js'
import { generateRatedContent, keyForContent } from './difficulty.js'
import {
  minesweeperDifficulties, type MinesweeperContent, type MinesweeperDifficulty,
  type MinesweeperLevel, type MinesweeperSave,
} from './types.js'

export const minesweeperId = 'minesweeper'
export const quickPlayVersion = minesweeperGeneratorVersion

export const seedSchema = z.string().trim().min(1).max(200).regex(/^[A-Za-z0-9._~-]+$/)
export const difficultySchema = z.enum(minesweeperDifficulties)

const seedTierPrefix: Record<MinesweeperDifficulty, string> = {
  easy: 'e', medium: 'm', hard: 'h', extreme: 'x', genius: 'g',
}
const prefixTier: Record<string, MinesweeperDifficulty> = Object.fromEntries(
  Object.entries(seedTierPrefix).map(([tier, prefix]) => [prefix, tier])) as Record<string, MinesweeperDifficulty>

/** Build a pool/local seed that carries its difficulty. The seed column is
 * otherwise one-dimensional, while a Minesweeper board also depends on the
 * selected board preset. */
export function seedForTier(tier: MinesweeperDifficulty, nonce: string): string {
  return seedTierPrefix[tier] + '.' + nonce
}

export function difficultyFromSeed(seed: string): MinesweeperDifficulty | undefined {
  const match = /^([emhxg])\.(.+)$/.exec(seed)
  return match ? prefixTier[match[1]!] : undefined
}

/** Keep an already-prefixed seed; otherwise add the selected tier. */
export function normalizeMinesweeperSeed(seed: string, difficulty: MinesweeperDifficulty):
  { seed: string; difficulty: MinesweeperDifficulty } {
  const embedded = difficultyFromSeed(seed)
  return embedded ? { seed, difficulty: embedded } : { seed: seedForTier(difficulty, seed), difficulty }
}

/** The human label for a stored lower-case or capitalized difficulty value. */
export function difficultyLabel(value: string | null | undefined): string {
  const key = value?.toLowerCase()
  return key && difficultySchema.safeParse(key).success ? presetFor(key as MinesweeperDifficulty).label : 'Easy'
}

const cellIndex = z.number().int().min(0).max(1_599)

export const contentSchema = z.object({
  width: z.number().int().min(5).max(30),
  height: z.number().int().min(5).max(24),
  mineCount: z.number().int().min(1).max(299),
  mines: z.array(cellIndex).max(299),
  difficultyScore: z.number().int().min(0).max(100).optional(),
  difficultyBand: difficultySchema.optional(),
  threeBv: z.number().int().min(0).optional(),
  openings: z.number().int().min(0).optional(),
  guesses: z.number().int().min(0).optional(),
  technique: z.enum(['single', 'subset', 'guess']).optional(),
}).superRefine((content, context) => {
  const area = content.width * content.height
  if (content.mineCount >= area) context.addIssue({ code: 'custom', message: 'Too many mines for the board.' })
  if (content.mines.length !== content.mineCount)
    context.addIssue({ code: 'custom', message: 'The mine count does not match the mine list.' })
  if (new Set(content.mines).size !== content.mines.length)
    context.addIssue({ code: 'custom', message: 'Mine cells must be unique.' })
  if (content.mines.some(cell => cell >= area))
    context.addIssue({ code: 'custom', message: 'A mine lies outside the board.' })
})
export type MinesweeperContentSchema = z.infer<typeof contentSchema>

export const quickDescriptor = z.object({
  seed: seedSchema,
  version: z.literal(quickPlayVersion),
  difficulty: difficultySchema,
})
export type QuickDescriptor = z.infer<typeof quickDescriptor>

export const minesweeperSaveSchema = z.object({
  ...attemptIdentity,
  ...attemptOutcome,
  ...attemptPlayOptions,
  packRevision: packRevisionField,
  game: z.literal(minesweeperId),
  ruleset: z.literal(minesweeperRulesVersion),
  format: z.literal(minesweeperSaveFormat),
  width: z.number().int().min(5).max(30),
  height: z.number().int().min(5).max(24),
  mineCount: z.number().int().min(1).max(299),
  difficulty: difficultySchema,
  moves: z.array(z.number().int().min(0).max(3 * 30 * 24 - 1)).max(3_000),
  firstClick: cellIndex.nullable(),
  mines: z.array(cellIndex).max(299),
  revealed: z.array(cellIndex).max(1_599),
  flags: z.array(cellIndex).max(1_599),
  exploded: cellIndex.nullable(),
  won: z.boolean(),
  /** Present only for a mine-hit loss: finished, non-resumable, unranked. */
  lives: z.literal(0).optional(),
}).superRefine((save, context) => {
  const area = save.width * save.height
  const inRange = (cells: readonly number[], label: string) => {
    if (cells.some(cell => cell >= area))
      context.addIssue({ code: 'custom', message: `A ${label} cell lies outside the board.` })
    if (new Set(cells).size !== cells.length)
      context.addIssue({ code: 'custom', message: `${label} cells must be unique.` })
  }
  inRange(save.mines, 'mine')
  inRange(save.revealed, 'revealed')
  inRange(save.flags, 'flag')
  if (save.firstClick !== null && save.firstClick >= area)
    context.addIssue({ code: 'custom', message: 'The opening cell lies outside the board.' })
  if (save.revealed.some(cell => save.flags.includes(cell)))
    context.addIssue({ code: 'custom', message: 'A cell cannot be both revealed and flagged.' })

  if (save.firstClick === null) {
    // Flags are notes and may be placed before the first reveal; mines and
    // revealed cells cannot exist until the opening chooses a layout.
    if (save.mines.length || save.revealed.length || save.exploded !== null || save.won)
      context.addIssue({ code: 'custom', message: 'A board without an opening cannot have revealed cells yet.' })
  } else if (save.mines.length !== save.mineCount) {
    context.addIssue({ code: 'custom', message: 'The mine count does not match the mine list.' })
  }

  if (save.exploded !== null) {
    if (!save.mines.includes(save.exploded) || !save.revealed.includes(save.exploded))
      context.addIssue({ code: 'custom', message: 'The exploded mine must be a revealed mine.' })
    if (save.won) context.addIssue({ code: 'custom', message: 'A lost board cannot also be won.' })
  }
  // Without a loss, every revealed cell must be safe.
  if (save.exploded === null && save.revealed.some(cell => save.mines.includes(cell)))
    context.addIssue({ code: 'custom', message: 'A mine was revealed without ending the run.' })
})
export type MinesweeperSaveSchema = z.infer<typeof minesweeperSaveSchema>

export function levelId(seed: string, difficulty: MinesweeperDifficulty, version = quickPlayVersion) {
  return 'minesweeper-quick-' + seedHash(seed, version, difficulty)
}

function levelFromContent(seed: string, difficulty: MinesweeperDifficulty, version: number,
  content: MinesweeperContent): MinesweeperLevel {
  const preset = presetFor(difficulty)
  return {
    game: minesweeperId,
    id: levelId(seed, difficulty, version),
    revision: 1,
    ruleset: minesweeperRulesVersion,
    title: preset.label,
    source: 'Generated',
    seed,
    generatorVersion: version,
    difficulty: preset.label,
    content,
  }
}

/** A generated level. Synchronous so the menu can preview and launch offline. */
export function quickMinesweeper(seed: string, difficulty: MinesweeperDifficulty = 'easy',
  version = quickPlayVersion): MinesweeperLevel {
  const normalized = normalizeMinesweeperSeed(seed, difficulty)
  return levelFromContent(normalized.seed, normalized.difficulty, version,
    generateRatedContent(normalized.seed, normalized.difficulty, version))
}

export function materializeMinesweeper(seed: string, difficulty: MinesweeperDifficulty, version: number,
  content: unknown): MinesweeperLevel {
  const parsed = contentSchema.parse(content)
  const normalized = normalizeMinesweeperSeed(seed, difficulty)
  const actual = keyForContent(parsed) ?? normalized.difficulty
  return levelFromContent(normalized.seed, actual, version, parsed)
}

export function createMinesweeperAttempt(level: MinesweeperLevel, playOptions?: PlayOptions): MinesweeperSave {
  const content = contentSchema.parse(level.content)
  const difficulty = (level.difficulty?.toLowerCase() as MinesweeperDifficulty | undefined)
  const key = difficulty && difficultySchema.safeParse(difficulty).success ? difficulty
    : Object.values(minesweeperPresets).find(preset => preset.width === content.width &&
      preset.height === content.height && preset.mineCount === content.mineCount)?.key ?? 'easy'
  return {
    game: minesweeperId,
    level: level.id,
    levelRevision: level.revision,
    ruleset: minesweeperRulesVersion,
    format: minesweeperSaveFormat,
    elapsedMs: 0,
    completed: false,
    ended: false,
    resumable: true,
    width: content.width,
    height: content.height,
    mineCount: content.mineCount,
    difficulty: key,
    moves: [],
    firstClick: null,
    mines: [],
    revealed: [],
    flags: [],
    exploded: null,
    won: false,
    ...(playOptions ? { playOptions } : {}),
  }
}

export function formatMinesweeperSeedCode(seed: string, difficulty: MinesweeperDifficulty,
  version = quickPlayVersion) {
  return 'MSW' + version + '-' + difficulty + '-' + seed
}

/** Accept either a bare seed (defaulting to Easy) or a copyable seed code. */
export function parseMinesweeperSeedCode(input: string):
  { seed: string; difficulty: MinesweeperDifficulty; version: number } | undefined {
  const value = input.trim()
  const prefixed = /^MSW(\d+)-(easy|medium|hard|extreme|genius)-(.+)$/.exec(value)
  if (prefixed) {
    const version = Number(prefixed[1])
    const difficulty = prefixed[2] as MinesweeperDifficulty
    const seed = prefixed[3] ?? ''
    return version === quickPlayVersion && seedSchema.safeParse(seed).success
      ? { seed, difficulty, version } : undefined
  }
  return seedSchema.safeParse(value).success
    ? { seed: value, difficulty: 'easy', version: quickPlayVersion } : undefined
}

export function levelDifficulty(level: { difficulty?: string | null; content?: unknown }): MinesweeperDifficulty {
  const direct = level.difficulty?.toLowerCase()
  if (direct && difficultySchema.safeParse(direct).success) return direct as MinesweeperDifficulty
  const content = level.content as MinesweeperContent | undefined
  return (content && Object.values(minesweeperPresets).find(preset =>
    preset.width === content.width && preset.height === content.height &&
    preset.mineCount === content.mineCount)?.key) ?? 'easy'
}
