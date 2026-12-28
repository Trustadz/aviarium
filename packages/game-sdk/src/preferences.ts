import { z } from 'zod'

/**
 * Account preferences owned by the platform rather than by one game.
 *
 * Keep the key here so the web and the server agree on the stored shape. A
 * game-owned preference belongs in that game's definition instead.
 */
export const showBetaGamesKey = 'showBetaGames' as const
export const gameSettingsKey = 'gameSettings' as const
export const favoriteGamesKey = 'favoriteGames' as const

/** Platform-owned Library favourites, stored as game ids. */
export const favoriteGamesSchema = z.array(z.string().min(1).max(64)).max(200)
  .refine(ids => new Set(ids).size === ids.length, 'favourite game ids must be unique')

/** Per-game personal gameplay settings, namespaced by game id and option key. */
export const gameSettingsSchema = z.record(
  z.string().min(1).max(64),
  z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/), z.boolean()),
)
export type GameSettings = z.infer<typeof gameSettingsSchema>

export const platformPreferences = z.object({
  [showBetaGamesKey]: z.boolean(),
  [gameSettingsKey]: gameSettingsSchema.optional(),
  [favoriteGamesKey]: favoriteGamesSchema.optional(),
})

/**
 * Beta games are opt-in in production and opt-out in test environments, where
 * they are exercised constantly. An explicit account choice always wins; a
 * missing or malformed value follows the environment default.
 */
export function betaGamesEnabled(preferences: Readonly<Record<string, unknown>> | undefined,
  testEnvironment = false): boolean {
  const choice = preferences?.[showBetaGamesKey]
  return typeof choice === 'boolean' ? choice : testEnvironment
}

/**
 * Filter games for a Library surface. The flag lives on each game, so several
 * games can be in beta at once without a shared list.
 */
export function visibleGames<T extends { beta?: boolean }>(games: readonly T[], enabled: boolean): T[] {
  return enabled ? [...games] : games.filter(game => !game.beta)
}
