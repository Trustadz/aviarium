import type { GameMetadata } from '../../game-sdk/src/index.js'

export const minesweeper = {
  id: 'minesweeper',
  title: 'Minesweeper',
  description: 'Clear the burrow without hitting a mine.',
  tags: ['Logic', 'Deduction', 'Classic'],
  eReader: true,
  input: ['keyboard', 'pointer', 'touch'],
  beta: true,
} as const satisfies GameMetadata
