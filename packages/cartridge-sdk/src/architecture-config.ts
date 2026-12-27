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
  gameRuntimePackages: {
    sudoku: 'packages/sudoku/runtime/',
    nonograms: 'packages/nonograms/runtime/',
    '2048': 'packages/game-2048/runtime/',
    sokoban: 'packages/game-sokoban/runtime/',
  },
  gameUiFiles: {
    sudoku: [],
    nonograms: [],
    '2048': [],
    zip: [
      'apps/web/src/Zip.tsx', 'apps/web/src/ZipBoard.tsx', 'apps/web/src/ZipGuide.tsx',
      'apps/web/src/zip-client.ts', 'apps/web/src/zip-web.tsx',
    ],
    minesweeper: [
      'apps/web/src/Minesweeper.tsx', 'apps/web/src/MinesweeperBoard.tsx', 'apps/web/src/MinesweeperGuide.tsx',
      'apps/web/src/MinesweeperMinimap.tsx', 'apps/web/src/minesweeper-web.tsx',
    ],
  },
  allowedGameImporters: {
    sudoku: ['apps/server/src/cartridge-adapters.ts'],
    nonograms: [
      'apps/server/src/cartridge-adapters.ts', 'apps/server/src/nonogram-boards.ts',
    ],
    '2048': [
      'apps/server/src/cartridge-adapters.ts',
    ],
    zip: [
      'apps/web/src/registry.ts', 'apps/web/src/cartridge-definitions.ts', 'apps/server/src/cartridge-adapters.ts',
    ],
    minesweeper: [
      'apps/web/src/registry.ts', 'apps/web/src/cartridge-definitions.ts', 'apps/server/src/cartridge-adapters.ts',
    ],
    sokoban: ['apps/server/src/cartridge-adapters.ts'],
  },
  gameCss: {
    sudoku: ['packages/sudoku/runtime/sudoku.css', 'packages/sudoku/runtime/runtime.css'],
    nonograms: ['packages/nonograms/runtime/nonograms.css', 'packages/nonograms/runtime/runtime.css'],
    '2048': ['packages/game-2048/runtime/twenty48.css', 'packages/game-2048/runtime/runtime.css'],
    zip: ['apps/web/src/zip.css'],
    minesweeper: ['apps/web/src/minesweeper.css'],
    sokoban: ['packages/game-sokoban/runtime/sokoban.css', 'packages/game-sokoban/runtime/runtime.css'],
  },
  forbiddenGameRuntimeImports: ['react', 'react-dom', 'fastify', 'pg'],
}
