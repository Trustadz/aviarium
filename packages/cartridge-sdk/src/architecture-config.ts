import type { BoundaryConfig } from './boundary.js'

/**
 * Explicit, shrinking legacy boundary list for Phase 1.
 *
 * Game packages are already separated. These browser modules are game
 * implementation that still lives under apps/web because player migration is a
 * later phase; they are treated as game code, not platform code. Only the
 * registration adapters below may bridge platform code to a game. Adding a new
 * bridge requires editing this list, which is exactly what the boundary check
 * exists to prevent.
 */
export const architectureConfig: BoundaryConfig = {
  gamePackages: {
    sudoku: 'sudoku',
    nonograms: 'nonograms',
    'game-2048': '2048',
    'game-zip': 'zip',
    'game-minesweeper': 'minesweeper',
    'game-sokoban': 'sokoban',
    'game-fixture': 'fixture',
  },
  gameUiFiles: {
    sudoku: [
      'apps/web/src/Grid.tsx', 'apps/web/src/HintDrawer.tsx', 'apps/web/src/Player.tsx',
      'apps/web/src/SudokuGuide.tsx', 'apps/web/src/SudokuMenu.tsx', 'apps/web/src/quick-play-worker.ts',
      'apps/web/src/quick-play.ts', 'apps/web/src/sudoku-completion.ts', 'apps/web/src/sudoku-copy.ts',
      'apps/web/src/sudoku-web.tsx',
    ],
    nonograms: [
      'apps/web/src/NonogramGuide.tsx', 'apps/web/src/NonogramHintDrawer.tsx', 'apps/web/src/Nonograms.tsx',
      'apps/web/src/NonogramsPreview.tsx', 'apps/web/src/nonogram-color.ts', 'apps/web/src/nonogram-quick-worker.ts',
      'apps/web/src/nonograms-web.tsx',
    ],
    '2048': [
      'apps/web/src/Twenty48.tsx', 'apps/web/src/Twenty48Board.tsx', 'apps/web/src/Twenty48Guide.tsx',
      'apps/web/src/Twenty48Preview.tsx', 'apps/web/src/twenty48-web.tsx',
    ],
    zip: [
      'apps/web/src/Zip.tsx', 'apps/web/src/ZipBoard.tsx', 'apps/web/src/ZipGuide.tsx',
      'apps/web/src/ZipPreview.tsx', 'apps/web/src/zip-client.ts', 'apps/web/src/zip-web.tsx',
    ],
    minesweeper: [
      'apps/web/src/Minesweeper.tsx', 'apps/web/src/MinesweeperBoard.tsx', 'apps/web/src/MinesweeperGuide.tsx',
      'apps/web/src/MinesweeperMinimap.tsx', 'apps/web/src/MinesweeperPreview.tsx', 'apps/web/src/minesweeper-web.tsx',
    ],
    sokoban: [
      'apps/web/src/Sokoban.tsx', 'apps/web/src/SokobanArt.tsx', 'apps/web/src/SokobanBoard.tsx',
      'apps/web/src/SokobanGuide.tsx', 'apps/web/src/SokobanPreview.tsx', 'apps/web/src/SokobanSprite.tsx',
      'apps/web/src/SokobanTerrain.tsx', 'apps/web/src/sokoban-web.tsx',
    ],
  },
  allowedGameImporters: {
    sudoku: [
      'apps/web/src/registry.ts', 'apps/web/src/cartridge-definitions.ts', 'apps/server/src/cartridge-adapters.ts',
    ],
    nonograms: [
      'apps/web/src/registry.ts', 'apps/web/src/cartridge-definitions.ts', 'apps/server/src/cartridge-adapters.ts',
      'apps/server/src/nonogram-boards.ts',
    ],
    '2048': [
      'apps/web/src/registry.ts', 'apps/web/src/cartridge-definitions.ts', 'apps/server/src/cartridge-adapters.ts',
    ],
    zip: [
      'apps/web/src/registry.ts', 'apps/web/src/cartridge-definitions.ts', 'apps/server/src/cartridge-adapters.ts',
    ],
    minesweeper: [
      'apps/web/src/registry.ts', 'apps/web/src/cartridge-definitions.ts', 'apps/server/src/cartridge-adapters.ts',
    ],
    sokoban: [
      'apps/web/src/registry.ts', 'apps/web/src/cartridge-definitions.ts', 'apps/server/src/cartridge-adapters.ts',
    ],
  },
  gameCss: {
    sudoku: [],
    nonograms: ['apps/web/src/nonograms.css'],
    '2048': ['apps/web/src/twenty48.css'],
    zip: ['apps/web/src/zip.css'],
    minesweeper: ['apps/web/src/minesweeper.css'],
    sokoban: ['apps/web/src/sokoban.css'],
  },
  forbiddenGameRuntimeImports: ['react', 'react-dom', 'fastify', 'pg'],
}
