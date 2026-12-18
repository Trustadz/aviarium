import assert from 'node:assert/strict'
import test from 'node:test'
import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import type { GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import { validateCartridgeAdapters } from '../../../packages/cartridge-sdk/src/validation.js'
import { builtInWebGameDefinitions, webGameDefinitions } from './game-definitions.js'

test('browser definitions follow the generated manifest registry and matching metadata', () => {
  const entries = generatedCartridges as unknown as GeneratedCartridge[]
  assert.deepEqual([...webGameDefinitions.keys()], entries.map(entry => entry.manifest.id))
  assert.doesNotThrow(() => validateCartridgeAdapters(entries, new Map(builtInWebGameDefinitions.map(definition => [
    definition.id, {
      id: definition.id, title: definition.meta.title, description: definition.meta.description,
      eReader: definition.meta.eReader, input: definition.meta.input, beta: definition.meta.beta,
      contractVersion: definition.contractVersion,
    },
  ]))))
})
