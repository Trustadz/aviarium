import type { GameDefinition } from '../../../packages/game-sdk/src/game.js'
import { nonogramsGame } from '../../../packages/nonograms/src/game.js'
import { minesweeperGame } from '../../../packages/game-minesweeper/src/game.js'
import { sokobanGame } from '../../../packages/game-sokoban/src/game.js'
import { twenty48Game } from '../../../packages/game-2048/src/game.js'
import { zipGame } from '../../../packages/game-zip/src/game.js'
import { sudokuGame } from '../../../packages/sudoku/src/game.js'
import { tapThreeGame } from '../../../packages/game-tap-three/src/game.js'

/**
 * Executable server adapters, looked up by manifest id. The generated
 * manifest registry owns discovery and shared metadata; this map is the only
 * place a platform module names game implementations.
 */
export const builtInGameAdapters: ReadonlyMap<string, GameDefinition<any, any, any, any>> = new Map<string, GameDefinition<any, any, any, any>>([
  [sudokuGame.id, sudokuGame],
  [nonogramsGame.id, nonogramsGame],
  [twenty48Game.id, twenty48Game],
  [zipGame.id, zipGame],
  [minesweeperGame.id, minesweeperGame],
  [sokobanGame.id, sokobanGame],
  [tapThreeGame.id, tapThreeGame],
])
