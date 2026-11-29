import type { Difficulty } from '../../game-sdk/src/index.js'
import { gradePuzzle } from './logic.js'
import { miniQuickPlayGrids } from './mini-quick-play-grids.js'
import { quickPlayGrids } from './quick-play-grids.js'
import type { SudokuSize } from './rules.js'
import { seeded } from './solver.js'

export { quickPlayVersion } from './contracts.js'

export function generateQuickPuzzle(seed: string, difficulty: Difficulty, size?: SudokuSize) {
  // Keep the grid pools, tactics and permutation algorithm fixed for this version.
  const random = seeded(seed)
  function shuffle<T>(source: readonly T[]) {
    const list = [...source]
    for (let index = list.length - 1; index > 0; index--) {
      const swap = Math.floor(random() * (index + 1))
      ;[list[index], list[swap]] = [list[swap], list[index]]
    }
    return list
  }
  if (size === 6) {
    const grade = difficulty === 'Easy' ? 'Easy' : 'Medium'
    const grids = shuffle(miniQuickPlayGrids[grade])
    const order = (blocks: number, width: number) =>
      shuffle(Array.from({ length: blocks }, (_, index) => index)).flatMap(block =>
        shuffle(Array.from({ length: width }, (_, index) => block * width + index)))
    for (const base of grids) {
      const rows = order(3, 2)
      const cols = order(2, 3)
      const digits = [0, ...shuffle([1, 2, 3, 4, 5, 6])]
      const grid = rows.flatMap(row => cols.map(col => digits[Number(base[row * 6 + col])]))
      if (gradePuzzle(grid).difficulty === grade) return grid.join('')
    }
    return grids[0]
  }

  const grids = shuffle(quickPlayGrids[difficulty])
  const groups = [0, 1, 2]
  const order = () => shuffle(groups).flatMap(group => shuffle(groups).map(index => group * 3 + index))
  for (const base of grids) {
    const rows = order()
    const cols = order()
    const digits = [0, ...shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9])]
    const grid = rows.flatMap(row => cols.map(col => digits[Number(base[row * 9 + col])]))
    // Symmetries preserve uniqueness. Tie-breaking between logical steps can change the grade.
    if (gradePuzzle(grid).difficulty === difficulty) return grid.join('')
  }
  return grids[0]
}
