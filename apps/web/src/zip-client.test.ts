import assert from 'node:assert/strict'
import test from 'node:test'
import { zipContentIssue, zipTiers } from '../../../packages/game-zip/src/rules.js'
import { clientZipForTier } from './zip-client.js'

test('the client tier fallback generates a verified board of the requested tier', () => {
  for (const tier of zipTiers) {
    const level = clientZipForTier(tier)
    assert.ok(level, 'could not prepare ' + tier)
    assert.equal(level.difficulty, tier)
    assert.equal(zipContentIssue(level.content), undefined)
    assert.ok(level.content.cells?.length)
    assert.ok(level.content.width <= 8)
    assert.ok(level.content.height <= 10)
    assert.ok(level.content.checkpoints.length >= 2)
    assert.ok(level.seed)
    assert.equal(level.generatorVersion, 5)
  }
})
