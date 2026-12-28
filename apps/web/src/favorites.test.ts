import assert from 'node:assert/strict'
import test from 'node:test'
import { favoriteGameIds, isFavoriteGame, toggleFavoriteGame } from './favorites.js'
import { migrateLegacyFavoritePending, migrateLegacyFavoritePreferences } from './compat/favorites-v1.js'

test('favourites are platform-owned and independent of game preference keys', () => {
  const preferences = { favoriteGames: ['sudoku', 'zip'] }
  assert.deepEqual(favoriteGameIds(preferences), ['sudoku', 'zip'])
  assert.equal(isFavoriteGame(preferences, 'zip'), true)
  assert.deepEqual(toggleFavoriteGame(preferences, 'sudoku'), { favoriteGames: ['zip'] })
  assert.deepEqual(toggleFavoriteGame(preferences, '2048'), { favoriteGames: ['sudoku', 'zip', '2048'] })
  assert.equal(isFavoriteGame({ favorite: true }, 'sudoku'), false)
})

test('legacy game favourite keys migrate to the platform list once', () => {
  const migrated = migrateLegacyFavoritePreferences({
    favorite: true, favorite2048: false, favoriteSokoban: true, hints: true,
  })
  assert.equal(migrated.changed, true)
  assert.deepEqual(migrated.data, { hints: true, favoriteGames: ['sudoku', 'sokoban'] })
  assert.equal(Object.hasOwn(migrated.data, 'favorite'), false)
  assert.deepEqual(migrateLegacyFavoritePreferences({ favoriteGames: ['zip'], hints: true }), {
    data: { favoriteGames: ['zip'], hints: true }, changed: false,
  })
  const migratedPending = migrateLegacyFavoritePending({ favorite: true, hints: false },
    { favoriteGames: ['sudoku'] })
  assert.deepEqual(migratedPending, { hints: false, favoriteGames: ['sudoku'] })
})
