import assert from 'node:assert/strict'
import test from 'node:test'
import { createGameRegistry } from '../../../apps/server/src/game-registry.js'
import { challengeGameFromDefinition } from '../../../apps/server/src/challenges/definition.js'
import { parseSeedCode } from '../../game-sdk/src/seed-code.js'
import {
  createZipAttempt, quickDescriptor, quickZip, validateZipAttempt, zipLevelFromContent, zipSaveSchema,
} from './contracts.js'
import { zipGame } from './game.js'
import { zipBoardKey, zipQuickBoards } from './leaderboards.js'
import { generateZipPuzzle, zipPathIssue, zipSolve, zipTiers, type ZipContent } from './rules.js'

function completedAttempt(seed: string) {
  const puzzle = generateZipPuzzle(seed)
  const level = zipLevelFromContent(seed, puzzle.content, puzzle.rating.tier)
  return {
    level,
    puzzle,
    save: {
      ...createZipAttempt(level),
      path: puzzle.solution,
      elapsedMs: 77_000,
      completed: true,
      completedAt: 77_000,
    },
  }
}

test('the Zip definition exposes a proof-generating rated beta game', () => {
  assert.equal(zipGame.id, 'zip')
  assert.equal(zipGame.meta.title, 'Zip')
  assert.equal(zipGame.meta.beta, true)
  assert.ok(zipGame.generation)
  assert.ok(zipGame.generation?.rate)
  assert.deepEqual(zipGame.generation?.ratingTiers, zipTiers)
  assert.ok(zipGame.leaderboard)
  assert.equal(zipQuickBoards.length, 5)
  assert.deepEqual(zipQuickBoards.map(board => board.key),
    ['quick:easy', 'quick:medium', 'quick:hard', 'quick:extreme', 'quick:genius'])
  assert.equal(zipGame.challenge?.optionGroups?.[0]?.key, 'tier')
})

test('the registry sees Zip as challenge-capable', () => {
  const registry = createGameRegistry([zipGame])
  assert.equal(registry.get('zip')?.definition.meta.title, 'Zip')
  assert.deepEqual(registry.challengeCapable().map(game => game.definition.id), ['zip'])
  assert.ok(challengeGameFromDefinition(zipGame))
})

test('the generator returns a verified proof and a rating', async () => {
  const generated = await zipGame.generation!.generate('proof-check', {})
  assert.ok(generated)
  const proof = (generated as { solution?: number[] }).solution
  assert.ok(proof)
  const level = quickZip('proof-check')
  assert.doesNotThrow(() => validateZipAttempt({ ...createZipAttempt(level), path: proof }, level))
  await assert.doesNotReject(() => Promise.resolve(zipGame.generation!.verify!(generated, {})))
  const rating = await zipGame.generation!.rate!(generated, {})
  assert.ok((zipTiers as readonly string[]).includes(rating.tier))
  const blocked: ZipContent = { width: 6, height: 6, cells: Array.from({ length: 36 }, (_, i) => i),
    checkpoints: [0, 35], walls: ['0-1', '0-6'] }
  const noProof = { ruleset: 2, title: 'Blocked', content: blocked, generatorVersion: 5 }
  await assert.rejects(() => Promise.resolve(zipGame.generation!.verify!(noProof, {})), /zip_level_unsolved/)
})

test('a completed proof produces a lower-is-better time result on its measured board', () => {
  const { level, save } = completedAttempt('result')
  const result = zipGame.leaderboard!.result(level, save, {})
  assert.equal(result.value, 77_000)
  assert.equal(result.unit, 'ms')
  assert.equal(result.lowerIsBetter, true)
  assert.equal(result.rulesVersion, 2)
  const aids = result.aids as { difficulty?: string; shape?: string; cells?: number; undos?: number }
  assert.equal(aids.difficulty, level.difficulty)
  assert.equal(aids.shape, level.content.shape)
  assert.equal(aids.cells, level.content.cells?.length)
  assert.equal(aids.undos, 0)
  assert.equal(zipBoardKey(level).key, 'quick:' + level.difficulty!.toLowerCase())
  const parsed = parseSeedCode(result.seedCode!, 'zip', 6)
  assert.equal(parsed.ok, true)
  if (parsed.ok) {
    assert.equal(parsed.value.seed, level.seed)
    assert.deepEqual(parsed.value.board, {})
  }
})

test('shape and size no longer decide the board key', () => {
  const first = completedAttempt('shape-one')
  const second = completedAttempt('shape-two')
  assert.equal(zipBoardKey(first.level).kind, 'quick')
  assert.equal(zipBoardKey(second.level).kind, 'quick')
  assert.ok(zipTiers.includes(first.level.difficulty!))
  assert.ok(zipTiers.includes(second.level.difficulty!))
})

test('the generated board and descriptor round-trip through the seed flow', () => {
  const level = quickZip('round-trip', 'Hard' as const)
  const descriptor = zipGame.generation!.describe!(level) as { quickPlay: Record<string, unknown> }
  assert.deepEqual(descriptor.quickPlay, { seed: 'round-trip', version: 6 })
  const again = quickZip(descriptor.quickPlay.seed as string, 'Hard')
  assert.equal(again.id, level.id)
  assert.deepEqual(again.content, level.content)
  assert.equal(again.difficulty, 'Hard')
})

test('the save schema and level share the same ruleset and format', () => {
  const level = quickZip('identity')
  const save = createZipAttempt(level)
  assert.equal(save.game, 'zip')
  assert.equal(save.ruleset, level.ruleset)
  assert.equal(save.format, 2)
  assert.deepEqual(zipSaveSchema.parse(save), save)
})

test('a forged completion is rejected by the same path validator', () => {
  const level = quickZip('forged')
  const solution = zipSolve(level.content, 1, 400_000).solutions[0]!
  assert.equal(zipPathIssue(level.content, solution, true), undefined)
  assert.doesNotThrow(() => validateZipAttempt({ ...createZipAttempt(level), path: solution, completed: true }, level))
  assert.throws(() => validateZipAttempt({ ...createZipAttempt(level), path: solution.slice(0, -1), completed: true }, level),
    /zip_path_incomplete/)
})

test('version 5 beta levels stay completable but are not re-shared', () => {
  assert.equal(quickDescriptor.safeParse({ seed: 'old-level', version: 5 }).success, true)
  assert.equal(quickDescriptor.safeParse({ seed: 'old-level', version: 6 }).success, true)
  const oldLevel = { ...quickZip('old-level'), generatorVersion: 5 }
  assert.equal(zipGame.generation!.describe!(oldLevel), undefined)
})
