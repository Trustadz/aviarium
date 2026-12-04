import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sudokuGeometry } from '../../../packages/sudoku/src/rules.js'
import { sudokuCompletionWave, sudokuPulseDurationMs } from './sudoku-completion.js'

for (const size of [6, 9] as const) {
  const { cells, row, column, boxHeight, boxWidth, units, indexes } = sudokuGeometry(size)
  const solution = cells.map(cell => (row(cell) * boxWidth + Math.floor(row(cell) / boxHeight) + column(cell)) % size + 1)

  test(`${size}×${size} Sudoku pulses only newly completed units and merges overlaps`, () => {
    const origin = size + 1
    const region = new Set(indexes[origin].flatMap(index => units[index]))
    const after = solution.map((digit, cell) => region.has(cell) ? digit : 0)
    const before = [...after]
    before[origin] = 0

    const wave = sudokuCompletionWave(before, after, false, false)
    assert.ok(wave)
    assert.deepEqual(new Set(wave.delays.keys()), region)
    assert.equal(wave.delays.get(origin), 0)
    assert.ok(wave.delays.get(size - 1 + size)! > wave.delays.get(origin + 1)!)
    assert.equal(sudokuCompletionWave(after, after, false, false), undefined)
    assert.equal(sudokuCompletionWave(after, before, false, false), undefined)
    const wrong = [...after]
    wrong[origin] = after[origin + 1]
    assert.equal(sudokuCompletionWave(before, wrong, false, false), undefined)
  })

  test(`${size}×${size} Sudoku sends a full-board wave before the results`, () => {
    const before = [...solution]
    before[0] = 0
    const wave = sudokuCompletionWave(before, solution, false, true)
    assert.ok(wave?.solved)
    assert.equal(wave.delays.size, cells.length)
    assert.equal(wave.delays.get(0), 0)
    assert.equal(wave.durationMs, sudokuPulseDurationMs + wave.delays.get(cells.length - 1)!)
  })
}
