import assert from 'node:assert/strict'
import test from 'node:test'
import { gameErrorMessage } from './i18n.js'

function withDocumentLanguage(language: string, run: () => void) {
  const previous = globalThis.document
  ;(globalThis as unknown as { document: unknown }).document = { documentElement: { lang: language } }
  try { run() } finally {
    if (previous === undefined) delete (globalThis as unknown as { document?: unknown }).document
    else (globalThis as unknown as { document: unknown }).document = previous
  }
}

test('game-owned API errors resolve through the game dictionary', () => {
  withDocumentLanguage('nl', () => {
    assert.equal(gameErrorMessage('nonograms', 'saved_solution_invalid'),
      'Dit opgeslagen spel bevat geen geldige oplossing.')
    assert.equal(gameErrorMessage('zip', 'zip_path_incomplete'),
      'Vul elk vakje en eindig op het laatste nummer.')
    assert.equal(gameErrorMessage('tap-three', 'tap_three_incomplete'),
      'Deze Drie Tikken-ronde is voltooid, maar het aantal tikken is niet drie.')
  })
  withDocumentLanguage('en', () => {
    assert.equal(gameErrorMessage('zip', 'zip_path_incomplete'),
      'Fill every square and finish on the last number.')
  })
})

test('an unknown game error has no game dictionary text', () => {
  assert.equal(gameErrorMessage('zip', 'unknown_game_rule'), undefined)
  assert.equal(gameErrorMessage('not-a-game', 'saved_solution_invalid'), undefined)
})
