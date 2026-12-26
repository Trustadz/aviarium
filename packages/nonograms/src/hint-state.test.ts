import assert from 'node:assert/strict'
import test from 'node:test'
import {
  hintCooldownForStage, hintCooldownMs, hintCooldownRemaining, hintCooldownRemainingWhilePaused,
  hintStageCooldownMs, nonogramSaveSchema, pauseHintCooldown, resumeHintCooldown,
  type HintState, type NonogramSave,
} from './contracts.js'
import { hintProgress, hintStateFrom, hintStillApplies, restoreHint, type StoredHint } from './hint-state.js'
import { findHint, fromColorPicture, type Cell, type HintDeduction, type PuzzleContent } from './puzzles.js'

type MonoNonogramSave = Extract<NonogramSave, { format: 1 }>
type ColorNonogramSave = Extract<NonogramSave, { format: 2 }>

const monoPuzzle: PuzzleContent = {
  rows: Array.from({ length: 10 }, () => [7]),
  columns: Array.from({ length: 10 }, () => [7]),
}
const monoBoard: Cell[] = Array<Cell>(100).fill(0)
const colorPuzzle = fromColorPicture(['bbbbb', '.....', '.....', '.....', '.....'], ['blue'])
const colorBoard = Array<number>(25).fill(0)

function deduction(puzzle: PuzzleContent, board: readonly number[]): HintDeduction {
  const result = findHint(puzzle, board)
  assert.equal(result.kind, 'deduction')
  if (result.kind !== 'deduction') throw new Error('expected a deduction')
  return result.deduction
}

const monoHint = deduction(monoPuzzle, monoBoard)
const colorHint = deduction(colorPuzzle, colorBoard)

function storedHint(deduction: HintDeduction, overrides: Partial<StoredHint> = {}): StoredHint {
  return {
    deduction: {
      orientation: deduction.orientation, line: deduction.line, indexes: [...deduction.indexes],
      technique: deduction.technique, width: deduction.width,
      forced: deduction.forced.map(cell => ({ ...cell })),
      ...(deduction.colors ? { colors: [...deduction.colors] } : {}),
    },
    stage: 1, revealed: 2, ...overrides,
  }
}

function monoSave(overrides: Partial<MonoNonogramSave> = {}): MonoNonogramSave {
  return {
    game: 'nonograms', level: 'hint-mono', levelRevision: 1, ruleset: 1, format: 1,
    elapsedMs: 4_321, completed: false, board: [...monoBoard], undo: [], ...overrides,
  }
}

function colorSave(overrides: Partial<ColorNonogramSave> = {}): ColorNonogramSave {
  return {
    game: 'nonograms', level: 'hint-color', levelRevision: 1, ruleset: 1, format: 2,
    elapsedMs: 4_321, completed: false, board: [...colorBoard], undo: [], ...overrides,
  }
}

function marked<T extends number>(board: readonly T[], index: number, value: number): T[] {
  const next = [...board]
  next[index] = value as T
  return next
}

test('an unresolved hint state round-trips through the existing attempt save', () => {
  const hint = storedHint(monoHint)
  const save = monoSave({ hintsUsed: 2, hintCooldownUntil: 50_000, hintState: hintStateFrom(hint, true) })
  const parsed = nonogramSaveSchema.parse(save)
  assert.deepEqual(parsed.hintState, hintStateFrom(hint, true)! satisfies HintState)
  assert.equal(parsed.hintsUsed, 2)
  assert.deepEqual(restoreHint(monoPuzzle, parsed), { hint, open: true })
  assert.equal(hintStillApplies(monoPuzzle, parsed.board, monoHint), true)
  // New saves carry the optional save fields; historical saves omit them.
  assert.equal(parsed.hintCooldownPausedAt, undefined)
})

test('hint state remembers a dismissed panel and an earlier viewed stage', () => {
  const hint = storedHint(monoHint, { stage: 2, revealed: 3 })
  const parsed = nonogramSaveSchema.parse(monoSave({ hintState: hintStateFrom(hint, false) }))
  assert.deepEqual(restoreHint(monoPuzzle, parsed), { hint, open: false })
})

test('historical saves without hint state remain valid and restore no invented hint', () => {
  const historicalMono = {
    game: 'nonograms', level: 'hint-mono', levelRevision: 1, ruleset: 1, format: 1,
    elapsedMs: 43_210, completed: false, board: [...monoBoard], undo: [], packRevision: 2,
    hintsUsed: 2, hintCooldownUntil: 50_000,
  }
  const parsedMono = nonogramSaveSchema.parse(historicalMono)
  assert.equal(parsedMono.hintState, undefined)
  assert.equal(parsedMono.hintCooldownPausedAt, undefined)
  assert.equal(parsedMono.hintsUsed, 2)
  assert.deepEqual(restoreHint(monoPuzzle, parsedMono), { open: false })

  const historicalColor = {
    game: 'nonograms', level: 'hint-color', levelRevision: 1, ruleset: 1, format: 2,
    elapsedMs: 1_000, completed: false, board: [...colorBoard], undo: [],
  }
  const parsedColor = nonogramSaveSchema.parse(historicalColor)
  assert.equal(parsedColor.hintState, undefined)
  assert.deepEqual(restoreHint(colorPuzzle, parsedColor), { open: false })

  // The original pre-hint-state save keeps its accounting and board.
  const prepared = monoSave({ hintsUsed: 2, hintCooldownUntil: 50_000 })
  assert.equal(nonogramSaveSchema.parse(prepared).hintsUsed, 2)
})

test('applying forced cells keeps the hint pending or resolved, while wrong marks invalidate it', () => {
  assert.ok(monoHint.forced.length > 1, 'the fixture hint forces multiple cells')
  const forced = monoHint.forced[0]
  const wrongValue = forced.value === 1 ? 2 : 1

  // Partial application: the remaining forced cells are still forced, so the
  // hint stays pending and a dismissed hint can be restored with its progress.
  const partial = marked(monoBoard, forced.index, forced.value)
  assert.equal(hintProgress(monoPuzzle, partial, monoHint), 'pending')
  assert.equal(hintStillApplies(monoPuzzle, partial, monoHint), true)
  const pendingSave = nonogramSaveSchema.parse(
    monoSave({ board: partial, hintState: hintStateFrom(storedHint(monoHint), false) }))
  assert.deepEqual(restoreHint(monoPuzzle, pendingSave), { hint: storedHint(monoHint), open: false })

  // Complete application: resolved. The original hint is still restored both
  // open and dismissed; evaluation at the next Hint press decides whether to
  // reopen it or request a new hint.
  const resolvedBoard = [...monoBoard]
  for (const cell of monoHint.forced) resolvedBoard[cell.index] = cell.value as Cell
  assert.equal(hintProgress(monoPuzzle, resolvedBoard, monoHint), 'resolved')
  assert.equal(hintStillApplies(monoPuzzle, resolvedBoard, monoHint), false)
  const openResolved = nonogramSaveSchema.parse(
    monoSave({ board: resolvedBoard, hintState: hintStateFrom(storedHint(monoHint), true) }))
  assert.deepEqual(restoreHint(monoPuzzle, openResolved), { hint: storedHint(monoHint), open: true })
  const dismissedResolved = nonogramSaveSchema.parse(
    monoSave({ board: resolvedBoard, hintState: hintStateFrom(storedHint(monoHint), false) }))
  assert.deepEqual(restoreHint(monoPuzzle, dismissedResolved), { hint: storedHint(monoHint), open: false })

  // Wrong value or an unrelated change makes the deduction obsolete for the
  // next evaluation, but the stored original is preserved for display/reopen
  // until that evaluation happens.
  for (const [label, board] of [
    ['forced cell marked with the wrong value', marked(monoBoard, forced.index, wrongValue)],
    ['a mark changes the line technique and forced cells', marked(monoBoard, 0, 1)],
  ] as const) {
    assert.equal(hintProgress(monoPuzzle, board, monoHint), 'invalid', label)
    for (const open of [true, false]) {
      const save = nonogramSaveSchema.parse(
        monoSave({ board, hintState: hintStateFrom(storedHint(monoHint), open) }))
      assert.deepEqual(restoreHint(monoPuzzle, save), { hint: storedHint(monoHint), open }, label)
    }
  }
})

test('a mark that leaves the hinted line unchanged keeps the hint alive', () => {
  // A move on another line does not change the row 0 deduction.
  const unrelated = marked(monoBoard, 60, 1)
  assert.equal(hintStillApplies(monoPuzzle, unrelated, monoHint), true)
  const hint = storedHint(monoHint, { stage: 1, revealed: 3 })
  const save = monoSave({ board: unrelated, hintState: hintStateFrom(hint, false) })
  assert.deepEqual(restoreHint(monoPuzzle, nonogramSaveSchema.parse(save)), { hint, open: false })
})

test('a color hint validates its palette and forced color marks', () => {
  const hint = storedHint(colorHint)
  const parsed = nonogramSaveSchema.parse(colorSave({ hintState: hintStateFrom(hint, true) }))
  assert.deepEqual(parsed.hintState?.deduction.colors, ['blue'])
  assert.deepEqual(restoreHint(colorPuzzle, parsed), { hint, open: true })

  const forced = colorHint.forced[0]
  assert.ok(forced.value >= 2, 'the fixture forces a colored square')
  const wrongMark = marked(colorBoard, forced.index, 1)
  const resolvedBoard = [...colorBoard]
  for (const cell of colorHint.forced) resolvedBoard[cell.index] = cell.value
  assert.equal(hintProgress(colorPuzzle, resolvedBoard, colorHint), 'resolved')
  assert.equal(hintProgress(colorPuzzle, wrongMark, colorHint), 'invalid')
  // Board relevance is evaluated at the next request, so both a wrongly marked
  // and a resolved original restore with the saved open state.
  for (const board of [wrongMark, resolvedBoard]) {
    assert.deepEqual(restoreHint(colorPuzzle, colorSave({ board, hintState: hintStateFrom(hint, true) })),
      { hint, open: true })
    assert.deepEqual(restoreHint(colorPuzzle, colorSave({ board, hintState: hintStateFrom(hint, false) })),
      { hint, open: false })
  }
  // A single correctly applied forced square can be pending or resolved;
  // either way the original hint restores with its saved open state.
  const sameMark = marked(colorBoard, forced.index, forced.value)
  const sameProgress = hintProgress(colorPuzzle, sameMark, colorHint)
  assert.ok(sameProgress === 'pending' || sameProgress === 'resolved')
  assert.deepEqual(restoreHint(colorPuzzle, colorSave({ board: sameMark, hintState: hintStateFrom(hint, true) })),
    { hint, open: true })
  assert.deepEqual(restoreHint(colorPuzzle, colorSave({ board: sameMark, hintState: hintStateFrom(hint, false) })),
    { hint, open: false })

  // A blank mark outside the hinted row leaves the row 0 deduction unchanged.
  const unrelated = marked(colorBoard, 24, 1)
  assert.equal(hintStillApplies(colorPuzzle, unrelated, colorHint), true)
  assert.deepEqual(restoreHint(colorPuzzle, colorSave({ board: unrelated, hintState: hintStateFrom(hint, false) })),
    { hint, open: false })

  // A stored palette that no longer matches the puzzle invalidates the hint.
  const otherPalette: HintDeduction = { ...colorHint, colors: ['orange'] as const }
  assert.equal(hintStillApplies(colorPuzzle, colorBoard, otherPalette), false)
  assert.deepEqual(restoreHint(colorPuzzle, colorSave({ hintState: hintStateFrom({ ...hint, deduction: otherPalette }, true) })),
    { open: false })
  const noPalette = { ...colorHint, colors: undefined }
  assert.equal(hintStillApplies(colorPuzzle, colorBoard, noPalette), false)
})

test('hint state is not restored when its geometry, stage or run state is incompatible', () => {
  const hint = storedHint(monoHint)
  const save = monoSave({ hintState: hintStateFrom(hint, true) })
  const parsed = nonogramSaveSchema.parse(save)

  assert.deepEqual(restoreHint(monoPuzzle, { ...parsed, completed: true }), { open: false })
  assert.deepEqual(restoreHint(monoPuzzle, { ...parsed, board: monoBoard.slice(0, 25) }), { open: false })
  assert.deepEqual(restoreHint(monoPuzzle, monoSave({ hintState: hintStateFrom({ ...hint, deduction: { ...monoHint, width: 5 } }, true) })),
    { open: false })
  assert.deepEqual(restoreHint(monoPuzzle, monoSave({ hintState: hintStateFrom({ ...hint, deduction: { ...monoHint, line: 99 } }, true) })),
    { open: false })
  assert.deepEqual(restoreHint(monoPuzzle, monoSave({ hintState: hintStateFrom({ ...hint, deduction: { ...monoHint, forced: [{ index: 99, value: 1 }] } }, true) })),
    { open: false })
  // A mono hint must not restore from a format 2 save or vice versa.
  const wrongFormat = { ...save, format: 2, board: [...save.board] } as unknown as NonogramSave
  assert.deepEqual(restoreHint(monoPuzzle, wrongFormat), { open: false })
  const colorWrongFormat = { ...colorSave({ hintState: hintStateFrom(storedHint(colorHint), true) }), format: 1 } as unknown as NonogramSave
  assert.deepEqual(restoreHint(colorPuzzle, colorWrongFormat), { open: false })

  // Schema rejects an impossible revealed/stage ordering before restore.
  assert.equal(nonogramSaveSchema.safeParse({
    ...save, hintState: { ...save.hintState!, stage: 3, revealed: 2 },
  }).success, false)
  // A directly constructed malformed state restores no hint.
  const malformed = { ...save, hintState: { ...save.hintState!, deduction: { ...save.hintState!.deduction, forced: [] } } }
  assert.deepEqual(restoreHint(monoPuzzle, malformed), { open: false })
})

test('hint state conversion clones its data and ignores an absent hint', () => {
  assert.equal(hintStateFrom(undefined, true), undefined)
  const hint = storedHint(colorHint)
  const state = hintStateFrom(hint, true)
  assert.ok(state)
  assert.notEqual(state.deduction.indexes, hint.deduction.indexes)
  assert.notEqual(state.deduction.forced, hint.deduction.forced)
  assert.notEqual(state.deduction.forced[0], hint.deduction.forced[0])
  assert.notEqual(state.deduction.colors, hint.deduction.colors)
  hint.deduction.forced[0].value = 1
  ;(hint.deduction.indexes as number[])[0] = 99
  assert.equal(state.deduction.forced[0].value, colorHint.forced[0].value)
  assert.equal(state.deduction.indexes[0], colorHint.indexes[0])
})

test('each hint stage has its own eight-second cooldown', () => {
  assert.equal(hintCooldownMs, 8_000)
  assert.deepEqual([...hintStageCooldownMs], [8_000, 8_000, 8_000])
  assert.equal(hintCooldownForStage(1), 8_000)
  assert.equal(hintCooldownForStage(2), 8_000)
  assert.equal(hintCooldownForStage(3), 8_000)
  assert.deepEqual(Array.from({ length: 3 }, (_, index) => hintCooldownForStage((index + 1) as 1 | 2 | 3)),
    [8_000, 8_000, 8_000])
  assert.equal(hintCooldownForStage(2, [1_000, 2_000, 3_000]), 2_000)
  assert.equal(hintCooldownForStage(3, []), hintCooldownMs)
})

test('pausing freezes the hint cooldown and resuming continues the remaining time', () => {
  const running = monoSave({ hintCooldownUntil: 10_000 })
  assert.equal(hintCooldownRemaining(running, 2_000), 8_000)
  const paused = pauseHintCooldown(running, 2_000)
  assert.equal(paused.hintCooldownPausedAt, 2_000)
  assert.equal(paused.hintCooldownUntil, 10_000)
  // Wall time passing while paused does not consume the cooldown.
  assert.equal(hintCooldownRemainingWhilePaused(paused, 50_000), 8_000)
  assert.equal(hintCooldownRemaining(paused, 50_000), 0)
  assert.equal(pauseHintCooldown(paused, 5_000), paused)
  const resumed = resumeHintCooldown(paused, 100_000)
  assert.equal(resumed.hintCooldownPausedAt, undefined)
  assert.equal(resumed.hintCooldownUntil, 108_000)
  assert.equal(hintCooldownRemaining(resumed, 100_000), 8_000)
  // An inconsistent save whose frozen deadline is already behind its pause
  // time resumes with no deadline.
  const elapsed = resumeHintCooldown(monoSave({ hintCooldownUntil: 2_000, hintCooldownPausedAt: 5_000 }), 8_000)
  assert.equal(elapsed.hintCooldownPausedAt, undefined)
  assert.equal(elapsed.hintCooldownUntil, undefined)
  // Nothing to pause or resume is a no-op.
  assert.equal(pauseHintCooldown(monoSave(), 2_000).hintCooldownPausedAt, undefined)
  assert.equal(resumeHintCooldown(monoSave({ hintCooldownUntil: 20_000 }), 2_000).hintCooldownUntil, 20_000)
})
