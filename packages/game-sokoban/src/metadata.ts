import type { GameMetadata } from '../../game-sdk/src/index.js'

/**
 * Sokoban wears Aviarium's own "Hollow Grove" skin: a ground bird named Pip
 * nudges clay seed pods into woven nest rings. The title stays the recognisable
 * game name; the world, mascot and art are original.
 */
export const sokoban = {
  id: 'sokoban',
  title: 'Sokoban',
  description: 'Nudge every clay seed pod into a nest ring. Push, never pull.',
  tags: ['Logic', 'Spatial', 'Pushing'],
  eReader: true,
  input: ['keyboard', 'pointer', 'touch'],
  beta: true,
} as const satisfies GameMetadata
