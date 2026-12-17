import { sudoku } from '../../packages/sudoku/src/metadata.js'

export const offlineGames = [{
  id: sudoku.id,
  entries: ['/src/Player.tsx'],
  workers: ['quick-play-worker'],
}, {
  id: 'nonograms',
  entries: ['/src/Nonograms.tsx'],
  workers: [],
}, {
  id: '2048',
  entries: ['/src/Twenty48.tsx'],
  workers: [],
}, {
  id: 'zip',
  entries: ['/src/Zip.tsx'],
  workers: [],
}, {
  id: 'minesweeper',
  entries: ['/src/Minesweeper.tsx'],
  workers: [],
}, {
  id: 'sokoban',
  entries: ['/src/Sokoban.tsx'],
  workers: [],
}] as const
