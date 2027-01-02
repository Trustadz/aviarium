import type { GameRegistry } from '../../../packages/game-sdk/src/game.js'
import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import type { GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import { gameRegistry } from './game-registry.js'
import { serverGameFromDefinition } from './server-game-adapter.js'

/** The manifest's seed-sharing capability governs user-facing seed surfaces. */
const entries: readonly GeneratedCartridge[] = generatedCartridges
const seedSharingByGame = new Map<string, boolean>(entries.map(entry =>
  [entry.manifest.id, entry.manifest.capabilities.optional.seedSharing]))

export function createServerGames(registry: GameRegistry = gameRegistry) {
  return new Map(registry.all().map(({ definition }) => [
    definition.id, serverGameFromDefinition(definition, {
      seedSharing: seedSharingByGame.get(definition.id) ?? true,
    }),
  ]))
}
