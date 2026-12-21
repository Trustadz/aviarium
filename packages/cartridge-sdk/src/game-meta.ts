import type { GameScoring } from '../../game-sdk/src/game.js'

/** Platform-side copy of the game definition data the browser needs without executing game code. */
export interface GeneratedGameMetadata {
  scoring: GameScoring
  generation?: {
    version: number
    /** The game exposes the platform rated seed pool. */
    pool: boolean
  }
}
