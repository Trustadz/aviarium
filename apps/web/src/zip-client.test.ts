import assert from 'node:assert/strict'
import test from 'node:test'
import { zipCountSolutions } from '../../../packages/game-zip/src/graph.js'
import { zipContentIssue, zipTiers } from '../../../packages/game-zip/src/rules.js'
import { clientZipForTier } from './zip-client.js'

test('the client tier fallback generates a verified board of the requested tier', () => {
  for (const tier of ['Easy', 'Medium'] as const) {
    const level = clientZipForTier(tier, 8)
    assert.ok(level, 'could not prepare ' + tier)
    assert.equal(level.difficulty, tier)
    assert.equal(zipContentIssue(level.content), undefined)
    assert.ok(level.content.cells?.length)
    assert.ok(level.content.width <= 8)
    assert.ok(level.content.height <= 10)
    assert.ok(level.content.checkpoints.length >= 2)
    assert.ok(level.seed)
    assert.equal(level.generatorVersion, 8)
    assert.equal(zipCountSolutions(level.content, 2, 2_000_000).solutions.length, 1)
  }
})

test('every tier has a curated bootstrap board when the pool is cold', () => {
  for (const tier of zipTiers) {
    const level = clientZipForTier(tier, 8)
    assert.ok(level, 'could not prepare ' + tier)
    assert.equal(level.difficulty, tier)
    assert.equal(level.generatorVersion, 8)
    assert.equal(zipCountSolutions(level.content, 2, 2_000_000).solutions.length, 1)
  }
})
