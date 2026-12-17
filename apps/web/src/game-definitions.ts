import type { GameDefinition } from '../../../packages/game-sdk/src/game.js'
import type { GameAttempt, PlayOptions } from '../../../packages/game-sdk/src/progress.js'
import type { PackRevision } from '../../../packages/game-sdk/src/packs.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import { validateCartridgeAdapters } from '../../../packages/cartridge-sdk/src/validation.js'
import type { GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import { webDefinitionAdapters } from './cartridge-definitions.js'

/**
 * The browser's view of the shared game definitions. Discovery comes from the
 * generated manifests; the executable definitions are looked up by id here.
 * Board identity and save creation still live behind this adapter boundary
 * until each game is migrated to an isolated cartridge runtime.
 */
export const webGameDefinitions = new Map<string, GameDefinition<any, any, any, any>>(
  generatedCartridges.map(entry => {
    const definition = webDefinitionAdapters.get(entry.manifest.id)
    if (!definition) throw new Error('cartridge_adapter_missing: ' + entry.manifest.id)
    return [entry.manifest.id, definition] as const
  }),
)

export const builtInWebGameDefinitions = [...webGameDefinitions.values()]

validateCartridgeAdapters(generatedCartridges as unknown as readonly GeneratedCartridge[],
  new Map(builtInWebGameDefinitions.map(definition => [definition.id, {
    id: definition.id, title: definition.meta.title, description: definition.meta.description,
    eReader: definition.meta.eReader, input: definition.meta.input, beta: definition.meta.beta,
    contractVersion: definition.contractVersion,
  }])))

export function gameDefinition(gameId: string) {
  return webGameDefinitions.get(gameId)
}

export function hasLeaderboard(gameId: string) {
  return Boolean(gameDefinition(gameId)?.leaderboard)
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
  const definition = gameDefinition(gameId)
  if (!definition) return []
  return definition.packs.materialize(pack as never) as GameLevel[]
}
