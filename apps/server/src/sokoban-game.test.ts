import assert from 'node:assert/strict'
import test from 'node:test'
import type { PoolClient } from 'pg'
import { challengeGameFromDefinition } from './challenges/definition.js'
import { challengeGamesFromRegistry } from './challenges/registry.js'
import { builtInGameDefinitions, createGameRegistry } from './game-registry.js'
import { serverGameFromDefinition } from './server-game-adapter.js'
import { createSokobanAttempt, sokobanGame, sokobanTiers } from '../../../packages/game-sokoban/src/index.js'
import { generateSokobanPuzzle } from '../../../packages/game-sokoban/src/generator.js'

test('the server registry discovers Sokoban and marks it challenge-capable', () => {
  const registry = createGameRegistry(builtInGameDefinitions)
  assert.ok(registry.get('sokoban'))
  assert.ok(registry.challengeCapable().some(game => game.definition.id === 'sokoban'))
})

test('Sokoban is beta: excluded from the production rotation but present in test mode', () => {
  const registry = createGameRegistry(builtInGameDefinitions)
  assert.equal(challengeGamesFromRegistry(registry).some(game => game.id === 'sokoban'), false)
  assert.equal(challengeGamesFromRegistry(registry, true).some(game => game.id === 'sokoban'), true)
})

test('the Sokoban challenge adapter generates a requested daily board and records its time', async () => {
  const challenge = challengeGameFromDefinition(sokobanGame)!
  assert.deepEqual(challenge.optionGroups.map(group => group.key), ['difficulty'])
  assert.deepEqual(challenge.optionGroups[0]!.choices.map(choice => choice.id), [...sokobanTiers])
  const recipe = {
    seriesId: 'daily', occurrenceId: '00000000-0000-4000-8000-000000000000', periodKey: '2026-11-24',
    game: 'sokoban', seed: 'd'.repeat(64),
    selection: { groups: { difficulty: 'Hard' }, options: { difficulty: 'Hard' }, rules: {} },
  }
  const first = await challenge.generate(recipe)
  const second = await challenge.generate(recipe)
  assert.deepEqual(first.content, second.content)
  assert.equal(first.difficulty, 'Hard')
  const level = {
    id: 'challenge-sokoban', revision: 1, ruleset: first.ruleset, title: 'Daily challenge',
    source: 'Challenge' as const, seed: recipe.seed, generatorVersion: first.generatorVersion,
    difficulty: first.difficulty, content: first.content,
  }
  const puzzle = generateSokobanPuzzle(recipe.seed, 'Hard')
  const save = {
    ...createSokobanAttempt(level as never),
    history: puzzle.solution,
    elapsedMs: 30_000,
    completed: true,
  }
  const result = challenge.record(level, save, {})
  assert.equal(result.value, 30_000)
  assert.equal(result.unit, 'ms')
  assert.equal(result.lowerIsBetter, true)
  assert.ok(result.aids)
})

test('the server adapter validates a Sokoban solution and resolves its generated level', async () => {
  const adapter = serverGameFromDefinition(sokobanGame)
  assert.equal(adapter.leaderboards?.quickBoards.length, 5)
  const seed = 'adapter-seed'
  const generated = (await sokobanGame.generation!.generate(seed, { difficulty: 'Medium' }))!
  const level = await sokobanGame.generation!.materialize!(seed, { difficulty: 'Medium' }, generated) as never
  const puzzle = generateSokobanPuzzle(seed, 'Medium')
  const attempt = {
    ...createSokobanAttempt(level),
    history: puzzle.solution,
    completed: true,
    elapsedMs: 1234,
  }
  assert.doesNotThrow(() => adapter.validateAttempt(attempt, level as never))
  const result = adapter.leaderboards!.record(level as never, attempt as never)
  assert.equal(result.boardKey, 'quick:medium')
  assert.equal(result.value, 1234)
  const aids = result.aids as { moves: number; pushes: number }
  assert.ok(aids.moves > 0)
  assert.ok(aids.pushes > 0)

  const rows: unknown[][] = []
  const db = {
    query: async (_sql: string, params: unknown[]) => {
      rows.push(params as unknown[])
      return { rows: [], rowCount: 1 }
    },
  }
  const resolved = await adapter.resolveGeneratedLevel!(db as unknown as PoolClient, {
    mutationId: crypto.randomUUID(), sessionId: crypto.randomUUID(), baseRevision: 0, archived: false,
    data: { ...attempt, level: (level as { id: string }).id, completed: true },
    quickPlay: { seed, version: 1, difficulty: 'Medium' },
  } as never)
  assert.equal(resolved?.id, (level as { id: string }).id)
  assert.equal(rows.length, 1)

  // Browser-side generation no longer derives descriptors. The server derives
  // the same quick-play recipe from the supplied level using the definition.
  const fromLevel = adapter.readMutation({
    mutationId: crypto.randomUUID(), sessionId: crypto.randomUUID(), baseRevision: 0, archived: false,
    data: attempt, level,
  } as never) as unknown as { quickPlay?: unknown }
  assert.deepEqual(fromLevel.quickPlay, { seed, version: 1, difficulty: 'Medium' })
  const resolvedFromLevel = await adapter.resolveGeneratedLevel!(db as unknown as PoolClient, fromLevel as never)
  assert.equal(resolvedFromLevel?.id, (level as { id: string }).id)
  assert.equal(rows.length, 2)
})
