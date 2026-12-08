export type Cell = 0 | 1 | 2
type Line = readonly number[]

export type Puzzle = {
  rows: number[][]
  columns: number[][]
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

export type HintTechnique = 'single' | 'full' | 'empty' | 'overlap' | 'marks' | 'unreachable'

export interface HintLine {
  orientation: 'row' | 'column'
  /** Zero-based row or column index. */
  line: number
  /** Board indexes that belong to this line. */
  indexes: readonly number[]
}

export interface HintDeduction extends HintLine {
  technique: HintTechnique
  /** Board width, so a cell index can be described as a row and column. */
  width: number
  /** Unmarked cells every compatible placement agrees on. */
  forced: readonly { index: number; value: 1 | 2 }[]
}

export type HintResult =
  | { kind: 'deduction'; deduction: HintDeduction }
  | { kind: 'conflict'; conflict: HintLine }
  | { kind: 'none' }

/**
 * Find one line-based deduction from the marks already on the board. Like a
 * careful solver, this compares every legal placement of each line's runs and
 * only reports a square that all remaining placements agree on; it never
 * guesses. A line with no compatible placement is reported as a conflict.
 */
export function findHint(puzzle: Puzzle, board: readonly Cell[]): HintResult {
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  if (board.length !== width * height) return { kind: 'none' }
  const lines = [
    ...puzzle.rows.map((runs, row) => ({
      orientation: 'row' as const, line: row,
      indexes: puzzle.columns.map((_, column) => row * width + column),
      placements: patterns(width, runs),
    })),
    ...puzzle.columns.map((runs, column) => ({
      orientation: 'column' as const, line: column,
      indexes: puzzle.rows.map((_, row) => row * width + column),
      placements: patterns(height, runs),
    })),
  ]
  let best: HintDeduction | undefined
  let bestScore = -1
  for (const line of lines) {
    const compatible = line.placements.filter(placement => line.indexes.every((index, offset) =>
      !board[index] || board[index] === ((placement & (1 << offset)) ? 1 : 2)))
    if (!compatible.length)
      return { kind: 'conflict', conflict: { orientation: line.orientation, line: line.line, indexes: line.indexes } }
    const filled = compatible.reduce((all, placement) => all & placement, -1)
    const possible = compatible.reduce((any, placement) => any | placement, 0)
    const forced: { index: number; value: 1 | 2 }[] = []
    line.indexes.forEach((index, offset) => {
      if (board[index]) return
      const bit = 1 << offset
      if (filled & bit) forced.push({ index, value: 1 })
      else if (!(possible & bit)) forced.push({ index, value: 2 })
    })
    if (!forced.length) continue
    const hasMarks = line.indexes.some(index => board[index] !== 0)
    // Prefer a line the player has already touched, then the most constrained
    // line. A later line only wins when it is genuinely easier to explain.
    const score = (hasMarks ? 10_000 : 0) + (100 - Math.min(100, compatible.length)) * 10 + Math.min(9, forced.length)
    if (score <= bestScore) continue
    const technique: HintTechnique = compatible.length === 1
      ? compatible[0] === 0 ? 'empty'
        : line.indexes.every((_, offset) => compatible[0] & (1 << offset)) ? 'full' : 'single'
      : forced[0].value === 2 ? 'unreachable' : hasMarks ? 'marks' : 'overlap'
    best = { orientation: line.orientation, line: line.line, indexes: line.indexes, technique, width, forced }
    bestScore = score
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
