import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clues, fillsFitClues, findHint, hintLineDeduction, lineMatchesClues, matchesClues, randomDifficulties, randomPuzzle,
  randomSizes, solveByDeduction, starterPack, type Cell, type Puzzle,
} from './puzzles.js'

test('clues encode separate runs and empty lines', () => {
  assert.deepEqual(clues([1, 1, 2, 1, 0]), [2, 1])
  assert.deepEqual(clues([0, 2]), [0])
})

test('clue feedback detects incompatible fills and ignores blank marks', () => {
  assert.equal(fillsFitClues([0, 1, 0, 1, 0], [1]), false)
  assert.equal(fillsFitClues([0, 1, 1, 0, 0], [1, 1]), false)
  assert.equal(fillsFitClues([2, 1, 2, 1, 2], [1, 1]), true)
  assert.equal(fillsFitClues([2, 2, 2, 2, 2], [5]), true)
  assert.equal(fillsFitClues([0, 1, 0, 0, 0], [0]), false)
})

test('a line is fulfilled when its filled runs match the clues, wherever they sit', () => {
  assert.equal(lineMatchesClues([1, 1, 1, 0, 0, 0, 0, 0, 0, 0], [3]), true)
  assert.equal(lineMatchesClues([0, 0, 1, 1, 1, 0, 0, 0, 0, 0], [3]), true)
  assert.equal(lineMatchesClues([2, 1, 2, 2, 2], [1]), true)
  assert.equal(lineMatchesClues([1, 0, 1, 1], [1, 2]), true)
  assert.equal(lineMatchesClues([0, 1, 0, 1, 0], [1]), false)
  assert.equal(lineMatchesClues([1, 1, 0, 1], [1, 2]), false)
  assert.equal(lineMatchesClues([1, 1, 1, 1, 0], [3]), false)
  assert.equal(lineMatchesClues([2, 2, 2, 2, 2], [0]), true)
  assert.equal(lineMatchesClues([0, 0, 0, 0, 0], [5]), false)
})

test('deduction neither guesses at ambiguous clues nor accepts contradictory ones', () => {
  assert.equal(solveByDeduction({ rows: [[1], [1]], columns: [[1], [1]] }), undefined)
  assert.equal(solveByDeduction({ rows: [[2], [0]], columns: [[2], [0]] }), undefined)
})

test('all five pack puzzles solve by deduction without explicit blank marks', () => {
  assert.equal(starterPack.puzzles.length, 5)
  for (const { id, puzzle } of starterPack.puzzles) {
    const result = solveByDeduction(puzzle)
    assert.ok(result, id)
    assert.ok(matchesClues(puzzle, result.cells.map(cell => cell === 1 ? 1 : 0)), id)
  }
})

test('hints report the overlap shared by every legal line placement', () => {
  const puzzle: Puzzle = {
    rows: Array.from({ length: 10 }, () => [7]),
    columns: Array.from({ length: 10 }, () => [7]),
  }
  const hint = findHint(puzzle, Array<Cell>(100).fill(0))
  assert.equal(hint.kind, 'deduction')
  if (hint.kind !== 'deduction') return
  assert.equal(hint.deduction.orientation, 'row')
  assert.equal(hint.deduction.line, 0)
  assert.equal(hint.deduction.technique, 'overlap')
  assert.deepEqual(hint.deduction.forced, [
    { index: 3, value: 1 }, { index: 4, value: 1 }, { index: 5, value: 1 }, { index: 6, value: 1 },
  ])
})

test('hints explain a line with only one remaining placement', () => {
  const puzzle: Puzzle = {
    rows: Array.from({ length: 10 }, () => [7]),
    columns: Array.from({ length: 10 }, () => [7]),
  }
  const board = Array<Cell>(100).fill(0)
  board[0] = 1
  const hint = findHint(puzzle, board)
  assert.equal(hint.kind, 'deduction')
  if (hint.kind !== 'deduction') return
  assert.equal(hint.deduction.orientation, 'row')
  assert.equal(hint.deduction.technique, 'single')
  assert.deepEqual(hint.deduction.forced, [
    { index: 1, value: 1 }, { index: 2, value: 1 }, { index: 3, value: 1 },
    { index: 4, value: 1 }, { index: 5, value: 1 }, { index: 6, value: 1 },
    { index: 7, value: 2 }, { index: 8, value: 2 }, { index: 9, value: 2 },
  ])
})

test('hints use marks to narrow a line that still has several placements', () => {
  const puzzle: Puzzle = {
    rows: Array.from({ length: 10 }, () => [7]),
    columns: Array.from({ length: 10 }, () => [7]),
  }
  const board = Array<Cell>(100).fill(0)
  board[0] = 2
  const hint = findHint(puzzle, board)
  assert.equal(hint.kind, 'deduction')
  if (hint.kind !== 'deduction') return
  assert.equal(hint.deduction.orientation, 'row')
  assert.equal(hint.deduction.technique, 'marks')
  assert.deepEqual(hint.deduction.forced, [
    { index: 3, value: 1 }, { index: 4, value: 1 }, { index: 5, value: 1 },
    { index: 6, value: 1 }, { index: 7, value: 1 },
  ])
})

test('hints recognize a full line and an empty line as single placements', () => {
  const full: Puzzle = {
    rows: Array.from({ length: 5 }, () => [5]),
    columns: Array.from({ length: 5 }, () => [5]),
  }
  const fullHint = findHint(full, Array<Cell>(25).fill(0))
  assert.equal(fullHint.kind, 'deduction')
  if (fullHint.kind !== 'deduction') return
  assert.equal(fullHint.deduction.technique, 'full')
  assert.deepEqual(fullHint.deduction.forced, [
    { index: 0, value: 1 }, { index: 1, value: 1 }, { index: 2, value: 1 },
    { index: 3, value: 1 }, { index: 4, value: 1 },
  ])

  const empty: Puzzle = {
    rows: Array.from({ length: 5 }, () => [0]),
    columns: Array.from({ length: 5 }, () => [0]),
  }
  const emptyHint = findHint(empty, Array<Cell>(25).fill(0))
  assert.equal(emptyHint.kind, 'deduction')
  if (emptyHint.kind !== 'deduction') return
  assert.equal(emptyHint.deduction.technique, 'empty')
  assert.ok(emptyHint.deduction.forced.every(cell => cell.value === 2))
})

test('hints report a line that conflicts with its marks', () => {
  const puzzle: Puzzle = {
    rows: Array.from({ length: 5 }, () => [1]),
    columns: Array.from({ length: 5 }, () => [1]),
  }
  const board = Array<Cell>(25).fill(0)
  board[0] = 1
  board[1] = 1
  const hint = findHint(puzzle, board)
  assert.equal(hint.kind, 'conflict')
  if (hint.kind !== 'conflict') return
  assert.equal(hint.conflict.orientation, 'row')
  assert.equal(hint.conflict.line, 0)
})

test('the per-line hint helper recomputes the chosen line for hints and validation', () => {
  const puzzle: Puzzle = {
    rows: Array.from({ length: 10 }, () => [7]),
    columns: Array.from({ length: 10 }, () => [7]),
  }
  const board = Array<Cell>(100).fill(0)
  const found = findHint(puzzle, board)
  assert.equal(found.kind, 'deduction')
  if (found.kind !== 'deduction') return
  const line = hintLineDeduction(puzzle, board, found.deduction.orientation, found.deduction.line)
  assert.equal(line?.kind, 'deduction')
  if (line?.kind !== 'deduction') return
  assert.deepEqual(line.deduction, found.deduction)
  assert.equal(line.placements, 4)

  // A mark inside the line changes its recomputed deduction.
  const changed = [...board]
  changed[0] = 1
  const changedLine = hintLineDeduction(puzzle, changed, 'row', 0)
  assert.equal(changedLine?.kind, 'deduction')
  if (changedLine?.kind === 'deduction') {
    assert.equal(changedLine.deduction.technique, 'single')
    assert.notDeepEqual(changedLine.deduction.forced, found.deduction.forced)
  }
})

test('the per-line hint helper reports lines without forced cells, conflicts and bad geometry', () => {
  const puzzle: Puzzle = {
    rows: Array.from({ length: 5 }, () => [1]),
    columns: Array.from({ length: 5 }, () => [1]),
  }
  const board = Array<Cell>(25).fill(0)
  assert.equal(hintLineDeduction(puzzle, board, 'row', 0)?.kind, 'none')
  assert.equal(hintLineDeduction(puzzle, board, 'column', 4)?.kind, 'none')
  assert.equal(hintLineDeduction(puzzle, board, 'row', 5), undefined)
  assert.equal(hintLineDeduction(puzzle, board, 'column', -1), undefined)
  assert.equal(hintLineDeduction(puzzle, board.slice(0, 5), 'row', 0), undefined)
  assert.equal(hintLineDeduction(puzzle, board, 'diagonal' as 'row', 0), undefined)
  const conflict = [...board]
  conflict[0] = 1
  conflict[1] = 1
  const result = hintLineDeduction(puzzle, conflict, 'row', 0)
  assert.equal(result?.kind, 'conflict')
  if (result?.kind === 'conflict') {
    assert.equal(result.line.orientation, 'row')
    assert.equal(result.line.line, 0)
    assert.deepEqual(result.line.indexes, [0, 1, 2, 3, 4])
  }
})

test('applying one forced square at a time solves a deducible puzzle', () => {
  const puzzle = starterPack.puzzles[0].puzzle
  const board: number[] = Array(puzzle.rows.length * puzzle.columns.length).fill(0)
  for (let step = 0; step < board.length + 1 && !matchesClues(puzzle, board as Cell[]); step++) {
    const hint = findHint(puzzle, board)
    assert.equal(hint.kind, 'deduction', 'a deducible puzzle always offers a forced square until it is solved')
    if (hint.kind !== 'deduction') return
    const force = hint.deduction.forced[0]
    assert.equal(board[force.index], 0)
    board[force.index] = force.value
  }
  assert.ok(matchesClues(puzzle, board as Cell[]))
})

test('random puzzles match every requested size and difficulty', () => {
  let seed = 42
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const puzzles = new Set<string>()
  for (const size of randomSizes) {
    for (const difficulty of randomDifficulties) {
      for (let index = 0; index < 8; index++) {
        const puzzle = randomPuzzle({ size, difficulty }, random)
        assert.ok(puzzle)
        assert.equal(puzzle.rows.length, size)
        assert.equal(puzzle.columns.length, size)
        const passes = solveByDeduction(puzzle)?.passes
        assert.ok(passes)
        const [medium, hard] = size === 5 ? [2, 3] : size === 10 ? [3, 5] : [4, 6]
        assert.equal(passes >= hard ? 'Hard' : passes >= medium ? 'Medium' : 'Easy', difficulty)
        puzzles.add(JSON.stringify(puzzle))
      }
    }
  }
  assert.equal(puzzles.size, 8 * randomSizes.length * randomDifficulties.length)
  assert.equal(randomPuzzle({ size: 10, difficulty: 'Hard' }, () => 0), undefined)
})
