import assert from 'node:assert/strict'
import test from 'node:test'
import {
  commandAllowedInMode, controlRequestAllowedInMode, modeAllowsStateChanges, runtimeAckSchema,
  runtimeCommandSchema, runtimeInitSchema, runtimeMessageSchema, runtimeResultSchema, runtimeSharePayloadSchema,
} from './protocol.js'
import {
  cartridgePackageSchema, hostRuntimeVersions, packageIsCompatible, resourceDataUrl, RuntimeMessageGuard,
  type CartridgePackage,
} from './package.js'

const controls = { back: true, autoSolve: true, reset: true, share: true, pauseResume: true }
const identity = { instanceId: 'instance-1', attemptId: 'attempt-1' }
const status = (seq = 0, extra: Record<string, unknown> = {}) => ({
  type: 'status', ...identity, seq, controls, completed: false, ...extra,
})
const checkpoint = (seq = 1) => ({
  type: 'checkpoint', ...identity, seq, requestId: 'checkpoint-1', completed: false, data: { game: 'sokoban' },
})
const result = (seq = 2) => ({
  type: 'result', ...identity, seq, result: { primary: 100, celebrate: true, ranked: true },
})

const packageInfo: CartridgePackage = {
  id: 'sokoban', generation: '0123456789abcdef', packageVersion: 1, contractVersion: 2,
  packageFormatVersion: 1, supportedContractVersions: [2], modes: ['gameplay', 'review'],
  entry: '/cartridges/sokoban/0123456789abcdef/main.js',
  entryIntegrity: 'sha256-entry',
  workers: { solver: '/cartridges/sokoban/0123456789abcdef/worker.js' },
  styles: ['/cartridges/sokoban/0123456789abcdef/style.css'],
  resources: { asset: { url: '/cartridges/sokoban/0123456789abcdef/asset.svg', mediaType: 'image/svg+xml',
    integrity: 'sha256-asset' } },
  files: [
    { url: '/cartridges/sokoban/0123456789abcdef/main.js', integrity: 'sha256-entry', bytes: 1,
      mediaType: 'text/javascript', role: 'entry' },
    { url: '/cartridges/sokoban/0123456789abcdef/worker.js', integrity: 'sha256-worker', bytes: 1,
      mediaType: 'text/javascript', role: 'worker' },
    { url: '/cartridges/sokoban/0123456789abcdef/style.css', integrity: 'sha256-style', bytes: 1,
      mediaType: 'text/css', role: 'style' },
    { url: '/cartridges/sokoban/0123456789abcdef/asset.svg', integrity: 'sha256-asset', bytes: 1,
      mediaType: 'image/svg+xml', role: 'resource', key: 'asset' },
  ],
}

test('runtime messages validate schemas and reject duplicate or stale sequence numbers', () => {
  const guard = new RuntimeMessageGuard({ ...identity, mode: 'gameplay' })
  assert.equal(guard.accept(status(0)).ok, true)
  assert.deepEqual(guard.accept(status(0)), { ok: false, reason: 'stale' })
  assert.deepEqual(guard.accept(status(-1)), { ok: false, reason: 'invalid' })
  assert.equal(guard.accept(checkpoint(1)).ok, true)
  assert.equal(guard.accept(result(2)).ok, true)
  assert.deepEqual(guard.accept({ type: 'status', ...identity, seq: 3, completed: false }),
    { ok: false, reason: 'invalid' })
})

test('runtime messages are bound to one instance and one attempt', () => {
  const guard = new RuntimeMessageGuard({ ...identity, mode: 'gameplay' })
  assert.deepEqual(guard.accept(status(0, { instanceId: 'other-instance' })),
    { ok: false, reason: 'wrong_instance' })
  assert.deepEqual(guard.accept(status(0, { attemptId: 'other-attempt' })),
    { ok: false, reason: 'wrong_attempt' })
  assert.equal(guard.accept(status(0)).ok, true)
  assert.deepEqual(guard.accept(status(0, { instanceId: 'other-instance' })),
    { ok: false, reason: 'wrong_instance' })
  assert.equal(guard.accept(status(1)).ok, true)
})

test('only gameplay may create saves, results or new games', () => {
  for (const mode of ['review', 'seed-review', 'guide-demo'] as const) {
    const guard = new RuntimeMessageGuard({ ...identity, mode })
    assert.deepEqual(guard.accept(checkpoint(0)), { ok: false, reason: 'mode_not_allowed' })
    assert.deepEqual(guard.accept(result(1)), { ok: false, reason: 'mode_not_allowed' })
    assert.deepEqual(guard.accept({ type: 'newGame', ...identity, seq: 2, level: { id: 'next' } }),
      { ok: false, reason: 'mode_not_allowed' })
    assert.equal(guard.accept(status(0)).ok, true)
  }
  assert.equal(modeAllowsStateChanges('gameplay'), true)
  assert.equal(modeAllowsStateChanges('review'), false)
  const gameplay = new RuntimeMessageGuard({ ...identity, mode: 'gameplay' })
  assert.equal(gameplay.accept(checkpoint(0)).ok, true)
})

test('platform commands and runtime control requests follow mode restrictions', () => {
  for (const action of ['pause', 'resume', 'suspend', 'reset', 'testComplete', 'checkpoint', 'newGame'] as const)
    assert.equal(commandAllowedInMode(action, 'gameplay'), true)
  for (const action of ['pause', 'resume', 'suspend', 'reset', 'testComplete', 'checkpoint', 'newGame'] as const)
    assert.equal(commandAllowedInMode(action, 'review'), false)
  assert.equal(commandAllowedInMode('requestShare', 'review'), true)
  assert.equal(commandAllowedInMode('requestShare', 'guide-demo'), false)
  assert.equal(commandAllowedInMode('shutdown', 'guide-demo'), true)
  assert.equal(controlRequestAllowedInMode('reset', 'gameplay'), true)
  assert.equal(controlRequestAllowedInMode('reset', 'review'), false)
  assert.equal(controlRequestAllowedInMode('share', 'review'), true)
  assert.equal(controlRequestAllowedInMode('back', 'guide-demo'), true)
  const review = new RuntimeMessageGuard({ ...identity, mode: 'review' })
  assert.deepEqual(review.accept({ type: 'controlRequest', ...identity, seq: 0, action: 'reset' }),
    { ok: false, reason: 'control_not_allowed' })
  assert.equal(review.accept({ type: 'controlRequest', ...identity, seq: 0, action: 'share' }).ok, true)
})

test('result, share and host messages reject invalid payloads', () => {
  assert.equal(runtimeResultSchema.safeParse({
    primary: 1, celebrate: true, ranked: true,
    metrics: Array.from({ length: 5 }, () => ({ label: 'm', value: 1 })),
  }).success, false)
  assert.equal(runtimeSharePayloadSchema.safeParse({ kind: 'seed', code: 'AVS1.x' }).success, true)
  assert.equal(runtimeSharePayloadSchema.safeParse({ kind: 'url', code: 'https://example.test' }).success, false)
  assert.equal(runtimeAckSchema.safeParse({ type: 'ack', kind: 'checkpoint', requestId: 'r', ok: true }).success, true)
  assert.equal(runtimeCommandSchema.safeParse({ type: 'command', id: 'c', action: 'testComplete' }).success, true)
  assert.equal(runtimeCommandSchema.safeParse({ type: 'command', id: 'c', action: 'unknown' }).success, false)
  const init = {
    type: 'init', protocolVersion: 2, ...identity, mode: 'gameplay', gameId: 'sokoban',
    level: { id: 'level' }, preferences: {}, playOptions: {}, reader: false, reducedMotion: false,
    themeMode: 'light', testMode: false, allowNewGame: true, capabilities: {
      reset: true, seedSharing: true, playSeed: true, hints: 'none', milestones: false, packs: false, guide: true,
      readerMode: true, leaderboards: true, dailyChallenges: true,
    }, controls,
    theme: { className: 'sokoban-theme', palette: { light: {}, dark: {} } }, locale: 'en', defaultLocale: 'en',
    locales: {}, platformLabels: {}, resources: {}, workers: {}, challenge: false, replay: false,
  }
  assert.equal(runtimeInitSchema.safeParse(init).success, true)
  assert.equal(runtimeInitSchema.safeParse({ ...init, themeMode: 'sepia' }).success, false)
  assert.equal(runtimeMessageSchema.safeParse(status(0)).success, true)
})

test('prepared levels are a seed-review handoff only', () => {
  const prepared = { type: 'prepared', ...identity, seq: 0, level: { id: 'level', revision: 1 } }
  assert.equal(runtimeMessageSchema.safeParse(prepared).success, true)
  assert.equal(runtimeMessageSchema.safeParse({ ...prepared, type: 'prepare' }).success, false)
  const seedReview = new RuntimeMessageGuard({ ...identity, mode: 'seed-review' })
  assert.equal(seedReview.accept(prepared).ok, true)
  for (const mode of ['gameplay', 'review', 'guide-demo'] as const) {
    const guard = new RuntimeMessageGuard({ ...identity, mode })
    assert.deepEqual(guard.accept(prepared), { ok: false, reason: 'mode_not_allowed' })
  }
  const seedWithoutPlaySeed = new RuntimeMessageGuard({ ...identity, mode: 'seed-review' })
  assert.equal(seedWithoutPlaySeed.accept({ ...prepared, seq: 1 }).ok, true)
})

test('preparation input accepts raw seeds, generator versions and game options', () => {
  const init = {
    type: 'init', protocolVersion: 2, ...identity, mode: 'seed-review', gameId: 'sokoban',
    level: null, seedInput: { seed: 'quick-seed', version: 1, board: { difficulty: 'Easy' } },
    preferences: {}, playOptions: {}, reader: false, reducedMotion: false,
    themeMode: 'light', testMode: false, allowNewGame: false, capabilities: {
      reset: true, seedSharing: true, playSeed: true, hints: 'none', milestones: false, packs: false, guide: true,
      readerMode: true, leaderboards: true, dailyChallenges: true,
    }, controls,
    theme: { className: 'sokoban-theme', palette: { light: {}, dark: {} } }, locale: 'en', defaultLocale: 'en',
    locales: {}, platformLabels: {}, resources: {}, workers: {}, challenge: false, replay: false,
  }
  assert.equal(runtimeInitSchema.safeParse(init).success, true)
  assert.equal(runtimeInitSchema.safeParse({ ...init, seedInput: { unknown: 'value' } }).success, false)
  assert.equal(runtimeInitSchema.safeParse({ ...init, seedInput: { seed: 's', version: 0 } }).success, false)
})

test('cartridge package metadata validates and compatibility fails closed', () => {
  assert.equal(cartridgePackageSchema.parse(packageInfo).id, 'sokoban')
  assert.equal(packageIsCompatible(packageInfo, hostRuntimeVersions), true)
  assert.equal(packageIsCompatible({ ...packageInfo, packageFormatVersion: 2 }, hostRuntimeVersions), false)
  assert.equal(packageIsCompatible({ ...packageInfo, contractVersion: 3, supportedContractVersions: [3] },
    hostRuntimeVersions), false)
  assert.equal(packageIsCompatible({ ...packageInfo, supportedContractVersions: [1] }, hostRuntimeVersions), false)
  assert.equal(cartridgePackageSchema.safeParse({ ...packageInfo, files: [] }).success, false)
  assert.equal(cartridgePackageSchema.safeParse({ ...packageInfo, generation: 'not-a-hash' }).success, false)
})

test('declared resource bytes become data URLs', () => {
  assert.equal(resourceDataUrl(new TextEncoder().encode('abc'), 'image/svg+xml'),
    'data:image/svg+xml;base64,YWJj')
})
