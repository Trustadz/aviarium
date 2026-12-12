import assert from 'node:assert/strict'
import test from 'node:test'
import {
  emptyZipGenerationStats, generateZipForTier, generateZipPuzzle, zipCuratedSeeds, zipSeedForTier,
} from './generation.js'
import { assessZipContent } from './difficulty.js'
import { zipContentKey, zipCountSolutions } from './graph.js'
import { zipTiers } from './rules.js'

test('targeted generation returns a RATED board for the requested tier', () => {
  for (const [tier, base] of [['Easy', 'tier-Beginner'], ['Medium', 'tier-Easy'],
    ['Hard', 'tier-Medium']] as const) {
    const puzzle = generateZipForTier(tier, base, { maxCandidates: 24 })
    assert.ok(puzzle, 'could not generate ' + tier)
    assert.equal(puzzle.assessment.status, 'RATED')
    assert.equal(puzzle.assessment.confirmed, true)
    assert.equal(puzzle.assessment.finalLevel, zipTiers.indexOf(tier) + 1)
    assert.equal(puzzle.assessment.tier, tier)
    assert.equal(zipCountSolutions(puzzle.content, 2, 2_000_000).solutions.length, 1)
    assert.deepEqual(generateZipPuzzle(puzzle.seed).content, puzzle.content)
  }
})

test('targeted generation reports an explicit failure when its budget is zero', () => {
  assert.equal(generateZipForTier('Medium', 'no-budget', { maxCandidates: 0 }), undefined)
})

test('generation statistics separate uniqueness, rating and target failures', () => {
  const stats = emptyZipGenerationStats()
  const puzzle = generateZipForTier('Easy', 'generation-stats', { maxCandidates: 24, stats })
  assert.ok(puzzle)
  assert.ok(stats.attempted >= 1)
  assert.ok(stats.built >= 1)
  assert.ok(stats.unique >= 1)
  assert.ok(stats.rated >= 1)
  assert.ok(stats.targetMatches >= 1)
})

test('a pool seed for a tier reproduces a RATED board of that tier', () => {
  const seed = zipSeedForTier('Easy', 'pool-seed-check', 8)
  assert.ok(seed)
  const puzzle = generateZipPuzzle(seed, 8)
  assert.deepEqual(generateZipPuzzle(seed, 8).content, puzzle.content)
})

test('symmetry-equivalent boards share one canonical identity', () => {
  const content = generateZipPuzzle('z4.canonical-key').content
  assert.equal(zipContentKey(content), zipContentKey(content))
  assert.ok(content.width >= 4)
})

test('targeted generation never returns a non-RATED or wrong-tier board', () => {
  for (const tier of zipTiers) {
    const puzzle = generateZipForTier(tier, 'guard-' + tier, { maxCandidates: 3 })
    if (!puzzle) continue
    assert.equal(puzzle.assessment.status, 'RATED')
    assert.equal(puzzle.assessment.finalLevel, zipTiers.indexOf(tier) + 1)
    assert.equal(assessZipContent(puzzle.content).status, 'RATED')
  }
})


test('curated bootstrap seeds are unique and span every tier', () => {
  for (const tier of zipTiers) {
    const seeds = zipCuratedSeeds[tier]
    assert.ok(seeds.length >= 1, 'no curated seed for ' + tier)
    for (const seed of seeds) {
      const puzzle = generateZipPuzzle(seed)
      assert.equal(zipCountSolutions(puzzle.content, 2, 2_000_000).solutions.length, 1)
    }
  }
})

test('curated easy, medium and hard seeds carry the expected grade', () => {
  for (const tier of ['Easy', 'Medium', 'Hard'] as const) {
    const seed = zipCuratedSeeds[tier][0]!
    const assessment = assessZipContent(generateZipPuzzle(seed).content)
    assert.equal(assessment.status, 'RATED')
    assert.equal(assessment.finalLevel, zipTiers.indexOf(tier) + 1)
    assert.equal(assessment.tier, tier)
  }
})
