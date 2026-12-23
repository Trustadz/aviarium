import { z } from 'zod'
import { TACTIC_ID, type TacticId } from 'sudoku-core'
import { difficulties, type Difficulty, type GameLevel } from '../../game-sdk/src/index.js'
import { attemptIdentity, attemptOutcome, attemptPlayOptions, challengeMutationField, mutationIdentity, mutationStatus, packRevisionField, type SavedAttempt } from '../../game-sdk/src/progress.js'
import { rulesFor, sudokuSize } from './rules.js'

export interface PublishedLevel extends GameLevel {
  grid: string
  difficulty: Difficulty
}

export const gridSchema = z.string().regex(/^[0-9]{81}$/)
export const packGridSchema = z.string().regex(/^(?:[0-9]{81}|[0-6]{36})$/)
export const sudokuRulesetSchema = z.literal([1, 2, 3])
export const miniDifficulties = ['Easy', 'Medium'] as const
export const difficultySchema = z.enum(difficulties)
export const quickPlayVersion = 2
/** A new hint can be requested again after this many milliseconds. */
export const hintCooldownMs = 10_000
/**
 * Per-stage hint cooldowns. Each newly revealed stage starts the cooldown for
 * the next stage; stage three starts the cooldown for a new hint. Games may
 * change these values without changing the shared presentation component.
 */
export const hintStageCooldownMs = [10_000, 10_000, 10_000] as const
/** Resolve the configured cooldown for a stage (1-3). */
export function hintCooldownForStage(stage: 1 | 2 | 3, durations: readonly number[] = hintStageCooldownMs) {
  return durations[stage - 1] ?? hintCooldownMs
}
export const quickPlayOptionsSchema = z.union([
  z.object({ difficulty: difficultySchema, size: z.literal(9).optional() }),
  z.object({ difficulty: z.enum(miniDifficulties), size: z.literal(6) }),
])
export const quickPlayDescriptorSchema = quickPlayOptionsSchema.and(z.object({
  seed: z.string().trim().min(1).max(100), version: z.literal(quickPlayVersion),
}))
export type QuickPlayDescriptor = z.infer<typeof quickPlayDescriptorSchema>
const classicBoard = z.object({
  entries: z.array(z.number().int().min(0).max(9)).length(81),
  notes: z.array(z.number().int().min(0).max(511)).length(81),
})
const miniBoard = z.object({
  entries: z.array(z.number().int().min(0).max(6)).length(36),
  notes: z.array(z.number().int().min(0).max(63)).length(36),
})
const board = z.union([classicBoard, miniBoard])
const hintUpdateSchema = z.object({
  index: z.number().int().min(0).max(80),
  filledValue: z.number().int().min(1).max(9).optional(),
  eliminatedCandidate: z.number().int().min(1).max(9).optional(),
  addedCandidate: z.number().int().min(1).max(9).optional(),
})
const tacticIds = Object.values(TACTIC_ID) as [TacticId, ...TacticId[]]
const hintStepSchema = z.object({
  id: z.enum(tacticIds),
  label: z.string().min(1),
  strategy: z.string().min(1),
  type: z.enum(['value', 'elimination', 'add']),
  updates: z.array(hintUpdateSchema).min(1).max(81),
  patternCells: z.array(z.number().int().min(0).max(80)).optional(),
  patternDigits: z.array(z.number().int().min(1).max(9)).optional(),
  regionCells: z.array(z.number().int().min(0).max(80)).optional(),
  diagonal: z.boolean().optional(),
})
/**
 * The game-owned hint state carried in the attempt save. Only a strategic,
 * unresolved hint is stored; ephemeral conflict/no-hint messages are not.
 * Older saves omit it. The game validates the persisted step against the
 * restored board before offering it again.
 */
export const hintStateSchema = z.object({
  step: hintStepSchema,
  stage: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  revealed: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  open: z.boolean(),
  originEntries: z.array(z.number().int().min(0).max(9)).max(81),
  originExcluded: z.array(z.number().int().min(0).max(511)).max(81),
}).refine(state => state.stage <= state.revealed, { message: 'hint stage is beyond revealed stage' })
export type HintState = z.infer<typeof hintStateSchema>
export const saveSchema = z.object({
  game: z.literal('sudoku'), ...attemptIdentity,
  ruleset: sudokuRulesetSchema,
  format: z.literal(1),
  board,
  undo: z.array(board).max(40),
  redo: z.array(board).max(40),
  ...attemptOutcome, ...attemptPlayOptions,
  lives: z.number().int().min(0).max(9).optional(),
  aids: z.object({ hints: z.boolean(), autoNotes: z.boolean(), mistakes: z.boolean() }).optional(),
  /**
   * How many distinct hints this attempt has requested. The counter is
   * informational only: it is reported to the leaderboard but never changes
   * rank. Older saves and clients omit it, so it stays optional.
   */
  hintsUsed: z.number().int().min(0).max(100_000).optional(),
  /** Wall-clock time when the next new hint becomes available. */
  hintCooldownUntil: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  /**
   * Wall-clock time at which a paused game froze its hint cooldown. Paused
   * time never consumes the cooldown; older saves omit it.
   */
  hintCooldownPausedAt: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  /** Optional game-owned unresolved strategic hint state. Older saves omit it. */
  hintState: hintStateSchema.optional(),
  packRevision: packRevisionField,
}).refine(save => [save.board, ...save.undo, ...save.redo].every(board =>
  board.entries.length === (save.ruleset === 3 ? 36 : 81)))
  .refine(save => {
    const hint = save.hintState
    if (!hint) return true
    const size = save.board.entries.length
    const indices = [...(hint.step.patternCells ?? []), ...(hint.step.regionCells ?? [])]
    return hint.originEntries.length === size &&
      (hint.originExcluded.length === 0 || hint.originExcluded.length === size) &&
      hint.step.updates.every(update => update.index < size) && indices.every(index => index < size)
  }, { message: 'hint state indices do not match the board', path: ['hintState'] })
export type SudokuSave = z.infer<typeof saveSchema>

/** Remaining cooldown before another new hint can be requested. */
export function hintCooldownRemaining(save: Pick<SudokuSave, 'hintCooldownUntil'>, now = Date.now()) {
  return Math.max(0, (save.hintCooldownUntil ?? 0) - now)
}

/** Freeze any running hint cooldown while the platform owns the paused state. */
export function pauseHintCooldown<T extends Pick<SudokuSave, 'hintCooldownUntil'>>(
  save: T & { hintCooldownPausedAt?: number }, now = Date.now(),
): T & { hintCooldownPausedAt?: number } {
  if (save.hintCooldownPausedAt !== undefined) return save
  const remaining = hintCooldownRemaining(save, now)
  if (remaining <= 0) return save
  return { ...save, hintCooldownUntil: now + remaining, hintCooldownPausedAt: now }
}

/** The frozen remaining cooldown while paused; normal time otherwise. */
export function hintCooldownRemainingWhilePaused(
  save: Pick<SudokuSave, 'hintCooldownUntil' | 'hintCooldownPausedAt'>, now = Date.now(),
) {
  if (save.hintCooldownPausedAt === undefined) return hintCooldownRemaining(save, now)
  return Math.max(0, (save.hintCooldownUntil ?? 0) - save.hintCooldownPausedAt)
}

/** Resume a frozen cooldown from the same remaining time, not from wall time. */
export function resumeHintCooldown<T extends Pick<SudokuSave, 'hintCooldownUntil'>>(
  save: T & { hintCooldownPausedAt?: number }, now = Date.now(),
): T & { hintCooldownPausedAt?: number } {
  if (save.hintCooldownPausedAt === undefined) return save
  const remaining = Math.max(0, (save.hintCooldownUntil ?? 0) - save.hintCooldownPausedAt)
  return { ...save, hintCooldownUntil: remaining > 0 ? now + remaining : undefined, hintCooldownPausedAt: undefined }
}

/**
 * Clear the player's board input while keeping the attempt intact: the givens
 * return, notes and undo/redo history clear, and every outcome/identity field
 * (elapsed time, lives, aids, completion, revisions, pack) is preserved. A
 * finished run (solved or out of lives) is already not resettable.
 */
export function resetSudokuInput(save: SudokuSave, givens: readonly number[]): SudokuSave {
  if (save.completed || save.lives === 0) return save
  return { ...save, board: rulesFor(save.ruleset === 2, sudokuSize(givens.length)).create(givens), undo: [], redo: [] }
}

export const preferenceSchema = z.object({
  favorite: z.boolean(), mistakes: z.boolean(), timer: z.boolean(), hints: z.boolean(),
  autoNotes: z.boolean(), autoNoteDeletion: z.boolean(),
})
export type Preferences = z.infer<typeof preferenceSchema>
export const defaults: Preferences = {
  favorite: false, mistakes: true, timer: true, hints: true, autoNotes: true, autoNoteDeletion: true,
}

export const mutationSchema = z.object({
  ...mutationIdentity, data: saveSchema, ...mutationStatus, ...challengeMutationField,
  quickPlay: quickPlayDescriptorSchema.optional(),
})
export type Mutation = z.infer<typeof mutationSchema>
export type StoredSession = SavedAttempt<SudokuSave>
export const generationSchema = z.object({ seed: z.string().trim().min(1).max(100), difficulty: difficultySchema, unique: z.boolean() })
