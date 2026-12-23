import { gameContractVersion, type GameDefinition } from '../../../packages/game-sdk/src/game.js'
import type { GameAttempt, PlayOptions } from '../../../packages/game-sdk/src/progress.js'
import type { PackRevision } from '../../../packages/game-sdk/src/packs.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import { validateCartridgeAdapters, type CartridgeAdapterMetadata } from '../../../packages/cartridge-sdk/src/validation.js'
import type { GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import { webDefinitionAdapters } from './cartridge-definitions.js'
import { isRuntimeMigrated } from './cartridge-runtime.js'

/**
 * The browser's view of the shared game definitions. Discovery comes from the
 * generated manifests; runtime-migrated games have no executable browser
 * definition and get their platform metadata from the generated data instead.
 */
export const webGameDefinitions = new Map<string, GameDefinition<any, any, any, any>>(
  generatedCartridges.flatMap(entry => {
    const definition = webDefinitionAdapters.get(entry.manifest.id)
    if (!definition) {
      if (isRuntimeMigrated(entry.manifest)) return []
      throw new Error('cartridge_adapter_missing: ' + entry.manifest.id)
    }
    return [[entry.manifest.id, definition] as const]
  }),
)

export const builtInWebGameDefinitions = [...webGameDefinitions.values()]

/** Metadata used to validate the transitional browser adapters against every manifest. */
export const browserAdapterMetadata = new Map<string, CartridgeAdapterMetadata>(
  generatedCartridges.map(entry => {
    const definition = webDefinitionAdapters.get(entry.manifest.id)
    return [entry.manifest.id, definition ? {
      id: definition.id, title: definition.meta.title, description: definition.meta.description,
      eReader: definition.meta.eReader, input: definition.meta.input, beta: definition.meta.beta,
      contractVersion: definition.contractVersion,
    } : {
      id: entry.manifest.id, title: entry.manifest.title.key, description: entry.manifest.description.key,
      eReader: entry.manifest.capabilities.optional.readerMode, input: entry.manifest.input,
      beta: 'beta' in entry.manifest ? entry.manifest.beta : undefined,
      contractVersion: gameContractVersion,
    }] as const
  }),
)

validateCartridgeAdapters(generatedCartridges as unknown as readonly GeneratedCartridge[], browserAdapterMetadata)

export function gameDefinition(gameId: string) {
  return webGameDefinitions.get(gameId)
}

export function hasLeaderboard(gameId: string) {
  return generatedCartridges.find(entry => entry.manifest.id === gameId)?.manifest.capabilities.optional.leaderboards ?? false
}

export function gameBoardHref(gameId: string, level: GameLevel): string | undefined {
  const definition = gameDefinition(gameId)
  if (!definition?.leaderboard) return undefined
  const board = definition.leaderboard.board?.(level as never) ?? {
    key: 'level:' + level.id + ':' + level.revision, kind: 'level' as const, meta: {},
    levelId: level.id, levelRevision: level.revision,
  }
  return '/games/' + gameId + '/leaderboards/board/' + encodeURIComponent(board.key)
}

export function createGameAttempt(gameId: string, level: GameLevel, pack?: PackRevision,
  playOptions?: PlayOptions): GameAttempt {
  const definition = gameDefinition(gameId)
  if (!definition) throw new Error('This game is not available in this version.')
  return definition.play.save.create(level as never, {
    pack: pack as never,
    rules: definition.play.rules.defaults as never,
    playOptions,
  }) as GameAttempt
}

export function packLevels(gameId: string, pack: PackRevision): GameLevel[] {
  const cached = (pack as PackRevision & { levels?: readonly GameLevel[] }).levels
  if (Array.isArray(cached) && cached.length) return [...cached]
  const definition = gameDefinition(gameId)
  if (!definition) return []
  return definition.packs.materialize(pack as never) as GameLevel[]
}
