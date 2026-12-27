import type { GameDefinition } from '../../../packages/game-sdk/src/game.js'
import { minesweeperGame } from '../../../packages/game-minesweeper/src/game.js'

/** Browser-side executable definitions, joined to manifests by game id. */
export const webDefinitionAdapters: ReadonlyMap<string, GameDefinition<any, any, any, any>> =
  new Map<string, GameDefinition<any, any, any, any>>([
    [minesweeperGame.id, minesweeperGame],
  ])
