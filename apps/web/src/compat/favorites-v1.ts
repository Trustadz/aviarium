import { favoriteGamesKey } from '../../../../packages/game-sdk/src/preferences.js'

/**
 * One-time compatibility for favourites that used to live in game-owned
 * preference keys. The platform now owns favourites; games no longer declare
 * these keys. The map exists only to move existing local/server data.
 */
export const legacyFavoriteKeys: Readonly<Record<string, string>> = {
  sudoku: 'favorite',
  '2048': 'favorite2048',
  nonograms: 'favoriteNonograms',
  zip: 'favoriteZip',
  minesweeper: 'favoriteMinesweeper',
  sokoban: 'favoriteSokoban',
}

/** Move legacy game-owned favourite booleans into the platform favourite list. */
export function migrateLegacyFavoritePreferences(input: Record<string, unknown>) {
  const current = Array.isArray(input[favoriteGamesKey])
    ? input[favoriteGamesKey].filter((id): id is string => typeof id === 'string') : []
  const favorites = new Set(current)
  const data = { ...input }
  let changed = false
  for (const [gameId, key] of Object.entries(legacyFavoriteKeys)) {
    if (!Object.hasOwn(data, key)) continue
    changed = true
    if (data[key] === true) favorites.add(gameId)
    else if (data[key] === false) favorites.delete(gameId)
    delete data[key]
  }
  if (changed) data[favoriteGamesKey] = [...favorites]
  return { data, changed }
}

/** Convert legacy pending toggles to the platform-owned full favourite patch. */
export function migrateLegacyFavoritePending(
  pending: Record<string, unknown>, migratedData: Record<string, unknown>,
) {
  const legacy = Object.values(legacyFavoriteKeys).some(key => Object.hasOwn(pending, key))
  if (!legacy) return pending
  const next = { ...pending }
  for (const key of Object.values(legacyFavoriteKeys)) delete next[key]
  next[favoriteGamesKey] = Array.isArray(migratedData[favoriteGamesKey]) ? migratedData[favoriteGamesKey] : []
  return next
}
