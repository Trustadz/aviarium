import type { GameMetadata } from '../../game-sdk/src/index.js'

export const zip = {
  id: 'zip',
  title: 'Zip',
  description: 'Draw one unbroken line through every square and every number in order.',
  tags: ['Logic', 'Paths'],
  eReader: true,
  input: ['keyboard', 'pointer', 'touch'],
  beta: true,
} as const satisfies GameMetadata
