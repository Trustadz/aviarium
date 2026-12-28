import assert from 'node:assert/strict'
import test from 'node:test'
import type { GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import { gameLocaleMessages, gameMessageId } from './game-localization.js'

test('game locale messages are scoped by cartridge and cannot overwrite another game', () => {
  const entries = [
    { manifest: { id: 'game-a' }, locales: { en: { 'Use the controls': 'A controls' }, nl: { 'Use the controls': 'A bediening' } } },
    { manifest: { id: 'game-b' }, locales: { en: { 'Use the controls': 'B controls' }, nl: { 'Use the controls': 'B bediening' } } },
  ] as unknown as GeneratedCartridge[]
  const english = gameLocaleMessages(entries, 'en')
  const dutch = gameLocaleMessages(entries, 'nl')
  assert.equal(english[gameMessageId('game-a', 'Use the controls')], 'A controls')
  assert.equal(english[gameMessageId('game-b', 'Use the controls')], 'B controls')
  assert.equal(dutch[gameMessageId('game-a', 'Use the controls')], 'A bediening')
  assert.equal(dutch[gameMessageId('game-b', 'Use the controls')], 'B bediening')
  assert.notEqual(gameMessageId('game-a', 'Use the controls'), gameMessageId('game-b', 'Use the controls'))
})
