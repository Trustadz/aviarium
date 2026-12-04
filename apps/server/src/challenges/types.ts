import type { ChallengeGameDefinition, ChallengeOptionValue } from '../../../../packages/game-sdk/src/challenges.js'

/** A challenge-capable game plus its stable registry id. */
export interface ChallengeGameRuntime extends ChallengeGameDefinition {
  id: string
  /** True when the game's generation schema accepts the resolved options. */
  validateOptions(options: Readonly<Record<string, ChallengeOptionValue>>): boolean
}
