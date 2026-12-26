import type { PresentationFact, PresentationFacts } from '../../game-sdk/src/presentation.js'
import { isColorPuzzle, type PuzzleContent } from './puzzles.js'

/**
 * Presentation facts are language-independent tokens. The platform renders the
 * declared `Grid size` label and this compact token; the multiplication sign
 * and spaces are not permitted by the presentation-fact token contract.
 */
export const gridSizeFact = (rows: number, columns: number) => `${rows}x${columns}`

/**
 * Data-only level facts for shared surfaces (pack trail, History). Generated
 * levels carry the same facts offline so locally prepared Quick Play sessions
 * match server-materialized levels.
 */
export function nonogramLevelFacts(content: PuzzleContent | null | undefined): PresentationFacts | undefined {
  if (!content) return undefined
  const facts: PresentationFact[] = [
    { key: 'gridSize', value: gridSizeFact(content.rows.length, content.columns.length), format: 'text' as const },
  ]
  if (isColorPuzzle(content)) facts.push({ key: 'colors', value: content.colors.length, format: 'number' as const })
  return { version: 1, facts }
}
