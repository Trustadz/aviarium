import type { GameMetadata } from '../../game-sdk/src/index.js'

/**
 * Sokoban's Galah Meadow: a pink galah pushes eggs into woven nests. The title
 * stays the recognisable game name; the world, mascot and art are original.
 */
export const sokoban = {
  id: 'sokoban',
  title: 'Sokoban',
  description: 'Push every egg into a nest. Eggs never pull.',
  tags: ['Logic', 'Spatial', 'Pushing'],
  eReader: true,
  input: ['keyboard', 'pointer', 'touch'],
  beta: true,
} as const satisfies GameMetadata
