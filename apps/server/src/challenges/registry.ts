import type { GameRegistry } from '../../../../packages/game-sdk/src/game.js'
import { gameRegistry } from '../game-registry.js'
import { challengeGameFromDefinition, type ChallengeSeedPool } from './definition.js'
import type { ChallengeGameRuntime } from './types.js'

/**
 * Challenge-capable games are derived from the same GameRegistry as packs,
 * leaderboards and saves. Adding a game with `generation` and `leaderboard`
 * makes it eligible for daily challenges without editing challenge code.
 *
 * Beta games are withheld from production selection and scheduling. Test mode
 * includes them because that is where beta games are exercised.
 */
export function challengeGamesFromRegistry(registry: GameRegistry,
  includeBeta = false, seedPool?: ChallengeSeedPool): readonly ChallengeGameRuntime[] {
  return registry.challengeCapable().flatMap(({ definition }) => {
    if (definition.meta.beta && !includeBeta) return []
    const game = challengeGameFromDefinition(definition, seedPool)
    return game ? [game] : []
  })
}

export const challengeGames = challengeGamesFromRegistry(gameRegistry)
