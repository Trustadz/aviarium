import { gameSettingsKey, type GameSettings } from '../../../packages/game-sdk/src/preferences.js'
import type { PlayOptions } from '../../../packages/game-sdk/src/progress.js'
import type { GamePlayOption } from './game.js'
import type { ProfilePreferences } from './storage.js'

/** Resolve the personal gameplay settings for one game. New namespaced values win. */
export function resolveGamePlayOptions(
  gameId: string, options: readonly GamePlayOption[], preferences: ProfilePreferences,
): PlayOptions {
  const namespaced = preferences.gameSettings?.[gameId]
  return Object.fromEntries(options.map(option => {
    const saved = namespaced?.[option.key]
    // Preserve preferences written by the pre-settings Quick Play surfaces.
    const legacy = preferences[option.key]
    const value = typeof saved === 'boolean' ? saved
      : typeof legacy === 'boolean' ? legacy : option.default
    return [option.key, value]
  }))
}

/** The patch that changes one per-game setting without touching other games. */
export function updateGameSetting(
  preferences: ProfilePreferences, gameId: string, key: string, value: boolean,
): Partial<ProfilePreferences> {
  const current = preferences.gameSettings ?? {}
  const settings: GameSettings = {
    ...current,
    [gameId]: { ...(current[gameId] ?? {}), [key]: value },
  }
  return { [gameSettingsKey]: settings }
}

/** Merge an attempt's captured settings over the player's current settings. */
export function resolveAttemptGamePlayOptions(
  gameId: string, options: readonly GamePlayOption[], preferences: ProfilePreferences, saved?: PlayOptions,
): PlayOptions {
  return { ...resolveGamePlayOptions(gameId, options, preferences), ...(saved ?? {}) }
}

/** Keep only game-owned preferences; never expose unrelated profile or platform settings. */
export function restrictGamePreferences(
  preferences: ProfilePreferences, preferenceKeys: readonly string[] | undefined,
): ProfilePreferences {
  return Object.fromEntries((preferenceKeys ?? []).filter(key => preferences[key] !== undefined)
    .map(key => [key, preferences[key]]))
}
