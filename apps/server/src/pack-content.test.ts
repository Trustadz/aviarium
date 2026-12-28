import assert from 'node:assert/strict'
import test from 'node:test'
import { z } from 'zod'
import type { GamePacks } from './game-runtime.js'
import { builtInPacks } from '../../../packages/sudoku/src/built-in-packs.js'
import { readPackDraft as readDraft } from './pack-content.js'
import { sudokuGame, verifySudokuPack as gradePack } from '../../../packages/sudoku/src/game.js'
import { serverGameFromDefinition } from './server-game-adapter.js'
import { definePackSchemas, packLevelFields, progressionRules, type PackDocument } from '../../../packages/game-sdk/src/packs.js'

const sudoku = serverGameFromDefinition(sudokuGame)
const readPackDraft = (data: unknown) => readDraft(sudoku.packs!, data)
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADElEQVR42mNg+M8AAAICAQB7CYGFJAAAAABJRU5ErkJggg=='
const base = builtInPacks[0].data

test('reads a chaptered pack with its artwork, ordered puzzles and challenge rules', () => {
  const data = readPackDraft({
    ...base,
    cover: png,
    chapters: [{ ...base.chapters[0], cover: png,
      rules: { hints: false, autoNotes: false, inOrder: true, lives: 3, timeTrial: true } }],
  })
  assert.deepEqual(gradePack(data).chapters[0].puzzles.map(puzzle => puzzle.difficulty), ['Easy', 'Medium', 'Hard'])
})

test('rejects invalid pack artwork', () => {
  assert.throws(() => readPackDraft({ ...base, cover: 'data:image/png;base64,AAAA' }), /Pack artwork/)
})

test('format 1 packs become one chapter without changing their level access', () => {
  const old = {
    format: 1, game: 'sudoku', title: 'Old pack', description: 'An older pack.', theme: 'meadow', cover: png,
    rules: { hints: true, autoNotes: true, inOrder: false, lives: null, timeTrial: false },
    puzzles: [{ ...base.chapters[0].puzzles[0], rules: { inOrder: false, hints: false, lives: null } }],
  }
  const upgraded = readPackDraft(old)
  assert.equal(upgraded.format, 2)
  assert.equal(upgraded.chapters.length, 1)
  assert.equal(upgraded.chapters[0].id, 'chapter-1')
  assert.equal(upgraded.chapters[0].title, 'Old pack')
  assert.equal(upgraded.chapters[0].cover, png)
  assert.deepEqual(upgraded.chapters[0].puzzles[0].rules, { hints: false, lives: null })
  assert.deepEqual(gradePack(old).chapters[0].puzzles[0].rules, { hints: false, lives: null })
  assert.equal(old.puzzles[0].rules.inOrder, false)
})

test('shared pack formats accept another game’s own content and rules', async () => {
  const puzzle = z.object({ ...packLevelFields, letters: z.array(z.string()), rules: z.object({ guesses: z.number() }).partial().optional() })
  const schemas = definePackSchemas('words-fixture', z.literal('default'), progressionRules.extend({ guesses: z.number() }),
    puzzle, puzzle)
  const adapter: GamePacks = {
    readDraft: input => schemas.draft.parse(input), readManifest: input => schemas.manifest.parse(input),
    verify: input => schemas.published.parse(input), levels: () => [], builtIn: [],
  }
  const draft = readDraft(adapter, { format: 2, game: 'words-fixture', title: 'Words', description: '',
    chapters: [{ id: 'chapter-1', title: 'First words', description: '', theme: 'default',
      rules: { inOrder: true, guesses: 6 }, puzzles: [
        { title: 'First word', ruleset: 1, letters: ['H', 'E', 'L', 'L', 'O'], rules: { guesses: 5 } },
      ] }] })
  assert.deepEqual((await adapter.verify(draft, [])).chapters[0].puzzles, draft.chapters[0].puzzles)
  assert.equal((draft as PackDocument).chapters[0].puzzles.length, 1)
})
