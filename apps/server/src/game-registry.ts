import {
  validateGameRegistry, type GameDefinition, type GameRegistry, type RegisteredGame,
} from '../../../packages/game-sdk/src/game.js'
import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import { validateCartridgeAdapters } from '../../../packages/cartridge-sdk/src/validation.js'
import type { GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import { builtInGameAdapters } from './cartridge-adapters.js'
import { testEnvironment } from './config.js'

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

/** Join generated manifests to their executable adapters for one environment. */
export function definitionsFromManifests(entries: readonly GeneratedCartridge[],
  options: { testEnvironment?: boolean } = {}) {
  return entries.flatMap(entry => {
    if (entry.manifest.testOnly && !options.testEnvironment) return []
    const definition = builtInGameAdapters.get(entry.manifest.id)
    if (!definition) throw new Error('cartridge_adapter_missing: ' + entry.manifest.id)
    return [definition]
  })
}

/** Every installed definition, including test-only reference games, for contract validation. */
export const allGameDefinitions = definitionsFromManifests(generatedCartridges, { testEnvironment: true })

/** The game definitions exposed by this deployment. */
export const builtInGameDefinitions = definitionsFromManifests(generatedCartridges, { testEnvironment })
export const gameRegistry = createGameRegistry(builtInGameDefinitions)

validateCartridgeAdapters(generatedCartridges, new Map([...builtInGameAdapters.values()].map(definition => [definition.id, {
  id: definition.id, title: definition.meta.title, description: definition.meta.description,
  eReader: definition.meta.eReader, input: definition.meta.input, beta: definition.meta.beta,
  packs: Boolean(definition.packs),
  contractVersion: definition.contractVersion,
}])))
