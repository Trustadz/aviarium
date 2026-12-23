import type { PixelColor } from '../src/colors.js'
import type { HintDeduction, HintLine } from '../src/puzzles.js'

export type RuntimeTranslate = (message: string, values?: Record<string, string | number>) => string

/** Game-owned technique titles, resolved through the cartridge locales. */
export const techniqueTitles = {
  single: 'Only one placement',
  full: 'Full line',
  empty: 'Empty line',
  overlap: 'Simple overlap',
  marks: 'Marks narrow the line',
  unreachable: 'Unreachable square',
} as const satisfies Record<HintDeduction['technique'], string>

const colorNames: Readonly<Record<PixelColor, string>> = {
  blue: 'Blue', orange: 'Orange', green: 'Green', red: 'Red',
  yellow: 'Yellow', purple: 'Purple', teal: 'Teal', brown: 'Brown',
}

/** Localized name for one fixed Color Nonogram palette entry. */
export function colorName(t: RuntimeTranslate, color: PixelColor) {
  return t(colorNames[color])
}

/** "row 3" / "column 2", with one-based numbering for players. */
export function lineName(t: RuntimeTranslate, line: Pick<HintLine, 'orientation' | 'line'>) {
  return line.orientation === 'row'
    ? t('row {line}', { line: line.line + 1 })
    : t('column {line}', { line: line.line + 1 })
}

/** First-stage explanation for the technique that found the deduction. */
export function techniqueExplanation(t: RuntimeTranslate, deduction: HintDeduction) {
  const line = lineName(t, deduction)
  switch (deduction.technique) {
    case 'single': return t('Look at {line}. Only one placement of its runs fits the clues and marks, so the highlighted squares are forced.', { line })
    case 'full': return t('Look at {line}. Its clues fill the entire line, so every square is filled.', { line })
    case 'empty': return t('Look at {line}. Its clue is 0, so every square stays blank.', { line })
    case 'overlap': return deduction.orientation === 'row'
      ? t('Look at {line}. Compare the leftmost and rightmost possible placements of its runs. A square covered by every placement must be filled.', { line })
      : t('Look at {line}. Compare the topmost and bottommost possible placements of its runs. A square covered by every placement must be filled.', { line })
    case 'marks': return t('Look at {line}. Your marks limit where its runs can fit. Compare the remaining placements; one square must be filled in every one of them.', { line })
    case 'unreachable': return t('Look at {line}. Compare every legal placement of its runs. A square that no placement covers must stay blank.', { line })
  }
}
