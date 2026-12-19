import assert from 'node:assert/strict'
import test from 'node:test'
import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import type { GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import { validateCartridgeAdapters } from '../../../packages/cartridge-sdk/src/validation.js'
import { browserAdapterMetadata, webGameDefinitions } from './game-definitions.js'

test('browser definitions cover the non-runtime games and metadata matches every manifest', () => {
  const entries = generatedCartridges as unknown as GeneratedCartridge[]
  const expected = entries.filter(entry => !entry.manifest.runtime.entry.startsWith('packages/'))
    .map(entry => entry.manifest.id)
  assert.deepEqual([...webGameDefinitions.keys()], expected)
  assert.doesNotThrow(() => validateCartridgeAdapters(entries, browserAdapterMetadata))
})
