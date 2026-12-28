import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createTapThreeAttempt, quickDescriptor, quickTapThree, tapThreeGame, tapThreeTarget,
  tapThreeSaveSchema, validateTapThreeAttempt,
} from './index.js'

test('Tap Three is a mandatory-only reference cartridge', () => {
  assert.equal(tapThreeGame.id, 'tap-three')
  assert.equal(tapThreeGame.meta.title, 'Tap Three')
  assert.equal(tapThreeGame.leaderboard, undefined)
  assert.equal(tapThreeGame.challenge, undefined)
  assert.equal(tapThreeGame.packs, undefined, 'pack functionality is optional')
  assert.deepEqual(tapThreeGame.generation?.options.fields, [])
  assert.equal(tapThreeGame.scoring.format, 'time')
})

test('a run completes on the third tap and records active time', () => {
  const level = quickTapThree('reference-seed')
  assert.equal(level.id, quickTapThree('reference-seed').id, 'the generated level id is deterministic')
  assert.equal(level.content.target, tapThreeTarget)
  const save = createTapThreeAttempt(level)
  assert.equal(save.taps, 0)
  assert.equal(save.completed, false)
  assert.doesNotThrow(() => validateTapThreeAttempt({ ...save, taps: 2 }))
  assert.throws(() => validateTapThreeAttempt({ ...save, taps: 3 }), /tap_three_should_complete/)
  const completed = { ...save, taps: tapThreeTarget, elapsedMs: 1234, completed: true, completedAt: Date.now() }
  assert.doesNotThrow(() => validateTapThreeAttempt(completed))
  assert.throws(() => validateTapThreeAttempt({ ...completed, taps: 2 }), /tap_three_incomplete/)
  assert.equal(tapThreeSaveSchema.safeParse(completed).success, true)
})

test('the Quick Play descriptor materializes the same stable level', async () => {
  const parsed = quickDescriptor.parse({ seed: 'reference-seed', version: 1 })
  assert.deepEqual(parsed, { seed: 'reference-seed', version: 1 })
  const content = await tapThreeGame.generation!.generate('reference-seed', {})
  assert.equal(content?.generatorVersion, 1)
  const level = await tapThreeGame.generation!.materialize!('reference-seed', {}, content!)
  assert.equal(level.id, quickTapThree('reference-seed').id)
  assert.deepEqual(tapThreeGame.generation!.describe?.(level), {
    quickPlay: { seed: 'reference-seed', version: 1 },
  })
})
