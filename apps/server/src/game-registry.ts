import {
  validateGameRegistry, type GameDefinition, type GameRegistry, type RegisteredGame,
} from '../../../packages/game-sdk/src/game.js'
import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import { validateCartridgeAdapters } from '../../../packages/cartridge-sdk/src/validation.js'
import type { GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import { builtInGameAdapters } from './cartridge-adapters.js'

/**
 * Build the platform's game registry from definitions. The platform modules
 * depend on this interface, not on a hard-coded list of game ids. A new game is
 * discovered from its data-only manifest and joined to its executable adapter
 * here; no pack, leaderboard, save or challenge code needs a game-specific
 * branch.
 */
export function createGameRegistry(definitions: readonly GameDefinition<any, any, any, any>[]): GameRegistry {
  const games: RegisteredGame[] = definitions.map(definition => ({ definition }))
  validateGameRegistry(games)
  const byId = new Map(games.map(game => [game.definition.id, game]))
  return {
    all: () => games,
    get: id => byId.get(id),
    challengeCapable: () => games.filter(game => Boolean(game.definition.generation && game.definition.leaderboard)),
  }
}

/** Join generated manifests to their executable adapters. */
export function definitionsFromManifests(entries: readonly GeneratedCartridge[]) {
  return entries.map(entry => {
    const definition = builtInGameAdapters.get(entry.manifest.id)
    if (!definition) throw new Error('cartridge_adapter_missing: ' + entry.manifest.id)
    return definition
  })
}

/** The installed game definitions, discovered from the generated manifest registry. */
export const builtInGameDefinitions = definitionsFromManifests(generatedCartridges)
export const gameRegistry = createGameRegistry(builtInGameDefinitions)

validateCartridgeAdapters(generatedCartridges, new Map(builtInGameDefinitions.map(definition => [definition.id, {
  id: definition.id, title: definition.meta.title, description: definition.meta.description,
  eReader: definition.meta.eReader, input: definition.meta.input, beta: definition.meta.beta,
  contractVersion: definition.contractVersion,
}])))
