import assert from 'node:assert/strict'
import test from 'node:test'
import { z } from 'zod'
import { GameRuleError, gameContractVersion, type GameDefinition } from '../../../packages/game-sdk/src/game.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { PackDocument } from '../../../packages/game-sdk/src/packs.js'
import { sudokuGame } from '../../../packages/sudoku/src/game.js'
import { nonogramsGame } from '../../../packages/nonograms/src/game.js'
import { twenty48Game } from '../../../packages/game-2048/src/game.js'
import { createGameRegistry } from './game-registry.js'
import { createServerGames } from './games.js'
import { serverGameFromDefinition } from './server-game-adapter.js'
import { challengeGameFromDefinition } from './challenges/definition.js'

const packSchema = z.object({
  format: z.literal(1), game: z.literal('fixture'), title: z.string(), description: z.string(),
  theme: z.string(), rules: z.object({ inOrder: z.boolean() }),
  puzzles: z.array(z.object({ title: z.string(), ruleset: z.number() })),
})
const saveSchema = z.object({
  game: z.literal('fixture'), level: z.string(), levelRevision: z.number(), ruleset: z.number(),
  format: z.number(), elapsedMs: z.number(), completed: z.boolean(),
})
type FixtureSave = z.infer<typeof saveSchema>

const fixture: GameDefinition<GameLevel, FixtureSave, Record<string, never>, { difficulty: string }> = {
  contractVersion: gameContractVersion,
  id: 'fixture',
  meta: {
    id: 'fixture', title: 'Fixture', description: 'A test-only game.',
    eReader: false, input: ['keyboard'],
  },
  scoring: { label: 'Time', format: 'time', lowerIsBetter: true },
  play: {
    save: {
      schema: saveSchema,
      create: level => ({ game: 'fixture', level: level.id, levelRevision: level.revision, ruleset: 1,
        format: 1, elapsedMs: 0, completed: false }),
      validate: save => { if (!save.completed) throw new GameRuleError('fixture_incomplete') },
    },
    rules: { schema: z.object({}), defaults: {} },
  },
  generation: {
    version: 1,
    options: { schema: z.object({ difficulty: z.string() }), defaults: { difficulty: 'normal' },
      fields: [{ key: 'difficulty', label: 'Difficulty', choices: [{ value: 'normal', label: 'Normal' }] }] },
    generate: async (_seed, options) => ({ ruleset: 1, title: 'Fixture', difficulty: options.difficulty,
      content: { answer: 1 }, rules: {}, generatorVersion: 1 }),
    materialize: (seed, _options, _content) => ({
      id: 'fixture-' + seed, revision: 1, ruleset: 1, title: 'Fixture', source: 'Generated',
    }),
  },
  packs: {
    schemas: {
      manifest: packSchema as unknown as z.ZodType<PackDocument>,
      draft: packSchema as unknown as z.ZodType<PackDocument>,
      published: packSchema as unknown as z.ZodType<PackDocument>,
    },
    builtIn: [],
    verify: async pack => pack,
    materialize: () => [],
  },
  leaderboard: {
    result: (level, save) => ({ value: save.elapsedMs, unit: 'ms', lowerIsBetter: true, rulesVersion: 1,
      puzzleContent: level.id }),
  },
}

test('a new game is added through one definition and becomes discoverable', () => {
  const registry = createGameRegistry([sudokuGame, nonogramsGame, fixture])
  assert.deepEqual(registry.all().map(game => game.definition.id), ['sudoku', 'nonograms', 'fixture'])
  assert.equal(registry.get('fixture')?.definition.meta.title, 'Fixture')
  assert.deepEqual(registry.challengeCapable().map(game => game.definition.id), ['sudoku', 'nonograms', 'fixture'])
})

test('an empty game registry is valid and has no server games or challenges', () => {
  const registry = createGameRegistry([])
  assert.deepEqual(registry.all(), [])
  assert.deepEqual(registry.challengeCapable(), [])
  assert.deepEqual([...createServerGames(registry).keys()], [])
})

test('removing one game definition leaves the other games registered', () => {
  const registry = createGameRegistry([sudokuGame])
  assert.ok(registry.get('sudoku'))
  assert.equal(registry.get('nonograms'), undefined)
  assert.deepEqual(registry.all().map(game => game.definition.id), ['sudoku'])
  assert.deepEqual([...createServerGames(registry).keys()], ['sudoku'])
})

test('registry validation rejects duplicate ids and malformed definitions', () => {
  assert.throws(() => createGameRegistry([sudokuGame, sudokuGame]), /duplicate game id/)
  assert.throws(() => createGameRegistry([{ ...fixture, contractVersion: 99 } as unknown as typeof fixture]),
    /unsupported contract version/)
  assert.throws(() => createGameRegistry([{ ...fixture, scoring: undefined } as unknown as typeof fixture]),
    /no primary scoring model/)
})

test('built-in pack level ids are globally unique across games', () => {
  const owners = new Map<string, string>()
  for (const game of createServerGames().values()) {
    for (const pack of game.packs?.builtIn ?? []) {
      for (const level of game.packs?.levels({ ...pack, builtIn: true }) ?? []) {
        const owner = owners.get(level.id)
        if (owner !== undefined && owner !== game.id)
          assert.fail(level.id + ' is built by both ' + owner + ' and ' + game.id)
        owners.set(level.id, game.id)
      }
    }
  }
  assert.ok(owners.size > 0)
})

test('the server adapter preserves the leaderboard cooldown default and opt-out', () => {
  assert.equal(serverGameFromDefinition(fixture).leaderboards?.cooldown, true)
  assert.equal(serverGameFromDefinition(twenty48Game).leaderboards?.cooldown, false)
})

test('the manifest seed-sharing capability reaches the server game', () => {
  const games = createServerGames()
  assert.equal(games.get('2048')?.seedSharing, false)
  assert.equal(games.get('sudoku')?.seedSharing, true)
})

test('the definition-backed server adapter preserves a challenge claim', () => {
  const attemptId = crypto.randomUUID()
  const game = serverGameFromDefinition(sudokuGame)
  const mutation = game.readMutation({
    mutationId: crypto.randomUUID(), sessionId: crypto.randomUUID(), baseRevision: 0, updatedAt: 1, archived: false,
    data: {
      game: 'sudoku', level: 'challenge-level', levelRevision: 1, ruleset: 1, format: 1,
      board: { entries: Array(81).fill(0), notes: Array(81).fill(0) }, undo: [], redo: [],
      elapsedMs: 0, completed: false, aids: { hints: true, autoNotes: true, mistakes: true },
    },
    challenge: { attemptId },
  })
  assert.equal(mutation.challenge?.attemptId, attemptId)
})


test('the server adapter maps pack rule errors to the API envelope', async () => {
  const game = serverGameFromDefinition(sudokuGame)
  const data = sudokuGame.packs!.builtIn[0]!.data
  const empty = { ...data, chapters: data.chapters.map(chapter => ({ ...chapter, puzzles: [] })) }
  await assert.rejects(async () => { await game.packs!.verify(empty, []) }, (error: unknown) => {
    const failure = error as { statusCode?: number; code?: string }
    return failure.statusCode === 422 && failure.code === 'pack_empty'
  })
})

test('challenge capability requires generation and a leaderboard, and the fixture reaches the runtime', () => {
  const generationOnly = {
    ...fixture, id: 'generation-only', meta: { ...fixture.meta, id: 'generation-only' }, leaderboard: undefined,
  } as unknown as typeof fixture
  const registry = createGameRegistry([sudokuGame, generationOnly])
  assert.deepEqual(registry.challengeCapable().map(game => game.definition.id), ['sudoku'])
  assert.equal(challengeGameFromDefinition(generationOnly), undefined)
  const runtime = challengeGameFromDefinition(fixture)
  assert.equal(runtime?.id, 'fixture')
  assert.ok(runtime?.optionGroups.length)
})
