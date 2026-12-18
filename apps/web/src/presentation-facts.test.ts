import assert from 'node:assert/strict'
import test from 'node:test'
import type { PresentationFactDeclaration } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { PresentationFacts } from '../../../packages/game-sdk/src/presentation.js'
import type { Translate } from './i18n.js'
import { presentationFactTexts } from './presentation-facts.js'

const declarations: PresentationFactDeclaration[] = [
  { key: 'moves', label: { source: 'platform', key: 'Moves' }, format: 'number' },
  { key: 'width', label: { source: 'game', key: 'Width' }, format: 'number' },
  { key: 'elapsed', label: { source: 'game', key: 'Elapsed' }, format: 'time' },
  { key: 'missingLabel', label: { source: 'game', key: 'Missing label' }, format: 'text' },
]
const locales = {
  en: { Width: 'Width', Elapsed: 'Elapsed' },
  nl: { Width: 'Breedte', Elapsed: 'Tijd' },
}
const t = ((key: string) => key === 'Moves' ? 'Bewegingen' : key) as Translate
const facts: PresentationFacts = {
  version: 1,
  facts: [
    { key: 'moves', value: 12, format: 'number' },
    { key: 'width', value: 6 },
    { key: 'elapsed', value: 65_000, format: 'time' },
    { key: 'undeclared', value: 'ignored' },
    { key: 'missingLabel', value: 'ignored too' },
  ],
}

test('presentation facts resolve declared labels and values in the player locale', () => {
  assert.deepEqual(presentationFactTexts(facts, declarations, locales, 'nl', 'en', t),
    ['Bewegingen: 12', 'Breedte: 6', 'Tijd: 1:05'])
})

test('presentation facts fall back to the default locale and omit unknown keys', () => {
  assert.deepEqual(presentationFactTexts(facts, declarations, { en: locales.en }, 'nl', 'en', t),
    ['Bewegingen: 12', 'Width: 6', 'Elapsed: 1:05'])
  assert.deepEqual(presentationFactTexts(facts, undefined, locales, 'nl', 'en', t), [])
  assert.deepEqual(presentationFactTexts(undefined, declarations, locales, 'nl', 'en', t), [])
  assert.deepEqual(presentationFactTexts({ version: 1, facts: [{ key: 'undeclared', value: true }] },
    declarations, locales, 'nl', 'en', t), [])
})
