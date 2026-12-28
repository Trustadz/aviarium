import assert from 'node:assert/strict'
import test from 'node:test'
import { fromPicture } from './puzzles.js'
import { nonogramBoardKey, nonogramPuzzleContent, nonogramQuickBoards, parseNonogramBoard } from './leaderboards.js'
import type { ColorPuzzle } from './puzzles.js'

const puzzle = { rows: [[1], [1], [1], [1], [1]], columns: [[1], [1], [1], [1], [1]] }
const solvable = fromPicture(['..#..', '..#..', '#####', '..#..', '..#..'])
const colorPuzzle: ColorPuzzle = { colors: ['blue'], rows: [[{ length: 1, color: 'blue' as const }], [{ length: 1, color: 'blue' as const }], [{ length: 1, color: 'blue' as const }], [{ length: 1, color: 'blue' as const }], [{ length: 1, color: 'blue' as const }]], columns: [[{ length: 1, color: 'blue' as const }], [{ length: 1, color: 'blue' as const }], [{ length: 1, color: 'blue' as const }], [{ length: 1, color: 'blue' as const }], [{ length: 1, color: 'blue' as const }]] }

test('Classic results use measured tier boards and Color keeps its own boards', () => {
  assert.deepEqual(nonogramBoardKey({ id: 'nonograms-quick-v2', revision: 1, source: 'Generated',
    difficulty: 'Medium', content: puzzle, generatorVersion: 2 }),
  { key: 'quick:medium', kind: 'quick', meta: { difficulty: 'Medium' } })
  // A v1 Classic level is graded with the new rules instead of using its old label.
  assert.deepEqual(nonogramBoardKey({ id: 'nonograms-quick-old', revision: 1, source: 'Generated',
    difficulty: 'Hard', content: solvable, generatorVersion: 1 }),
  { key: 'quick:easy', kind: 'quick', meta: { difficulty: 'Easy' } })
  assert.deepEqual(nonogramBoardKey({ id: 'nonograms-egg', revision: 2, source: 'Built-in', content: puzzle }),
    { key: 'level:nonograms-egg:2', kind: 'level', meta: {}, levelId: 'nonograms-egg', levelRevision: 2 })
  assert.deepEqual(nonogramBoardKey({ id: 'nonograms-quick-color', revision: 1, source: 'Generated',
    difficulty: 'Medium', content: colorPuzzle, generatorVersion: 1 }), { key: 'quick:color:5:Medium', kind: 'quick',
    meta: { size: 5, difficulty: 'Medium', variation: 'color', variationLabel: 'Color' } })
  assert.equal(nonogramQuickBoards.length, 14)
})

test('retired size boards are not accepted, while tier and Color keys are', () => {
  assert.equal(parseNonogramBoard('quick:10:Hard'), undefined)
  assert.equal(parseNonogramBoard('quick:5:Easy'), undefined)
  assert.deepEqual(parseNonogramBoard('quick:genius'), { key: 'quick:genius', kind: 'quick', meta: { difficulty: 'Genius' } })
  assert.deepEqual(parseNonogramBoard('quick:color:15:Hard'), { key: 'quick:color:15:Hard', kind: 'quick',
    meta: { size: 15, difficulty: 'Hard', variation: 'color', variationLabel: 'Color' } })
  assert.equal(parseNonogramBoard('quick:color:15:Extreme'), undefined)
  assert.equal(parseNonogramBoard('level:nonograms-egg:0'), undefined)
})

test('canonical clue content distinguishes different puzzles', () => {
  const other = { rows: [[2], [1]], columns: [[1], [1]] }
  assert.notEqual(nonogramPuzzleContent(puzzle), nonogramPuzzleContent(other))
  assert.equal(nonogramPuzzleContent(puzzle), '1;1;1;1;1|1;1;1;1;1')
  assert.ok(nonogramPuzzleContent(colorPuzzle).startsWith('color|'))
})
