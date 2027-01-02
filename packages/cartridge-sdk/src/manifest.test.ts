import assert from 'node:assert/strict'
import test from 'node:test'
import { generatedCartridges } from './generated.js'
import type { GeneratedCartridge } from './manifest.js'
import { CartridgeContractError, validateCartridgeManifest, validateCartridgeRegistry } from './validation.js'

const entries = generatedCartridges as unknown as GeneratedCartridge[]

function clone<T>(value: T): T {
  return structuredClone(value)
}

function rejection(fn: () => unknown, pattern: RegExp) {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof CartridgeContractError)
    assert.match(error.message, pattern)
    return true
  })
}

test('the generated registry passes the contract and has no duplicate ids', () => {
  assert.doesNotThrow(() => validateCartridgeRegistry(entries))
  assert.deepEqual(entries.map(entry => entry.manifest.id), ['sudoku', 'nonograms', '2048', 'zip', 'minesweeper', 'sokoban', 'tap-three'])
})

test('capability declarations match the approved target baseline', () => {
  const expected: Record<string, {
    reset: boolean; seedSharing: boolean; playSeed: boolean; hints: string; milestones: boolean
    packs: boolean; guide: boolean; readerMode: boolean; leaderboards: boolean; dailyChallenges: boolean
  }> = {
    sudoku: { guide: true, reset: true, seedSharing: true, playSeed: true, hints: 'strategic', milestones: false, packs: true, readerMode: true, leaderboards: true, dailyChallenges: true },
    nonograms: { guide: true, reset: true, seedSharing: true, playSeed: true, hints: 'strategic', milestones: false, packs: true, readerMode: true, leaderboards: true, dailyChallenges: true },
    '2048': { guide: true, reset: false, seedSharing: false, playSeed: false, hints: 'none', milestones: true, packs: false, readerMode: true, leaderboards: true, dailyChallenges: true },
    zip: { guide: true, reset: true, seedSharing: true, playSeed: true, hints: 'next-step', milestones: false, packs: false, readerMode: true, leaderboards: true, dailyChallenges: true },
    minesweeper: { guide: true, reset: false, seedSharing: true, playSeed: true, hints: 'none', milestones: false, packs: false, readerMode: true, leaderboards: true, dailyChallenges: true },
    sokoban: { guide: true, reset: true, seedSharing: true, playSeed: true, hints: 'none', milestones: false, packs: false, readerMode: true, leaderboards: true, dailyChallenges: true },
    'tap-three': { guide: true, reset: false, seedSharing: false, playSeed: false, hints: 'none', milestones: false, packs: false, readerMode: false, leaderboards: false, dailyChallenges: false },
  }
  for (const entry of entries) {
    const manifest = entry.manifest
    assert.deepEqual(manifest.capabilities.optional, expected[manifest.id])
    assert.deepEqual(manifest.capabilities.mandatory, {
      pauseResume: true, testCompletion: true, saveRestore: true,
      completionReporting: true, theme: true, sharedControls: true,
    })
    assert.equal(manifest.standardControls.autoSolve, true)
    assert.equal(manifest.standardControls.pauseResume, true)
    assert.equal(manifest.standardControls.reset, expected[manifest.id].reset)
    assert.equal(manifest.standardControls.share, expected[manifest.id].seedSharing)
  }
})

test('duplicate identifiers and orders are rejected', () => {
  rejection(() => validateCartridgeRegistry([entries[0], clone(entries[0])]), /duplicate cartridge/)
  const duplicateOrder = clone(entries[1])
  duplicateOrder.manifest.order = entries[0].manifest.order
  rejection(() => validateCartridgeRegistry([entries[0], duplicateOrder]), /duplicate cartridge order/)
  const duplicateTheme = clone(entries[1])
  duplicateTheme.manifest.theme.className = entries[0].manifest.theme.className
  rejection(() => validateCartridgeRegistry([entries[0], duplicateTheme]), /duplicate cartridge theme/)
  const wrongPackage = clone(entries[0])
  wrongPackage.packageDirectory = 'packages/game-zip'
  rejection(() => validateCartridgeRegistry([wrongPackage]), /belongs to package/)
})

test('mandatory capabilities and capability-dependent declarations cannot be omitted or contradicted', () => {
  const noPause = clone(entries[0])
  ;(noPause.manifest.capabilities.mandatory as { pauseResume: boolean }).pauseResume = false
  rejection(() => validateCartridgeManifest(noPause.manifest, noPause.locales), /pauseResume/)

  const unknownCapability = clone(entries[0])
  ;(unknownCapability.manifest.capabilities.optional as Record<string, unknown>).toolbar = true
  rejection(() => validateCartridgeManifest(unknownCapability.manifest, unknownCapability.locales), /Unrecognized key|toolbar/)

  const resetMismatch = clone(entries[0])
  resetMismatch.manifest.standardControls.reset = false
  rejection(() => validateCartridgeManifest(resetMismatch.manifest, resetMismatch.locales), /reset control/)

  const seedMode = clone(entries[0])
  seedMode.manifest.runtime.modes = seedMode.manifest.runtime.modes.filter(mode => mode !== 'seed-review')
  rejection(() => validateCartridgeManifest(seedMode.manifest, seedMode.locales), /seed-review/)

  // Internal level preparation is independent of user-facing Play Seed and Share.
  const internalPrepare = clone(entries.find(entry => entry.manifest.id === '2048')!)
  assert.equal(internalPrepare.manifest.capabilities.optional.playSeed, false)
  assert.equal(internalPrepare.manifest.capabilities.optional.seedSharing, false)
  assert.ok(internalPrepare.manifest.runtime.modes.includes('seed-review'))
  assert.doesNotThrow(() => validateCartridgeManifest(internalPrepare.manifest, internalPrepare.locales))

  const missingAction = clone(entries[0])
  missingAction.manifest.menuActions = missingAction.manifest.menuActions.filter(action => action.id !== 'play-seed')
  rejection(() => validateCartridgeManifest(missingAction.manifest, missingAction.locales), /play-seed menu action/)
})

test('platform hint panels advance the runtime contract without changing manifest or package formats', () => {
  for (const entry of entries) {
    assert.equal(entry.manifest.schemaVersion, 3)
    assert.equal(entry.manifest.runtime.contractVersion, 3)
    assert.deepEqual(entry.manifest.runtime.supportedContractVersions, [3])
    assert.equal(entry.manifest.runtime.packageFormatVersion, 1)
    assert.ok(entry.manifest.runtime.packageVersion >= 1)
  }
})

test('Quick Play requires the runtime preparation mode', () => {
  const entry = clone(entries.find(candidate => candidate.manifest.id === 'tap-three')!)
  entry.manifest.runtime.modes = entry.manifest.runtime.modes.filter(mode => mode !== 'seed-review')
  rejection(() => validateCartridgeManifest(entry.manifest, entry.locales, 'packages/game-tap-three'),
    /quick-play requires the seed-review runtime mode/)
})

test('How to Play content and its menu action are mandatory', () => {
  const noGuide = clone(entries[0])
  delete (noGuide.manifest as unknown as Record<string, unknown>).guide
  rejection(() => validateCartridgeManifest(noGuide.manifest, noGuide.locales), /guide/)

  const emptyGuide = clone(entries[0])
  emptyGuide.manifest.guide.sections = []
  rejection(() => validateCartridgeManifest(emptyGuide.manifest, emptyGuide.locales), /guide/)

  const noGuideAction = clone(entries[0])
  noGuideAction.manifest.menuActions = noGuideAction.manifest.menuActions
    .filter(action => action.id !== 'how-to-play')
  rejection(() => validateCartridgeManifest(noGuideAction.manifest, noGuideAction.locales),
    /how-to-play menu action/)

  const guideDisabled = clone(entries[0])
  guideDisabled.manifest.capabilities.optional.guide = false
  rejection(() => validateCartridgeManifest(guideDisabled.manifest, guideDisabled.locales),
    /How to Play is mandatory/)
})

test('written guide content is accepted without interactive demonstrations', () => {
  const written = clone(entries.find(entry => entry.manifest.id === '2048')!)
  for (const section of written.manifest.guide.sections) delete section.demo
  delete written.manifest.guide.demos
  written.manifest.runtime.modes = written.manifest.runtime.modes
    .filter(mode => mode !== 'guide-demo')

  assert.doesNotThrow(() => validateCartridgeManifest(written.manifest, written.locales))
  assert.equal(written.manifest.guide.sections.some(section => 'demo' in section), false)
  assert.equal(written.manifest.runtime.modes.includes('guide-demo'), false)
})

test('declared interactive demonstrations require the guide-demo runtime mode', () => {
  const missingMode = clone(entries.find(entry => entry.manifest.id === '2048')!)
  missingMode.manifest.runtime.modes = missingMode.manifest.runtime.modes
    .filter(mode => mode !== 'guide-demo')
  rejection(() => validateCartridgeManifest(missingMode.manifest, missingMode.locales), /guide-demo/)
})

test('guide demos, option schemas and localization keys are validated', () => {
  const missingGuideCopy = clone(entries[0])
  const guideTitle = missingGuideCopy.manifest.guide.sections[0]!.title
  delete missingGuideCopy.locales.nl[guideTitle.key]
  rejection(() => validateCartridgeManifest(missingGuideCopy.manifest, missingGuideCopy.locales), /no nl resource/)

  const unknownDemo = clone(entries[0])
  unknownDemo.manifest.guide!.sections[0].demo = 'missing'
  rejection(() => validateCartridgeManifest(unknownDemo.manifest, unknownDemo.locales), /undeclared demo/)

  const unusedDemo = clone(entries[0])
  unusedDemo.manifest.guide!.demos = [...(unusedDemo.manifest.guide!.demos ?? []), 'unused']
  rejection(() => validateCartridgeManifest(unusedDemo.manifest, unusedDemo.locales), /unused demo/)

  const duplicateOption = clone(entries[0])
  duplicateOption.manifest.options.quickPlay.fields.push(clone(duplicateOption.manifest.options.quickPlay.fields[0]))
  rejection(() => validateCartridgeManifest(duplicateOption.manifest, duplicateOption.locales), /duplicate Quick Play option/)

  const badDefault = clone(entries[0])
  badDefault.manifest.options.quickPlay.defaults = { size: 999 }
  rejection(() => validateCartridgeManifest(badDefault.manifest, badDefault.locales), /not a choice/)

  const selfDependency = clone(entries[0])
  ;(selfDependency.manifest.options.quickPlay.fields[0]!.choices[0] as {
    requires?: Record<string, (string | number | boolean)[]>
  }).requires = { size: [9] }
  rejection(() => validateCartridgeManifest(selfDependency.manifest, selfDependency.locales), /cannot require itself/)

  const unknownDependency = clone(entries[0])
  const unknownDifficulty = unknownDependency.manifest.options.quickPlay.fields
    .find(field => field.key === 'difficulty')!
  const unknownHard = unknownDifficulty.choices.find(choice => choice.value === 'Hard')!
  ;(unknownHard as { requires?: Record<string, (string | number | boolean)[]> }).requires = { board: [9] }
  rejection(() => validateCartridgeManifest(unknownDependency.manifest, unknownDependency.locales), /undeclared option/)

  const invalidDependency = clone(entries[0])
  const invalidDifficulty = invalidDependency.manifest.options.quickPlay.fields
    .find(field => field.key === 'difficulty')!
  const invalidHard = invalidDifficulty.choices.find(choice => choice.value === 'Hard')!
  ;(invalidHard as { requires?: Record<string, (string | number | boolean)[]> }).requires = { size: [12] }
  rejection(() => validateCartridgeManifest(invalidDependency.manifest, invalidDependency.locales), /invalid value/)

  const circular = clone(entries[0])
  const circularSize = circular.manifest.options.quickPlay.fields
    .find(field => field.key === 'size')!
  ;(circularSize.choices.find(choice => choice.value === 9) as {
    requires?: Record<string, (string | number | boolean)[]>
  }).requires = { difficulty: ['Hard'] }
  rejection(() => validateCartridgeManifest(circular.manifest, circular.locales), /must not be circular/)

  const unsatisfiable = clone(entries[0])
  const label = { source: 'platform' as const, key: 'Variation' }
  unsatisfiable.manifest.options.quickPlay.fields.push(
    { key: 'a', label, choices: [{ value: 'a1' }, { value: 'a2' }] },
    { key: 'b', label, choices: [
      { value: 'b1', requires: { a: ['a1'] } }, { value: 'b2', requires: { a: ['a2'] } },
    ] },
    { key: 'c', label, choices: [
      { value: 'c1', requires: { b: ['b1'], a: ['a2'] } }, { value: 'c2' },
    ] },
  )
  rejection(() => validateCartridgeManifest(unsatisfiable.manifest, unsatisfiable.locales), /cannot satisfy its dependencies/)

  const rawKey = clone(entries.find(entry => entry.manifest.id === 'nonograms')!)
  delete rawKey.locales.nl[rawKey.manifest.description.key]
  rejection(() => validateCartridgeManifest(rawKey.manifest, rawKey.locales), /no nl resource/)
})

test('beta content and conditional fields are optional, generic and validated', () => {
  const nonograms = entries.find(entry => entry.manifest.id === 'nonograms')!
  assert.deepEqual(nonograms.manifest.betaPacks, ['nonograms-color-aviary'])
  assert.equal(nonograms.manifest.beta, undefined, 'a stable game keeps beta content scoped')
  const variation = nonograms.manifest.options.quickPlay.fields.find(field => field.key === 'variation')!
  assert.deepEqual(variation.choices.map(choice => [choice.value, choice.beta ?? false]),
    [['classic', false], ['color', true]])
  const size = nonograms.manifest.options.quickPlay.fields.find(field => field.key === 'size')!
  assert.deepEqual(size.requires, { variation: ['color'] })
  assert.doesNotThrow(() => validateCartridgeManifest(nonograms.manifest, nonograms.locales))
  // Games that do not use the extensions are unchanged.
  const sudoku = entries.find(entry => entry.manifest.id === 'sudoku')!
  assert.equal(sudoku.manifest.betaPacks, undefined)
  assert.equal(sudoku.manifest.options.quickPlay.fields.some(field => field.requires || field.choices.some(choice => choice.beta)),
    false)

  const duplicatePacks = clone(nonograms)
  duplicatePacks.manifest.betaPacks = ['nonograms-color-aviary', 'nonograms-color-aviary']
  rejection(() => validateCartridgeManifest(duplicatePacks.manifest, duplicatePacks.locales), /beta pack IDs must be unique/)

  const noPacks = clone(entries.find(entry => entry.manifest.id === '2048')!)
  ;(noPacks.manifest as unknown as Record<string, unknown>).betaPacks = ['some-beta-pack']
  rejection(() => validateCartridgeManifest(noPacks.manifest, noPacks.locales), /betaPacks requires the packs capability/)

  const invalidPackId = clone(nonograms)
  invalidPackId.manifest.betaPacks = ['Not A Pack']
  rejection(() => validateCartridgeManifest(invalidPackId.manifest, invalidPackId.locales), /betaPacks|Invalid string/)

  const unknownCondition = clone(nonograms)
  unknownCondition.manifest.options.quickPlay.fields.find(field => field.key === 'size')!.requires = { board: ['color'] }
  rejection(() => validateCartridgeManifest(unknownCondition.manifest, unknownCondition.locales), /undeclared option/)

  const invalidCondition = clone(nonograms)
  invalidCondition.manifest.options.quickPlay.fields.find(field => field.key === 'size')!.requires = { variation: ['sepia'] }
  rejection(() => validateCartridgeManifest(invalidCondition.manifest, invalidCondition.locales), /invalid value/)

  const selfCondition = clone(nonograms)
  selfCondition.manifest.options.quickPlay.fields.find(field => field.key === 'size')!.requires = { size: [5] }
  rejection(() => validateCartridgeManifest(selfCondition.manifest, selfCondition.locales), /cannot require itself/)

  const badBeta = clone(nonograms)
  ;(badBeta.manifest.options.quickPlay.fields.find(field => field.key === 'variation')!
    .choices.find(choice => choice.value === 'color') as { beta?: unknown }).beta = 'yes'
  rejection(() => validateCartridgeManifest(badBeta.manifest, badBeta.locales), /beta|Invalid input|manifest/)
})

test('manifest file references cannot escape their own cartridge package', () => {
  const tapThree = entries.find(entry => entry.manifest.id === 'tap-three')!
  const foreignEntry = clone(tapThree)
  foreignEntry.manifest.runtime.entry = 'packages/sudoku/runtime/entry.tsx'
  rejection(() => validateCartridgeManifest(foreignEntry.manifest, foreignEntry.locales), /foreign_package_path|package/)

  const foreignStyle = clone(tapThree)
  foreignStyle.manifest.runtime.styles[0] = 'packages/sudoku/runtime/sudoku.css'
  rejection(() => validateCartridgeManifest(foreignStyle.manifest, foreignStyle.locales), /foreign_package_path|package/)

  const foreignWorker = clone(tapThree)
  foreignWorker.manifest.runtime.workers = [{ name: 'worker', path: 'packages/sudoku/runtime/worker.ts' }]
  rejection(() => validateCartridgeManifest(foreignWorker.manifest, foreignWorker.locales), /foreign_package_path|package/)

  const foreignResource = clone(tapThree)
  foreignResource.manifest.runtime.resources = [{
    key: 'asset', path: 'packages/sudoku/runtime/asset.svg',
  }]
  rejection(() => validateCartridgeManifest(foreignResource.manifest, foreignResource.locales), /foreign_package_path|package/)

  const traversal = clone(tapThree)
  traversal.manifest.runtime.entry = 'packages/game-tap-three/../../sudoku/runtime/entry.tsx'
  rejection(() => validateCartridgeManifest(traversal.manifest, traversal.locales), /path_traversal|traverse/)

  const foreignArt = clone(tapThree)
  foreignArt.manifest.artwork.cardArt = 'packages/game-zip/art/card.svg'
  rejection(() => validateCartridgeManifest(foreignArt.manifest, foreignArt.locales, 'packages/game-tap-three'),
    /foreign_package_path|package/)

  const platformArt = clone(tapThree)
  platformArt.manifest.artwork.cardArt = 'apps/web/src/art/game-menu/library-cards/sudoku-card-art.svg'
  rejection(() => validateCartridgeManifest(platformArt.manifest, platformArt.locales),
    /foreign_package_path|inside the cartridge package/)
})

test('test-only games declare the optional availability flag', () => {
  const tapThree = entries.find(entry => entry.manifest.id === 'tap-three')!
  assert.equal(tapThree.manifest.testOnly, true)
  const invalid = clone(tapThree)
  ;(invalid.manifest as unknown as Record<string, unknown>).testOnly = 'yes'
  rejection(() => validateCartridgeManifest(invalid.manifest, invalid.locales), /testOnly|Invalid input|manifest/)
})

test('theme tokens reject markup, URLs and arbitrary CSS', () => {
  for (const value of ['url(https://example.com/x)', 'red; background: black', '<script>']) {
    const invalid = clone(entries[0])
    invalid.manifest.theme.palette.light.surface = value
    rejection(() => validateCartridgeManifest(invalid.manifest, invalid.locales), /Theme token|manifest/)
  }
})

test('incompatible manifest, runtime and package versions fail closed', () => {
  rejection(() => validateCartridgeRegistry(entries, { supportedRuntimeContractVersions: [1] }), /runtime contract version/)
  rejection(() => validateCartridgeRegistry(entries, { supportedRuntimeContractVersions: [2] }), /runtime contract version/)
  assert.doesNotThrow(() => validateCartridgeRegistry(entries, { supportedRuntimeContractVersions: [3] }))
  assert.doesNotThrow(() => validateCartridgeRegistry(entries, { supportedRuntimeContractVersions: [2, 3] }))
  rejection(() => validateCartridgeRegistry(entries, { manifestVersion: 99 }), /manifest version/)
  rejection(() => validateCartridgeRegistry(entries, { packageFormatVersion: 99 }), /package format version/)
})

test('asset and runtime paths stay inside the repository and are declared uniquely', () => {
  const duplicateResource = clone(entries.find(entry => entry.manifest.id === 'sokoban')!)
  duplicateResource.manifest.runtime.resources.push(clone(duplicateResource.manifest.runtime.resources[0]))
  rejection(() => validateCartridgeManifest(duplicateResource.manifest, duplicateResource.locales), /duplicate runtime resource/)

  const duplicateWorker = clone(entries[0])
  duplicateWorker.manifest.runtime.workers.push(clone(duplicateWorker.manifest.runtime.workers[0]))
  rejection(() => validateCartridgeManifest(duplicateWorker.manifest, duplicateWorker.locales), /duplicate runtime worker/)

  const outside = clone(entries[0])
  outside.manifest.artwork.cardArt = '../secret.png'
  rejection(() => validateCartridgeManifest(outside.manifest, outside.locales), /artwork.cardArt|Invalid string/)
})
