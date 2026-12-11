import type { GameMetadata } from '../../game-sdk/src/index.js'

/**
 * Sokoban wears Aviarium's own "Hollow Grove" skin: a ground bird named Pip
 * pushes clay crates onto target rings. The title stays the recognisable game
 * name; the world, mascot and art are original.
 */
export const sokoban = {
  id: 'sokoban',
  title: 'Sokoban',
  description: 'Push every crate onto a target. Boxes never pull.',
  tags: ['Logic', 'Spatial', 'Pushing'],
  eReader: true,
  input: ['keyboard', 'pointer', 'touch'],
  beta: true,
} as const satisfies GameMetadata
