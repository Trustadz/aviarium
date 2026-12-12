/**
 * The fixed palette for Color Nonograms. Puzzle content stores these stable
 * names rather than CSS values, so the browser can theme the same puzzle.
 *
 * Colors are deliberately a small, closed set: clues stay readable, saved
 * marks stay integer-based, and a puzzle cannot depend on a color that a
 * different client cannot render.
 */
export const pixelColors = ['blue', 'orange', 'green', 'red', 'yellow', 'purple', 'teal', 'brown'] as const

export type PixelColor = typeof pixelColors[number]

/** Editor and built-in picture notation. `.` means blank; every other character is a color. */
export const colorCharacters: Readonly<Record<PixelColor, string>> = {
  blue: 'b', orange: 'o', green: 'g', red: 'r',
  yellow: 'y', purple: 'p', teal: 't', brown: 'n',
}

export const characterColors: Readonly<Record<string, PixelColor>> = Object.fromEntries(
  pixelColors.map(color => [colorCharacters[color], color]),
)

/** The save mark for a filled cell of this color: 2 is the first palette color. */
export function colorMark(colors: readonly PixelColor[], color: PixelColor) {
  return colors.indexOf(color) + 2
}

/** The color a save mark stands for, or undefined for a blank/unmarked cell. */
export function markColor(colors: readonly PixelColor[], mark: number) {
  return mark >= 2 ? colors[mark - 2] : undefined
}
