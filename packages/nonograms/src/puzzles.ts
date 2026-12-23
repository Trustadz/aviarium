import { characterColors, colorCharacters, markColor, pixelColors, type PixelColor } from './colors.js'

export type Cell = 0 | 1 | 2
/** A saved board mark: 0 unmarked, then either the monochrome marks or a color slot. */
export type Mark = number
type Line = readonly number[]

export type Puzzle = {
  rows: number[][]
  columns: number[][]
}

/** One run of adjacent squares that share a color. */
export type ColorRun = {
  length: number
  color: PixelColor
}

/**
 * A Color Nonogram stores its palette and the runs per line. Different colors
 * may touch, so a color change separates runs without needing a blank cell.
 */
export type ColorPuzzle = {
  colors: PixelColor[]
  rows: ColorRun[][]
  columns: ColorRun[][]
}

export type PuzzleContent = Puzzle | ColorPuzzle

export function isColorPuzzle(puzzle: PuzzleContent): puzzle is ColorPuzzle {
  return Array.isArray((puzzle as { colors?: unknown }).colors)
}

export function clues(line: readonly number[]): number[] {
  const runs: number[] = []
  let length = 0
  for (const cell of [...line, 0]) {
    if (cell === 1) length++
    else if (length) {
      runs.push(length)
      length = 0
    }
  }
  return runs.length ? runs : [0]
}

export function fromPicture(picture: readonly string[]): Puzzle {
  const pixels = picture.map(row => Array.from(row, cell => Number(cell === '#')))
  return {
    rows: pixels.map(clues),
    columns: pixels[0].map((_, column) => clues(pixels.map(row => row[column]))),
  }
}

export function colorClues(line: readonly (PixelColor | null)[]): ColorRun[] {
  const runs: ColorRun[] = []
  let length = 0
  let color: PixelColor | undefined
  for (const cell of [...line, null]) {
    if (cell && cell === color) length++
    else {
      if (length && color) runs.push({ length, color })
      color = cell ?? undefined
      length = cell ? 1 : 0
    }
  }
  return runs
}

/**
 * Build a color puzzle from its picture. Throws on an unknown letter or a color
 * missing from the declared palette, so authoring errors fail loudly.
 */
export function fromColorPicture(picture: readonly string[], colors: readonly PixelColor[]): ColorPuzzle {
  const palette = picture.map(row => Array.from(row, character => {
    if (character === '.') return null
    const color = characterColors[character]
    if (!color) throw new Error('Unknown color character: ' + character)
    if (!colors.includes(color)) throw new Error('Color missing from palette: ' + color)
    return color
  }))
  const width = palette[0]?.length ?? 0
  return {
    colors: [...colors],
    rows: palette.map(colorClues),
    columns: Array.from({ length: width }, (_, column) =>
      colorClues(palette.map(row => row[column]))),
  }
}

/** The colors a color picture uses, in the fixed palette order. */
export function pictureColors(picture: readonly string[]): PixelColor[] {
  const used = new Set<PixelColor>()
  for (const row of picture)
    for (const character of row) {
      const color = characterColors[character]
      if (color) used.add(color)
    }
  return pixelColors.filter(color => used.has(color))
}

/** Rebuild the editor/built-in picture notation from a saved board. */
export function pictureFromMarks(puzzle: PuzzleContent, marks: readonly number[]): string[] {
  const width = puzzle.columns.length
  return Array.from({ length: puzzle.rows.length }, (_, row) =>
    Array.from({ length: width }, (_, column) => {
      const mark = marks[row * width + column]
      if (isColorPuzzle(puzzle)) {
        const color = markColor(puzzle.colors, mark)
        return color ? colorCharacters[color] : '.'
      }
      return mark === 1 ? '#' : '.'
    }).join(''))
}

export const starterPack = {
  id: 'sulphur-crested-cockatoos',
  revision: 1,
  title: 'Sulphur-crested Cockatoos',
  description: 'From a tiny egg to a crested cockatoo, follow five puzzles through the eucalyptus canopy.',
  puzzles: [
    { id: 'egg', title: 'Cockatoo Egg', puzzle: fromPicture([
      '..#..',
      '.###.',
      '.###.',
      '#####',
      '.###.',
    ]) },
    { id: 'nest', title: 'Nest Hollow', puzzle: fromPicture([
      '...####...',
      '..######..',
      '.########.',
      '.##....##.',
      '###....###',
      '##......##',
      '###....###',
      '.########.',
      '..######..',
      '..######..',
    ]) },
    { id: 'feather', title: 'Crest Feather', puzzle: fromPicture([
      '.......##.',
      '......###.',
      '.....####.',
      '....####..',
      '...####...',
      '######....',
      '..###.....',
      '.##.......',
      '.#........',
      '#.........',
    ]) },
    { id: 'wings', title: 'Wings in Flight', puzzle: fromPicture([
      '#........#',
      '#........#',
      '##......##',
      '###....###',
      '####..####',
      '.########.',
      '..######..',
      '...####...',
      '....##....',
      '...####...',
    ]) },
    { id: 'cockatoo', title: 'Sulphur-crested Cockatoo', puzzle: fromPicture([
      '...#......',
      '..###.....',
      '...####...',
      '...#####..',
      '..####....',
      '...###....',
      '....####..',
      '.....####.',
      '......##..',
      '....######',
    ]) },
  ],
} as const

function patterns(size: number, runs: Line): number[] {
  if (runs[0] === 0) return [0]
  const masks: number[] = []
  const remaining = runs.map((_, index) => runs.slice(index).reduce((sum, length) => sum + length + 1, -1))
  function place(index: number, start: number, mask: number) {
    if (index === runs.length) {
      masks.push(mask)
      return
    }
    const run = runs[index]
    for (let offset = start; offset <= size - remaining[index]; offset++)
      place(index + 1, offset + run + 1, mask | (((1 << run) - 1) << offset))
  }
  place(0, 0, 0)
  return masks
}

export function fillsFitClues(line: readonly Cell[], runs: Line) {
  const fills = line.reduce<number>((mask, cell, index) => cell === 1 ? mask | (1 << index) : mask, 0)
  return fills === 0 || patterns(line.length, runs).some(mask => (mask & fills) === fills)
}

// A cell shared by every remaining pattern in a line is forced. If this
// determines the whole board, every solution must be that board.
export function solveByDeduction(puzzle: Puzzle) {
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  const cells: Cell[] = Array(width * height).fill(0)
  const lines = [
    ...puzzle.rows.map((runs, row) => ({ runs, indexes: puzzle.columns.map((_, col) => row * width + col) })),
    ...puzzle.columns.map((runs, col) => ({ runs, indexes: puzzle.rows.map((_, row) => row * width + col) })),
  ].map(({ runs, indexes }) => ({ indexes, possible: patterns(indexes.length, runs) }))

  let passes = 0
  while (true) {
    let changed = false
    for (const line of lines) {
      line.possible = line.possible.filter(mask => line.indexes.every((index, offset) =>
        !cells[index] || cells[index] === ((mask & (1 << offset)) ? 1 : 2)))
      if (!line.possible.length) return
      const filled = line.possible.reduce((all, mask) => all & mask)
      const maybeFilled = line.possible.reduce((any, mask) => any | mask)
      line.indexes.forEach((index, offset) => {
        if (cells[index]) return
        const bit = 1 << offset
        if (filled & bit) cells[index] = 1
        else if (!(maybeFilled & bit)) cells[index] = 2
        if (cells[index]) changed = true
      })
    }
    if (!changed) return
    passes++
    if (cells.every(Boolean)) return matchesClues(puzzle, cells) ? { cells, passes } : undefined
  }
}

const unknownColor = -1
const blankColor = 0

type ColorPattern = Uint8Array

/**
 * Every legal placement of a colored clue line. Runs of the same color need a
 * blank between them; runs of different colors may touch.
 */
export function colorLinePatterns(size: number, runs: readonly ColorRun[], colors: readonly PixelColor[]): ColorPattern[] {
  if (!runs.length) return [new Uint8Array(size)]
  const values = runs.map(run => {
    const index = colors.indexOf(run.color)
    if (index < 0) throw new Error('Color missing from palette: ' + run.color)
    return index + 1
  })
  const lengths = runs.map(run => run.length)
  const gaps = values.slice(0, -1).map((value, index) => value === values[index + 1] ? 1 : 0)
  const minimum = lengths.map((_, index) =>
    lengths.slice(index).reduce((sum, length) => sum + length, 0) +
    gaps.slice(index).reduce<number>((sum, gap) => sum + gap, 0))
  const result: ColorPattern[] = []
  const line = new Uint8Array(size)
  function place(index: number, start: number) {
    if (index === runs.length) {
      result.push(new Uint8Array(line))
      return
    }
    const length = lengths[index]
    const gap = index < gaps.length ? gaps[index] : 0
    for (let offset = start; offset <= size - minimum[index]; offset++) {
      line.fill(values[index], offset, offset + length)
      place(index + 1, offset + length + gap)
      line.fill(0, offset, offset + length)
    }
  }
  place(0, 0)
  return result
}

function colorValue(mark: number) {
  return mark === 0 ? unknownColor : mark === 1 ? blankColor : mark - 1
}

/**
 * Clue feedback for a color line: a filled square conflicts when no legal
 * placement of the colored runs can include it. Blank marks are respected too,
 * because a color that cannot fit is more useful to flag early.
 */
export function lineFitsColorClues(line: readonly number[], runs: readonly ColorRun[], colors: readonly PixelColor[]) {
  const known = line.map(colorValue)
  return colorLinePatterns(line.length, runs, colors).some(pattern =>
    known.every((value, index) => value === unknownColor || value === pattern[index]))
}

export function lineMatchesColorClues(line: readonly Mark[], runs: readonly ColorRun[], colors: readonly PixelColor[]) {
  const actual = colorClues(line.map(mark => markColor(colors, mark) ?? null))
  return actual.length === runs.length && actual.every((run, index) =>
    run.length === runs[index].length && run.color === runs[index].color)
}

export function matchesColorClues(puzzle: ColorPuzzle, cells: readonly Mark[]) {
  const width = puzzle.columns.length
  return cells.length === width * puzzle.rows.length &&
    puzzle.rows.every((runs, row) =>
      lineMatchesColorClues(cells.slice(row * width, (row + 1) * width), runs, puzzle.colors)) &&
    puzzle.columns.every((runs, column) =>
      lineMatchesColorClues(puzzle.rows.map((_, row) => cells[row * width + column]), runs, puzzle.colors))
}

/**
 * Solve a color puzzle by line deduction. A different-color boundary is not a
 * separator, so the only required gaps are between adjacent runs of one color.
 */
export function solveColorPuzzle(puzzle: ColorPuzzle) {
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  const cells = new Int8Array(width * height).fill(unknownColor)
  const lines = [
    ...puzzle.rows.map((runs, row) => ({ runs, indexes: puzzle.columns.map((_, col) => row * width + col) })),
    ...puzzle.columns.map((runs, col) => ({ runs, indexes: puzzle.rows.map((_, row) => row * width + col) })),
  ].map(({ runs, indexes }) => ({ indexes, possible: colorLinePatterns(indexes.length, runs, puzzle.colors) }))

  let passes = 0
  while (true) {
    let changed = false
    for (const line of lines) {
      line.possible = line.possible.filter(pattern => line.indexes.every((index, offset) =>
        cells[index] === unknownColor || cells[index] === pattern[offset]))
      if (!line.possible.length) return
      const first = line.possible[0]
      line.indexes.forEach((index, offset) => {
        if (cells[index] !== unknownColor) return
        const value = first[offset]
        if (line.possible.every(pattern => pattern[offset] === value)) {
          cells[index] = value
          changed = true
        }
      })
    }
    if (!changed) return
    passes++
    if (cells.every(value => value !== unknownColor)) {
      const marks = Array.from(cells, value => value === blankColor ? 1 : value + 1)
      return matchesColorClues(puzzle, marks) ? { cells: marks, passes } : undefined
    }
  }
}

/** Solve either variation. Both return save marks and a count of deduction passes. */
export function solvePuzzle(puzzle: PuzzleContent) {
  if (isColorPuzzle(puzzle)) return solveColorPuzzle(puzzle)
  const solved = solveByDeduction(puzzle)
  return solved ? { cells: solved.cells as Mark[], passes: solved.passes } : undefined
}

export function matchesPuzzle(puzzle: PuzzleContent, cells: readonly Mark[]) {
  return isColorPuzzle(puzzle) ? matchesColorClues(puzzle, cells) : matchesClues(puzzle, cells as readonly Cell[])
}

export type HintTechnique = 'single' | 'full' | 'empty' | 'overlap' | 'marks' | 'unreachable'

export interface HintLine {
  orientation: 'row' | 'column'
  /** Zero-based row or column index. */
  line: number
  /** Board indexes that belong to this line. */
  indexes: readonly number[]
}

export interface HintForced {
  index: number
  value: Mark
}

export interface HintDeduction extends HintLine {
  technique: HintTechnique
  /** Board width, so a cell index can be described as a row and column. */
  width: number
  /** Unmarked cells every compatible placement agrees on. */
  forced: readonly HintForced[]
  /** Present for Color Nonograms: the palette a mark value refers to. */
  colors?: readonly PixelColor[]
}

export type HintResult =
  | { kind: 'deduction'; deduction: HintDeduction }
  | { kind: 'conflict'; conflict: HintLine }
  | { kind: 'none' }

/**
 * Recomputing one chosen line is the shared basis for both `findHint` and hint
 * validation: a stored hint is only still valid while this line produces the
 * same technique and forced cells from the current board.
 */
export type HintLineResult =
  | { kind: 'conflict'; line: HintLine }
  | { kind: 'none'; line: HintLine }
  | { kind: 'deduction'; deduction: HintDeduction; placements: number }

function hintScore(hasMarks: boolean, placements: number, forced: number) {
  return (hasMarks ? 10_000 : 0) + (100 - Math.min(100, placements)) * 10 + Math.min(9, forced)
}

function lineIndexes(width: number, height: number, orientation: HintLine['orientation'], line: number) {
  const length = orientation === 'row' ? width : height
  return Array.from({ length }, (_, offset) =>
    orientation === 'row' ? line * width + offset : offset * width + line)
}

/**
 * Recompute one row or column's compatible placements, technique and forced
 * cells from the marks on the board. Returns `undefined` when the board or line
 * does not fit the puzzle.
 */
export function hintLineDeduction(
  puzzle: PuzzleContent, board: readonly Mark[], orientation: HintLine['orientation'], line: number,
): HintLineResult | undefined {
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  if (orientation !== 'row' && orientation !== 'column') return undefined
  if (board.length !== width * height) return undefined
  const lineCount = orientation === 'row' ? height : width
  if (!Number.isInteger(line) || line < 0 || line >= lineCount) return undefined
  const hintLine: HintLine = { orientation, line, indexes: lineIndexes(width, height, orientation, line) }
  return isColorPuzzle(puzzle)
    ? colorLineHint(puzzle, board, hintLine)
    : monoLineHint(puzzle, board, hintLine)
}

function monoLineHint(puzzle: Puzzle, board: readonly Mark[], hintLine: HintLine): HintLineResult {
  const { orientation, line, indexes } = hintLine
  const width = puzzle.columns.length
  const runs = orientation === 'row' ? puzzle.rows[line] : puzzle.columns[line]
  if (!runs) return { kind: 'none', line: hintLine }
  const compatible = patterns(indexes.length, runs).filter(placement => indexes.every((index, offset) =>
    !board[index] || board[index] === ((placement & (1 << offset)) ? 1 : 2)))
  if (!compatible.length) return { kind: 'conflict', line: hintLine }
  const filled = compatible.reduce((all, placement) => all & placement, -1)
  const possible = compatible.reduce((any, placement) => any | placement, 0)
  const forced: HintForced[] = []
  indexes.forEach((index, offset) => {
    if (board[index]) return
    const bit = 1 << offset
    if (filled & bit) forced.push({ index, value: 1 })
    else if (!(possible & bit)) forced.push({ index, value: 2 })
  })
  if (!forced.length) return { kind: 'none', line: hintLine }
  const hasMarks = indexes.some(index => board[index] !== 0)
  const technique: HintTechnique = compatible.length === 1
    ? compatible[0] === 0 ? 'empty'
      : indexes.every((_, offset) => compatible[0] & (1 << offset)) ? 'full' : 'single'
    : forced[0].value === 2 ? 'unreachable' : hasMarks ? 'marks' : 'overlap'
  return {
    kind: 'deduction', placements: compatible.length,
    deduction: { orientation, line, indexes, technique, width, forced },
  }
}

function colorLineHint(puzzle: ColorPuzzle, board: readonly Mark[], hintLine: HintLine): HintLineResult {
  const { orientation, line, indexes } = hintLine
  const width = puzzle.columns.length
  const runs = orientation === 'row' ? puzzle.rows[line] : puzzle.columns[line]
  if (!runs) return { kind: 'none', line: hintLine }
  const compatible = colorLinePatterns(indexes.length, runs, puzzle.colors).filter(placement =>
    indexes.every((index, offset) => !board[index] || colorValue(board[index]) === placement[offset]))
  if (!compatible.length) return { kind: 'conflict', line: hintLine }
  const first = compatible[0]
  const mixed = new Uint8Array(first.length)
  for (const placement of compatible)
    for (let offset = 0; offset < mixed.length; offset++)
      if (placement[offset] !== first[offset]) mixed[offset] = 1
  const forced: HintForced[] = []
  indexes.forEach((index, offset) => {
    if (board[index] || mixed[offset]) return
    forced.push({ index, value: first[offset] === blankColor ? 1 : first[offset] + 1 })
  })
  if (!forced.length) return { kind: 'none', line: hintLine }
  const hasMarks = indexes.some(index => board[index] !== 0)
  const technique: HintTechnique = compatible.length === 1
    ? first.every(value => value === blankColor) ? 'empty'
      : first.every(value => value !== blankColor) ? 'full' : 'single'
    : forced[0].value === 1 ? 'unreachable' : hasMarks ? 'marks' : 'overlap'
  return {
    kind: 'deduction', placements: compatible.length,
    deduction: { orientation, line, indexes, technique, width, forced, colors: puzzle.colors },
  }
}

/**
 * Find one line-based deduction from the marks already on the board. Like a
 * careful solver, this compares every legal placement of each line's runs and
 * only reports a square that all remaining placements agree on; it never
 * guesses. A line with no compatible placement is reported as a conflict.
 */
export function findHint(puzzle: PuzzleContent, board: readonly Mark[]): HintResult {
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  if (board.length !== width * height) return { kind: 'none' }
  let best: HintDeduction | undefined
  let bestScore = -1
  // Rows first, then columns, so the reported conflict is deterministic.
  for (const orientation of ['row', 'column'] as const) {
    const count = orientation === 'row' ? height : width
    for (let line = 0; line < count; line++) {
      const result = hintLineDeduction(puzzle, board, orientation, line)
      if (!result) continue
      if (result.kind === 'conflict') return { kind: 'conflict', conflict: result.line }
      if (result.kind === 'none') continue
      const { deduction } = result
      const hasMarks = deduction.indexes.some(index => board[index] !== 0)
      // Prefer a line the player has already touched, then the most constrained
      // line. A later line only wins when it is genuinely easier to explain.
      const score = hintScore(hasMarks, result.placements, deduction.forced.length)
      if (score <= bestScore) continue
      best = deduction
      bestScore = score
    }
  }
  return best ? { kind: 'deduction', deduction: best } : { kind: 'none' }
}

// A line's fills satisfy its clues once their runs match exactly, wherever they
// sit. Blank marks do not separate runs: only filled cells count.
export function lineMatchesClues(line: readonly Cell[], runs: Line) {
  return clues(line).join(',') === runs.join(',')
}

export function matchesClues(puzzle: Puzzle, cells: readonly Cell[]) {
  const width = puzzle.columns.length
  return cells.length === width * puzzle.rows.length &&
    puzzle.rows.every((runs, row) => lineMatchesClues(cells.slice(row * width, (row + 1) * width), runs)) &&
    puzzle.columns.every((runs, col) => lineMatchesClues(puzzle.rows.map((_, row) => cells[row * width + col]), runs))
}

export const randomSizes = [5, 10, 15] as const
export const randomDifficulties = ['Easy', 'Medium', 'Hard'] as const
export type RandomOptions = {
  size: typeof randomSizes[number]
  difficulty: typeof randomDifficulties[number]
  variation?: 'classic' | 'color'
}

/**
 * Build a random Color puzzle from overlapping pixel shapes. Difficulty selects
 * the palette width: Easy uses two colors, Medium three, Hard four. The result
 * must be solvable by line deduction, so unsolvable attempts are discarded.
 */
export function randomColorPuzzle({ size, difficulty }: RandomOptions, random = Math.random): ColorPuzzle | undefined {
  const colorCount = difficulty === 'Easy' ? 2 : difficulty === 'Medium' ? 3 : 4
  const shapeCount = size === 5 ? 4 : size === 10 ? 8 : 12
  for (let attempt = 0; attempt < 160; attempt++) {
    const pixels: (PixelColor | null)[][] = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => null))
    for (let shape = 0; shape < shapeCount; shape++) {
      const color = pixelColors[Math.floor(random() * colorCount)]
      const width = 1 + Math.floor(random() * Math.max(1, Math.floor(size / 2)))
      const height = 1 + Math.floor(random() * Math.max(1, Math.floor(size / 2)))
      const left = Math.floor(random() * Math.max(1, size - width + 1))
      const top = Math.floor(random() * Math.max(1, size - height + 1))
      const ellipse = random() < 0.45
      for (let row = top; row < Math.min(size, top + height); row++) {
        for (let column = left; column < Math.min(size, left + width); column++) {
          if (ellipse) {
            const x = (column - left + 0.5) / width * 2 - 1
            const y = (row - top + 0.5) / height * 2 - 1
            if (x * x + y * y > 1) continue
          }
          if (random() < 0.86) pixels[row][column] = color
        }
      }
    }
    const colors = pixelColors.filter(color => pixels.some(row => row.includes(color)))
    if (colors.length < Math.min(3, colorCount)) continue
    const picture = pixels.map(row => row.map(color => color ? colorCharacters[color] : '.').join(''))
    const puzzle = fromColorPicture(picture, colors)
    if (solveColorPuzzle(puzzle)) return puzzle
  }
}

export function randomPuzzle({ size, difficulty }: RandomOptions, random = Math.random): Puzzle | undefined {
  // The same number of passes is generally harder to reach on smaller boards.
  const [medium, hard] = size === 5 ? [2, 3] : size === 10 ? [3, 5] : [4, 6]
  for (let attempt = 0; attempt < 240; attempt++) {
    const density = size === 15 && difficulty === 'Hard' ? 0.53 + random() * 0.08 : 0.52 + random() * 0.16
    const picture = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => random() < density ? '#' : '.').join(''))
    const puzzle = fromPicture(picture)
    const solved = solveByDeduction(puzzle)
    if (!solved) continue
    const grade = solved.passes >= hard ? 'Hard' : solved.passes >= medium ? 'Medium' : 'Easy'
    if (grade === difficulty) return puzzle
  }
}
