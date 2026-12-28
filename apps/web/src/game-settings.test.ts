import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveAttemptGamePlayOptions, resolveGamePlayOptions, restrictGamePreferences, updateGameSetting } from './game-settings.js'
import type { GamePlayOption } from './game.js'

const options: readonly GamePlayOption[] = [
  { key: 'hints', label: 'Hint', default: true },
  { key: 'timer', label: 'Show timer', default: true },
  { key: 'autoNotes', label: 'Auto notes', default: false },
]

test('per-game settings resolve namespaced values before legacy flat preferences', () => {
  assert.deepEqual(resolveGamePlayOptions('sudoku', options, {}),
    { hints: true, timer: true, autoNotes: false })
  assert.deepEqual(resolveGamePlayOptions('sudoku', options, { hints: false, timer: true }),
    { hints: false, timer: true, autoNotes: false })
  assert.deepEqual(resolveGamePlayOptions('sudoku', options, {
    hints: false, timer: true, autoNotes: true,
    gameSettings: { sudoku: { hints: true, timer: false } },
  }), { hints: true, timer: false, autoNotes: true })
  assert.deepEqual(resolveGamePlayOptions('sokoban', options, {
    gameSettings: { sudoku: { hints: false } },
  }), { hints: true, timer: true, autoNotes: false })
})

test('an existing attempt keeps its captured settings while a historical save falls back', () => {
  assert.deepEqual(resolveAttemptGamePlayOptions('sudoku', options, { hints: false, timer: true },
    { hints: true, autoNotes: true }), { hints: true, timer: true, autoNotes: true })
  assert.deepEqual(resolveAttemptGamePlayOptions('sudoku', options, { hints: false, timer: true }),
    { hints: false, timer: true, autoNotes: false })
  // Legacy saved options are not constrained to the currently declared settings.
  assert.deepEqual(resolveAttemptGamePlayOptions('sudoku', options, {}, { legacy: 'saved' }),
    { hints: true, timer: true, autoNotes: false, legacy: 'saved' })
})

test('changing one game setting preserves other games and keys', () => {
  const current = {
    gameSettings: { sudoku: { hints: false, timer: true }, zip: { zipHints: false } },
  }
  assert.deepEqual(updateGameSetting(current, 'sudoku', 'timer', false), {
    gameSettings: { sudoku: { hints: false, timer: false }, zip: { zipHints: false } },
  })
})

test('runtime preferences contain only the active game settings', () => {
  const profile = {
    locale: 'nl' as const, favoriteGames: ['sudoku'], hints: false, timer: true,
    gameSettings: { sudoku: { hints: false } }, showBetaGames: true,
  }
  assert.deepEqual(restrictGamePreferences(profile, ['hints', 'timer']), { hints: false, timer: true })
  assert.deepEqual(restrictGamePreferences(profile, undefined), {})
})
