import assert from 'node:assert/strict'
import test from 'node:test'
import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import type { GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import { validateCartridgeAdapters } from '../../../packages/cartridge-sdk/src/validation.js'
import { builtInGameDefinitions, gameRegistry } from './game-registry.js'

test('server definitions follow the generated manifest registry and matching metadata', () => {
  const entries = generatedCartridges as unknown as GeneratedCartridge[]
  assert.deepEqual(builtInGameDefinitions.map(definition => definition.id), entries.map(entry => entry.manifest.id))
  assert.deepEqual(gameRegistry.all().map(registered => registered.definition.id), entries.map(entry => entry.manifest.id))
  assert.doesNotThrow(() => validateCartridgeAdapters(entries, new Map(builtInGameDefinitions.map(definition => [
    definition.id, {
      id: definition.id, title: definition.meta.title, description: definition.meta.description,
      eReader: definition.meta.eReader, input: definition.meta.input, beta: definition.meta.beta,
      contractVersion: definition.contractVersion,
    },
  ]))))
})
