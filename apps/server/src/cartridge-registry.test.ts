import assert from 'node:assert/strict'
import test from 'node:test'
import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import type { GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import { validateCartridgeAdapters } from '../../../packages/cartridge-sdk/src/validation.js'
import { allGameDefinitions, builtInGameDefinitions, gameRegistry } from './game-registry.js'
import { testEnvironment } from './config.js'

test('pack capability and executable pack registration stay in step', () => {
  const entries = generatedCartridges as unknown as GeneratedCartridge[]
  const adapters = new Map(allGameDefinitions.map(definition => [definition.id, {
    id: definition.id, title: definition.meta.title, description: definition.meta.description,
    eReader: definition.meta.eReader, input: definition.meta.input, beta: definition.meta.beta,
    packs: Boolean(definition.packs), contractVersion: definition.contractVersion,
  }]))
  const tapThree = adapters.get('tap-three')!
  assert.equal(tapThree.packs, false)
  adapters.set('tap-three', { ...tapThree, packs: true })
  assert.throws(() => validateCartridgeAdapters(entries, adapters), /pack support differs/)
})

test('server definitions follow the generated manifest registry and matching metadata', () => {
  const entries = generatedCartridges as unknown as GeneratedCartridge[]
  const exposed = entries.filter(entry => !entry.manifest.testOnly || testEnvironment)
    .map(entry => entry.manifest.id)
  assert.deepEqual(allGameDefinitions.map(definition => definition.id), entries.map(entry => entry.manifest.id))
  assert.deepEqual(builtInGameDefinitions.map(definition => definition.id), exposed)
  assert.deepEqual(gameRegistry.all().map(registered => registered.definition.id), exposed)
  assert.doesNotThrow(() => validateCartridgeAdapters(entries, new Map(allGameDefinitions.map(definition => [
    definition.id, {
      id: definition.id, title: definition.meta.title, description: definition.meta.description,
      eReader: definition.meta.eReader, input: definition.meta.input, beta: definition.meta.beta,
      packs: Boolean(definition.packs),
      contractVersion: definition.contractVersion,
    },
  ]))))
})
