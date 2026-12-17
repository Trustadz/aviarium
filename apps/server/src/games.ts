import type { GameRegistry } from '../../../packages/game-sdk/src/game.js'
import { gameRegistry } from './game-registry.js'
import { serverGameFromDefinition } from './server-game-adapter.js'

export function createServerGames(registry: GameRegistry = gameRegistry) {
  return new Map(registry.all().map(({ definition }) => [
    definition.id, serverGameFromDefinition(definition),
  ]))
}
