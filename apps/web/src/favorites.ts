import { favoriteGamesKey } from '../../../packages/game-sdk/src/preferences.js'
import type { ProfilePreferences } from './storage.js'

export function favoriteGameIds(preferences: ProfilePreferences | undefined): string[] {
  const value = preferences?.[favoriteGamesKey]
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
}

export function isFavoriteGame(preferences: ProfilePreferences | undefined, gameId: string): boolean {
  return favoriteGameIds(preferences).includes(gameId)
}

export function toggleFavoriteGame(
  preferences: ProfilePreferences | undefined, gameId: string,
): Partial<ProfilePreferences> {
  const current = favoriteGameIds(preferences)
  const next = current.includes(gameId) ? current.filter(id => id !== gameId) : [...current, gameId]
  return { [favoriteGamesKey]: next }
}
