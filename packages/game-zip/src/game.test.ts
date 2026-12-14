import assert from 'node:assert/strict'
import test from 'node:test'
import { createGameRegistry } from '../../../apps/server/src/game-registry.js'
import { challengeGameFromDefinition } from '../../../apps/server/src/challenges/definition.js'
import { parseSeedCode } from '../../game-sdk/src/seed-code.js'
import {
  createZipAttempt, quickDescriptor, quickZip, validateZipAttempt, zipChallengePreferences, zipDefaultRules,
  zipLevelFromContent, zipSaveSchema,
} from './contracts.js'
import { zipGame } from './game.js'
import { zipBoardKey, zipQuickBoards } from './leaderboards.js'
import { zipPathIssue, zipTiers, type ZipContent } from './rules.js'
import { generateZipPuzzle } from './generation.js'
import { assessZipContent } from './difficulty.js'
import { zipCountSolutions } from './graph.js'

function completedAttempt(seed: string) {
  const puzzle = generateZipPuzzle(seed)
  const level = zipLevelFromContent(seed, puzzle.content, assessZipContent(puzzle.content).tier)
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

test('the Zip definition exposes a proof-generating rated game', () => {
  assert.equal(zipGame.id, 'zip')
  assert.equal(zipGame.meta.title, 'Zip')
  assert.equal(zipGame.meta.beta, undefined)
  assert.ok(zipGame.generation)
  assert.ok(zipGame.generation?.rate)
  assert.deepEqual(zipGame.generation?.ratingTiers, zipTiers)
  assert.ok(zipGame.leaderboard)
  assert.equal(zipQuickBoards.length, 5)
  assert.deepEqual(zipQuickBoards.map(board => board.key),
    ['quick:easy', 'quick:medium', 'quick:hard', 'quick:extreme', 'quick:genius'])
  assert.equal(zipGame.challenge?.optionGroups?.[0]?.key, 'tier')
})

test('Zip exposes hints and timer preferences and challenge combinations', () => {
  assert.equal(zipGame.preferences!.safeParse({ favoriteZip: false, zipHints: false, zipTimer: false }).success, true)
  assert.equal(zipGame.preferences!.safeParse({ favoriteZip: false }).success, false)
  const groups = zipGame.challenge?.optionGroups ?? []
  assert.deepEqual(groups.map(group => group.key), ['tier', 'zipHints', 'zipTimer'])
  const tier = groups.find(group => group.key === 'tier')!
  assert.equal(tier.mode, undefined, 'difficulty is a checkmark group rather than a dropdown')
  assert.deepEqual(tier.defaultEnabled, ['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'])
  const hints = groups.find(group => group.key === 'zipHints')!
  assert.equal(hints.kind, 'rule')
  assert.deepEqual(hints.choices.map(choice => choice.id), ['on', 'off'])
  assert.deepEqual(hints.defaultEnabled, ['on'])
  const timer = groups.find(group => group.key === 'zipTimer')!
  assert.equal(timer.kind, 'rule')
  assert.deepEqual(timer.choices.map(choice => choice.id), ['on', 'off'])
  assert.deepEqual(timer.defaultEnabled, ['on'])
  assert.deepEqual(zipChallengePreferences({ zipHints: false, zipTimer: false }),
    { zipHints: false, zipTimer: false })
  assert.deepEqual(zipChallengePreferences({ zipHints: 'off', zipTimer: null }), {})
  assert.deepEqual(zipGame.play.rules.schema.parse({}), { zipHints: true, zipTimer: true })
})

test('the registry sees Zip as challenge-capable', () => {
  const registry = createGameRegistry([zipGame])
  assert.equal(registry.get('zip')?.definition.meta.title, 'Zip')
  assert.deepEqual(registry.challengeCapable().map(game => game.definition.id), ['zip'])
  assert.ok(challengeGameFromDefinition(zipGame))
})

test('the generator returns a verified unique proof and a confirmed rating', async () => {
  const generated = await zipGame.generation!.generate('proof-check', {})
  assert.ok(generated)
  const proof = (generated as { solution?: number[] }).solution
  assert.ok(proof)
  const level = quickZip('proof-check')
  assert.doesNotThrow(() => validateZipAttempt({ ...createZipAttempt(level), path: proof }, level))
  await assert.doesNotReject(() => Promise.resolve(zipGame.generation!.verify!(generated, {})))
  const rating = await zipGame.generation!.rate!(generated, {})
  assert.ok((zipTiers as readonly string[]).includes(rating.tier))
  assert.equal(rating.confirmed, true)
})

test('uniqueness is mandatory: a multi-solution board is rejected', async () => {
  const open: ZipContent = { width: 4, height: 4, checkpoints: [0, 14], walls: [] }
  const solved = zipCountSolutions(open, 2, 100_000)
  assert.equal(solved.solutions.length, 2)
  await assert.rejects(() => Promise.resolve(zipGame.generation!.verify!(
    { ruleset: 2, title: 'Open', content: open, generatorVersion: 8 }, {})), /zip_level_non_unique/)
  const blocked: ZipContent = { width: 6, height: 6, checkpoints: [0, 35], walls: ['0-1', '0-6'] }
  const noProof = { ruleset: 2, title: 'Blocked', content: blocked, generatorVersion: 8 }
  await assert.rejects(() => Promise.resolve(zipGame.generation!.verify!(noProof, {})), /zip_level_unsolved/)
})

test('a completed proof produces a lower-is-better time result on its measured board', () => {
  const { level, save } = completedAttempt('result')
  const result = zipGame.leaderboard!.result(level, save, zipDefaultRules)
  assert.equal(result.value, 77_000)
  assert.equal(result.unit, 'ms')
  assert.equal(result.lowerIsBetter, true)
  assert.equal(result.rulesVersion, 2)
  const aids = result.aids as { hints?: number }
  assert.equal(aids.hints, 0)
  const hinted = zipGame.leaderboard!.result(level, { ...save, hints: 2 }, zipDefaultRules)
  assert.equal((hinted.aids as { hints?: number }).hints, 2)
  assert.equal(zipBoardKey(level).key, 'quick:' + level.difficulty!.toLowerCase())
  const parsed = parseSeedCode(result.seedCode!, 'zip', 8)
  assert.equal(parsed.ok, true)
  if (parsed.ok) {
    assert.equal(parsed.value.seed, level.seed)
    assert.deepEqual(parsed.value.board, {})
  }
})

test('the generated board and descriptor round-trip through the seed flow', () => {
  const level = quickZip('round-trip', 'Hard' as const)
  const descriptor = zipGame.generation!.describe!(level) as { quickPlay: Record<string, unknown> }
  assert.deepEqual(descriptor.quickPlay, { seed: 'round-trip', version: 8 })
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
  const solution = zipCountSolutions(level.content, 1, 1_500_000).solutions[0]!
  assert.equal(zipPathIssue(level.content, solution, true), undefined)
  assert.doesNotThrow(() => validateZipAttempt({ ...createZipAttempt(level), path: solution, completed: true }, level))
  assert.throws(() => validateZipAttempt({ ...createZipAttempt(level), path: solution.slice(0, -1), completed: true }, level),
    /zip_path_incomplete/)
})

test('pre-stable levels are not re-shared across the generator version', () => {
  assert.equal(quickDescriptor.safeParse({ seed: 'old-level', version: 5 }).success, false)
  assert.equal(quickDescriptor.safeParse({ seed: 'old-level', version: 8 }).success, true)
  const oldLevel = { ...quickZip('old-level'), generatorVersion: 5 }
  assert.equal(zipGame.generation!.describe!(oldLevel), undefined)
})
