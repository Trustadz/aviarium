import { conflicts, sudokuGeometry, sudokuSize } from '../../../packages/sudoku/src/rules.js'

export const sudokuPulseDurationMs = 420

export function sudokuCompletionWave(before: readonly number[], after: readonly number[], diagonal: boolean, solved: boolean) {
  const { cells, row, column, size, units } = sudokuGeometry(sudokuSize(after.length))
  const placed = cells.filter(cell => after[cell] > 0 && after[cell] !== before[cell])
  if (!placed.length) return

  const delays = new Map<number, number>()
  function addWave(region: readonly number[], origins: readonly number[]) {
    for (const cell of region) {
      const distance = Math.min(...origins.map(origin =>
        Math.abs(row(cell) - row(origin)) + Math.abs(column(cell) - column(origin))))
      delays.set(cell, Math.min(delays.get(cell) ?? Infinity, distance * 27))
    }
  }

  if (solved) {
    const center = Math.floor(size / 2) * (size + 1)
    addWave(cells, placed.length === 1 ? placed : [center])
  } else {
    const beforeConflicts = conflicts(before, diagonal)
    const afterConflicts = conflicts(after, diagonal)
    for (const unit of units) {
      const origins = placed.filter(cell => unit.includes(cell))
      if (origins.length && unit.every(cell => after[cell] && !afterConflicts.has(cell)) &&
          unit.some(cell => !before[cell] || beforeConflicts.has(cell))) {
        addWave(unit, origins)
      }
    }
  }
  if (delays.size) return { delays, solved, durationMs: sudokuPulseDurationMs + Math.max(...delays.values()) }
}
