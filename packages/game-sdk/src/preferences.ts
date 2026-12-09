import { z } from 'zod'

/**
 * Account preferences owned by the platform rather than by one game.
 *
 * Keep the key here so the web and the server agree on the stored shape. A
 * game-owned preference belongs in that game's definition instead.
 */
export const showBetaGamesKey = 'showBetaGames' as const

export const platformPreferences = z.object({
  [showBetaGamesKey]: z.boolean(),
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
