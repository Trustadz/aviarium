import type { GameScoring } from '../../game-sdk/src/game.js'

/** Platform-side copy of the game definition data the browser needs without executing game code. */
export interface GeneratedGameMetadata {
  scoring: GameScoring
  /** The game-owned preference key that stores the Library favorite state. */
  favoriteKey?: string
  generation?: {
    version: number
    /** The game exposes the platform rated seed pool. */
    pool: boolean
    /** Ordered rating tiers when the game's generator exposes a measured pool. */
    tiers?: readonly string[]
  }
}
