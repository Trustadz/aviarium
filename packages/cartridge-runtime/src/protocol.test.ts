import assert from 'node:assert/strict'
import test from 'node:test'
import {
  commandAllowedInMode, controlRequestAllowedInMode, modeAllowsStateChanges, runtimeAckSchema,
  runtimeCommandSchema, runtimeHintActionMessageSchema, runtimeHintPresentationSchema, runtimeHintSchema,
  runtimeHostMessageSchema, runtimeInitSchema, runtimeMessageSchema, runtimeProtocolVersion,
  runtimeResultSchema, runtimeSharePayloadSchema, supportedRuntimeProtocolVersions,
} from './protocol.js'
import {
  cartridgePackageSchema, hostRuntimeVersions, packageIsCompatible, resourceDataUrl, RuntimeMessageGuard,
  runtimeProtocolForContractVersion, type CartridgePackage,
} from './package.js'

const controls = { back: true, autoSolve: true, reset: true, share: true, pauseResume: true }
const identity = { instanceId: 'instance-1', attemptId: 'attempt-1' }
const guardFor = (mode: 'gameplay' | 'review' | 'seed-review' | 'guide-demo' = 'gameplay', protocolVersion: 2 | 3 = 3) =>
  new RuntimeMessageGuard({ ...identity, mode, protocolVersion })
const hintOpen = (seq = 0, extra: Record<string, unknown> = {}) => ({
  type: 'hint', ...identity, seq, open: true,
  title: 'Hidden single', body: 'Find the one place.',
  playAreaTop: 120, step: 1, revealedStep: 1, steps: 3,
  coolingDown: true, remainingMs: 8_000, durationMs: 10_000, ...extra,
})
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
  const guard = guardFor('gameplay')
  assert.equal(guard.accept(status(0)).ok, true)
  assert.deepEqual(guard.accept(status(0)), { ok: false, reason: 'stale' })
  assert.deepEqual(guard.accept(status(-1)), { ok: false, reason: 'invalid' })
  assert.equal(guard.accept(checkpoint(1)).ok, true)
  assert.equal(guard.accept(result(2)).ok, true)
  assert.deepEqual(guard.accept({ type: 'status', ...identity, seq: 3, completed: false }),
    { ok: false, reason: 'invalid' })
})

test('runtime messages are bound to one instance and one attempt', () => {
  const guard = guardFor('gameplay')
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
    const guard = guardFor(mode)
    assert.deepEqual(guard.accept(checkpoint(0)), { ok: false, reason: 'mode_not_allowed' })
    assert.deepEqual(guard.accept(result(1)), { ok: false, reason: 'mode_not_allowed' })
    assert.deepEqual(guard.accept({ type: 'newGame', ...identity, seq: 2, level: { id: 'next' } }),
      { ok: false, reason: 'mode_not_allowed' })
    assert.equal(guard.accept(status(0)).ok, true)
  }
  assert.equal(modeAllowsStateChanges('gameplay'), true)
  assert.equal(modeAllowsStateChanges('review'), false)
  const gameplay = guardFor('gameplay')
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
  const review = guardFor('review')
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
  assert.equal(runtimeInitSchema.safeParse({ ...init, personalBest: 0 }).success, true)
  assert.equal(runtimeInitSchema.safeParse({ ...init, personalBest: Number.NaN }).success, false)
  assert.equal(runtimeInitSchema.safeParse({ ...init, bestMs: 1, bestScore: 2 }).success, true)
  assert.equal(runtimeInitSchema.safeParse({ ...init, themeMode: 'sepia' }).success, false)
  assert.equal(runtimeMessageSchema.safeParse(status(0)).success, true)
})

test('prepared levels are a seed-review handoff only', () => {
  const prepared = { type: 'prepared', ...identity, seq: 0, level: { id: 'level', revision: 1 } }
  assert.equal(runtimeMessageSchema.safeParse(prepared).success, true)
  assert.equal(runtimeMessageSchema.safeParse({ ...prepared, type: 'prepare' }).success, false)
  const seedReview = guardFor('seed-review', 2)
  assert.equal(seedReview.accept(prepared).ok, true)
  for (const mode of ['gameplay', 'review', 'guide-demo'] as const) {
    const guard = guardFor(mode)
    assert.deepEqual(guard.accept(prepared), { ok: false, reason: 'mode_not_allowed' })
  }
  const seedWithoutPlaySeed = guardFor('seed-review', 2)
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

test('cartridge package metadata validates and compatibility keeps cached contract-2 packages', () => {
  const current: CartridgePackage = { ...packageInfo, contractVersion: 3, supportedContractVersions: [3] }
  assert.equal(cartridgePackageSchema.parse(packageInfo).id, 'sokoban')
  assert.equal(cartridgePackageSchema.parse(current).id, 'sokoban')
  // Host contract versions [2,3]: old cached packages stay playable, new
  // contract-3 packages are accepted, and unsupported versions fail closed.
  assert.deepEqual(hostRuntimeVersions.contractVersions, [2, 3])
  assert.equal(packageIsCompatible(packageInfo, hostRuntimeVersions), true)
  assert.equal(packageIsCompatible(current, hostRuntimeVersions), true)
  assert.equal(packageIsCompatible({ ...packageInfo, packageFormatVersion: 2 }, hostRuntimeVersions), false)
  assert.equal(packageIsCompatible({ ...current, contractVersion: 4, supportedContractVersions: [4] },
    hostRuntimeVersions), false)
  assert.equal(packageIsCompatible({ ...packageInfo, supportedContractVersions: [1] }, hostRuntimeVersions), false)
  // An old host (contract-2 only) must reject new contract-3 packages.
  const oldHost = { contractVersions: [2], packageFormatVersion: 1 }
  assert.equal(packageIsCompatible(packageInfo, oldHost), true)
  assert.equal(packageIsCompatible(current, oldHost), false)
  assert.equal(cartridgePackageSchema.safeParse({ ...packageInfo, files: [] }).success, false)
  assert.equal(cartridgePackageSchema.safeParse({ ...packageInfo, generation: 'not-a-hash' }).success, false)
})

test('runtime protocol version follows the package contract version', () => {
  assert.equal(runtimeProtocolVersion, 3)
  assert.deepEqual([...supportedRuntimeProtocolVersions], [2, 3])
  assert.equal(runtimeProtocolForContractVersion(2), 2)
  assert.equal(runtimeProtocolForContractVersion(3), 3)
  assert.equal(runtimeProtocolForContractVersion(1), undefined)
  assert.equal(runtimeProtocolForContractVersion(4), undefined)
})

test('hint state is typed, data-only and requires layout and stage invariants', () => {
  assert.equal(runtimeHintSchema.safeParse(hintOpen()).success, true)
  assert.equal(runtimeHintSchema.safeParse({ type: 'hint', ...identity, seq: 0, open: false }).success, true)
  // Error/no-hint messages have no stages or cooldown snapshot.
  assert.equal(runtimeHintSchema.safeParse({
    type: 'hint', ...identity, seq: 0, open: true, title: 'No hint available', body: 'Try again.', playAreaTop: 90,
  }).success, true)
  for (const invalid of [
    { ...hintOpen(), playAreaTop: undefined },
    { ...hintOpen(), playAreaTop: -1 },
    { ...hintOpen(), title: '' },
    { ...hintOpen(), step: 3, revealedStep: 1 },
    { ...hintOpen(), revealedStep: undefined },
    { ...hintOpen(), coolingDown: undefined },
    { ...hintOpen(), unknown: true },
    { type: 'hint', ...identity, seq: 0, open: false, title: 'Hidden single' },
  ]) {
    assert.equal(runtimeHintSchema.safeParse(invalid).success, false, JSON.stringify(invalid))
  }
  assert.equal(runtimeHintPresentationSchema.safeParse({
    open: true, title: 'Forced', body: 'Look at row 4.', playAreaTop: 80,
  }).success, true)
  assert.equal(runtimeHintPresentationSchema.safeParse({ open: false }).success, true)
  assert.equal(runtimeHintSchema.safeParse({ ...hintOpen(), protocolVersion: 2 }).success, false,
    'hint state is not smuggled through existing message fields')
})

test('hint actions are validated host messages and hint state follows protocol/mode rules', () => {
  assert.equal(runtimeHintActionMessageSchema.safeParse({
    type: 'hintAction', id: 'action-1', action: 'reveal',
  }).success, true)
  for (const action of ['close', 'previous', 'next', 'reveal']) {
    assert.equal(runtimeHostMessageSchema.safeParse({ type: 'hintAction', id: 'action', action }).success, true)
  }
  assert.equal(runtimeHintActionMessageSchema.safeParse({
    type: 'hintAction', id: 'action', action: 'apply',
  }).success, false)
  for (const mode of ['gameplay', 'review'] as const) {
    const guard = guardFor(mode)
    assert.equal(guard.accept(hintOpen(0)).ok, true)
    assert.equal(guard.accept({ type: 'hint', ...identity, seq: 1, open: false }).ok, true)
  }
  const legacy = guardFor('gameplay', 2)
  assert.deepEqual(legacy.accept(hintOpen(0)), { ok: false, reason: 'protocol_not_allowed' })
  for (const mode of ['seed-review', 'guide-demo'] as const) {
    assert.deepEqual(guardFor(mode).accept(hintOpen(0)), { ok: false, reason: 'mode_not_allowed' })
  }
  const guard = guardFor('gameplay')
  assert.deepEqual(guard.accept(hintOpen(0, { instanceId: 'other' })), { ok: false, reason: 'wrong_instance' })
  assert.equal(guard.accept(hintOpen(0)).ok, true)
  assert.deepEqual(guard.accept(hintOpen(0)), { ok: false, reason: 'stale' })
  assert.deepEqual(guard.accept({ ...hintOpen(1), seq: -1 }), { ok: false, reason: 'invalid' })
})

test('declared resource bytes become data URLs', () => {
  assert.equal(resourceDataUrl(new TextEncoder().encode('abc'), 'image/svg+xml'),
    'data:image/svg+xml;base64,YWJj')
})
