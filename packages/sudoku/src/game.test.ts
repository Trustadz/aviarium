import assert from 'node:assert/strict'
import test from 'node:test'
import { validateGameRegistry } from '../../game-sdk/src/game.js'
import {
  hintCooldownForStage, hintCooldownMs, hintCooldownRemaining, hintCooldownRemainingWhilePaused,
  hintStageCooldownMs, pauseHintCooldown, resumeHintCooldown,
} from './contracts.js'
import { sudokuGame } from './game.js'
import { formatSeedCode, parseSeedCode } from './seed-code.js'
import { gradePuzzle } from './logic.js'
import { validate } from './solver.js'

const seed = 'b'.repeat(64)
const options = { difficulty: 'Medium' as const }

test('the Sudoku definition passes registry validation', () => {
  assert.doesNotThrow(() => validateGameRegistry([{ definition: sudokuGame }]))
  assert.equal(sudokuGame.id, 'sudoku')
  assert.equal(sudokuGame.meta.id, 'sudoku')
  assert.ok(sudokuGame.generation)
  assert.ok(sudokuGame.leaderboard)
  assert.ok(sudokuGame.challenge)
})

test('generation is deterministic and materializes the legacy Quick Play id', async () => {
  const generation = sudokuGame.generation!
  assert.ok(generation.materialize)
  const first = await generation.generate(seed, options)
  const second = await generation.generate(seed, options)
  assert.ok(first)
  assert.ok(second)
  assert.equal(first.grid, second.grid)
  assert.equal(first.difficulty, 'Medium')
  const level = await generation.materialize(seed, options, first)
  assert.equal(level.grid, first.grid)
  assert.equal(level.difficulty, 'Medium')
  assert.equal(level.source, 'Generated')
})

test('save creation and validation preserve the published level contract', async () => {
  const generation = sudokuGame.generation!
  assert.ok(generation.materialize)
  const content = await generation.generate(seed, options)
  assert.ok(content)
  const level = await generation.materialize(seed, options, content)
  const save = sudokuGame.play.save.create(level, { rules: sudokuGame.play.rules.defaults })
  assert.equal(save.level, level.id)
  assert.equal(save.levelRevision, level.revision)
  assert.equal(save.lives, undefined)
  const solution = validate(Array.from(level.grid, Number), 65_000)
  assert.equal(solution.kind, 'unique')
  save.board.entries = solution.solution
  save.completed = true
  save.elapsedMs = 1234
  assert.doesNotThrow(() => sudokuGame.play.save.validate(save, level, { rules: sudokuGame.play.rules.defaults }))
  const result = sudokuGame.leaderboard!.result(level, save, sudokuGame.play.rules.defaults)
  assert.equal(result.value, 1234)
  assert.equal(result.unit, 'ms')
  assert.match(result.puzzleContent, /\|1$/)
})

test('hints used is reported with the result but never changes the value', async () => {
  const generation = sudokuGame.generation!
  assert.ok(generation.materialize)
  const content = await generation.generate(seed, options)
  assert.ok(content)
  const level = await generation.materialize(seed, options, content)
  const save = sudokuGame.play.save.create(level, { rules: sudokuGame.play.rules.defaults })
  assert.equal(save.hintsUsed, 0)
  save.elapsedMs = 4321
  save.hintsUsed = 2
  save.aids = { hints: true, autoNotes: true, mistakes: false }
  const result = sudokuGame.leaderboard!.result(level, save, sudokuGame.play.rules.defaults)
  assert.equal(result.value, 4321)
  assert.deepEqual(result.aids, { hints: true, autoNotes: true, mistakes: false, hintsUsed: 2 })

  save.hintsUsed = undefined
  assert.deepEqual(sudokuGame.leaderboard!.result(level, save, sudokuGame.play.rules.defaults).aids, save.aids)
})

test('a used hint cools down before another hint is available', () => {
  assert.equal(hintCooldownMs, 10_000)
  assert.equal(hintCooldownRemaining({ hintCooldownUntil: 25_000 }, 20_000), 5_000)
  assert.equal(hintCooldownRemaining({ hintCooldownUntil: 20_000 }, 20_000), 0)
  assert.equal(hintCooldownRemaining({ hintCooldownUntil: 19_000 }, 20_000), 0)
  assert.equal(hintCooldownRemaining({}, 20_000), 0)
})

test('each hint stage can configure its own cooldown duration', () => {
  assert.deepEqual([...hintStageCooldownMs], [10_000, 10_000, 10_000])
  assert.deepEqual(([1, 2, 3] as const).map(stage => hintCooldownForStage(stage)), [10_000, 10_000, 10_000])
  assert.deepEqual(([1, 2, 3] as const).map(stage => hintCooldownForStage(stage, [4_000, 6_000, 8_000])),
    [4_000, 6_000, 8_000])
})

test('pack level and pack presentation facts describe difficulty and the Mini variation', async () => {
  const generation = sudokuGame.generation!
  const content = await generation.generate(seed, { difficulty: 'Medium' })
  assert.ok(content)
  const level = await generation.materialize!(seed, { difficulty: 'Medium' }, content)
  assert.equal(sudokuGame.presentation?.level?.(level), undefined)
  const packLevel = {
    id: 'pack:test:1', revision: 3, ruleset: 1, title: 'Test', source: 'Built-in' as const, difficulty: 'Hard',
    pack: { id: 'test', revision: 1, stop: 1 },
  }
  const levelFacts = sudokuGame.presentation?.level?.(packLevel as never)?.facts
  assert.deepEqual(levelFacts, [{ key: 'difficulty', value: 'Hard', format: 'text' }])
  const pack = { id: 'test', revision: 1, builtIn: true, data: { chapters: [
    { puzzles: [{ difficulty: 'Easy' }, { difficulty: 'Hard' }] },
  ] } } as never
  const packFacts = sudokuGame.presentation?.pack?.(pack)?.facts
  assert.deepEqual(packFacts, [{ key: 'difficulty', value: 'Easy-Hard', format: 'text' }])
  const miniGeneration = generation.options.schema.parse({ size: 6, difficulty: 'Easy' })
  const miniContent = await generation.generate(seed, miniGeneration)
  assert.ok(miniContent)
  assert.equal((await generation.materialize!(seed, miniGeneration, miniContent)).title, 'Mini Sudoku')
})

test('hint cooldowns pause and resume from the same remaining time', () => {
  const paused = pauseHintCooldown({ hintCooldownUntil: 12_000 }, 5_000)
  assert.equal(paused.hintCooldownPausedAt, 5_000)
  assert.equal(paused.hintCooldownUntil, 12_000)
  assert.equal(hintCooldownRemainingWhilePaused(paused, 30_000), 7_000)
  assert.equal(hintCooldownRemaining(paused, 30_000), 0)
  const resumed = resumeHintCooldown(paused, 30_000)
  assert.equal(resumed.hintCooldownUntil, 37_000)
  assert.equal(resumed.hintCooldownPausedAt, undefined)
  assert.equal(hintCooldownRemaining(resumed, 32_000), 5_000)
  assert.equal(pauseHintCooldown({ hintCooldownUntil: 4_000 }, 5_000).hintCooldownPausedAt, undefined)
  assert.doesNotThrow(() => sudokuGame.play.save.schema.parse({
    game: 'sudoku', level: 'quick-test', levelRevision: 1, ruleset: 1, format: 1,
    board: { entries: Array(81).fill(0), notes: Array(81).fill(0) }, undo: [], redo: [],
    elapsedMs: 0, completed: false,
  }))
})

test('a changed given is rejected with a typed rule error', async () => {
  const generation = sudokuGame.generation!
  assert.ok(generation.materialize)
  const content = await generation.generate(seed, options)
  assert.ok(content)
  const level = await generation.materialize(seed, options, content)
  const save = sudokuGame.play.save.create(level, { rules: sudokuGame.play.rules.defaults })
  const given = Array.from(level.grid, Number).findIndex(value => value !== 0)
  save.board.entries[given] = save.board.entries[given] === 1 ? 2 : 1
  assert.throws(() => sudokuGame.play.save.validate(save, level, { rules: sudokuGame.play.rules.defaults }),
    /fixed_digits_changed/)
})

test('built-in packs materialize and re-verify through the game contract', async () => {
  const builtIn = sudokuGame.packs!.builtIn[0]!
  const pack = { id: builtIn.id, revision: builtIn.revision, builtIn: true, data: builtIn.data }
  const levels = sudokuGame.packs!.materialize(pack)
  assert.equal(levels.length, builtIn.data.chapters.reduce((total, chapter) => total + chapter.puzzles.length, 0))
  const verified = await sudokuGame.packs!.verify(builtIn.data, [])
  assert.equal(verified.chapters.reduce((total, chapter) => total + chapter.puzzles.length, 0),
    builtIn.data.chapters.reduce((total, chapter) => total + chapter.puzzles.length, 0))
})

test('Mini Sudoku uses its own Quick Play identity, seed code, board, and saves', async () => {
  const generation = sudokuGame.generation!
  const mini = generation.options.schema.parse({ size: 6, difficulty: 'Medium' })
  const content = await generation.generate(seed, mini)
  assert.ok(content)
  const level = await generation.materialize!(seed, mini, content)
  const classic = await generation.generate(seed, options)
  assert.ok(classic)
  assert.notEqual(level.id, (await generation.materialize!(seed, options, classic)).id)
  assert.equal(level.ruleset, 3)
  const board = sudokuGame.leaderboard?.board
  assert.ok(board)
  assert.equal(board(level).key, 'quick:6:Medium')
  assert.deepEqual(parseSeedCode(formatSeedCode(seed, 'Medium', generation.version, 6)),
    { seed, difficulty: 'Medium', version: generation.version, size: 6 })

  const digits = Array.from(level.grid, Number)
  assert.equal(gradePuzzle(digits).difficulty, 'Medium')
  const solution = validate(digits)
  assert.equal(solution.kind, 'unique')
  const context = { rules: sudokuGame.play.rules.defaults }
  const save = sudokuGame.play.save.create(level, context)
  assert.equal(save.board.entries.length, 36)
  assert.equal(save.board.notes.length, 36)
  save.board.entries = solution.solution
  save.completed = true
  assert.doesNotThrow(() => sudokuGame.play.save.validate(save, level, context))
  assert.throws(() => sudokuGame.play.save.validate({ ...save, ruleset: 1 }, level, context))
})
