import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInPacks } from './built-in-packs.js'
import { aidsFor, packRulesFor } from '../runtime/helpers.js'

test('a pack puzzle restriction overrides captured gameplay preferences', () => {
  const pack = builtInPacks.find(item => item.id === 'budgies' && item.revision === 2)
  assert.ok(pack)
  const stop = pack.data.chapters[0].puzzles.findIndex(puzzle => puzzle.title === 'Seed Tray') + 1
  assert.ok(stop > 0)
  const init = { pack } as never
  const level = { pack: { id: 'budgies', revision: 2, stop } } as never
  const preferences = { hints: true, autoNotes: true, mistakes: true, timer: true,
    autoNoteDeletion: true, favorite: false }
  assert.equal(packRulesFor(init, level)?.hints, false)
  assert.equal(aidsFor(init, preferences, level).hints, false)
  assert.equal(aidsFor(init, preferences, level).autoNotes, true)
})
