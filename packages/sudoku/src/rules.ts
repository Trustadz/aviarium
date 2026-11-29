import type { GameRules } from '../../game-sdk/src/index.js'

export const bit = (digit: number) => 1 << (digit - 1)
export type SudokuSize = 6 | 9
export const sudokuSize = (length: number): SudokuSize => length === 36 ? 6 : 9

function geometry(size: SudokuSize, boxHeight: number) {
  const boxWidth = 3
  const cells = Array.from({ length: size * size }, (_, cell) => cell)
  const row = (cell: number) => Math.floor(cell / size)
  const column = (cell: number) => cell % size
  const box = (cell: number) => (size / boxWidth) * Math.floor(row(cell) / boxHeight) + Math.floor(column(cell) / boxWidth)
  const indexes = cells.map(cell => [row(cell), size + column(cell), 2 * size + box(cell)])
  const units = Array.from({ length: 3 * size }, (_, index) => cells.filter(cell => indexes[cell].includes(index)))
  const peers = indexes.map((groups, cell) => [...new Set(groups.flatMap(index => units[index]))].filter(other => other !== cell))
  return { size, boxHeight, boxWidth, full: (1 << size) - 1, cells, row, column, box, indexes, units, peers }
}

const classic = geometry(9, 3)
const mini = geometry(6, 2)
export const sudokuGeometry = (size: SudokuSize) => size === 6 ? mini : classic
export const { cells, row, column, box, units } = classic
export const SIZE = 81
export const FULL = classic.full

export const diagonals = [cells.filter(cell => row(cell) === column(cell)),
  cells.filter(cell => row(cell) + column(cell) === 8)]
export const onDiagonal = (cell: number) => diagonals.some(unit => unit.includes(cell))
export const peers = classic.peers
const diagonalPeers = peers.map((standard, cell) =>
  [...new Set([...standard, ...diagonals.filter(unit => unit.includes(cell)).flat()])].filter(other => other !== cell))
export const peerGroups = (diagonal: boolean, size: SudokuSize = 9) =>
  diagonal && size === 9 ? diagonalPeers : sudokuGeometry(size).peers

export function parseGrid(text: string): number[] | undefined {
  const normalized = text.replace(/[\s|+\-]/g, '').replace(/\./g, '0')
  return /^(?:[0-9]{81}|[0-6]{36})$/.test(normalized) ? Array.from(normalized, Number) : undefined
}

export function conflicts(grid: readonly number[], diagonal = false): Set<number> {
  const { size, cells } = sudokuGeometry(sudokuSize(grid.length))
  const groups = peerGroups(diagonal, size)
  return new Set(cells.filter(cell => grid[cell] && groups[cell].some(other => grid[cell] === grid[other])))
}

export interface Board { entries: number[]; notes: number[] }
export interface Move { cell: number; digit: number; note?: boolean; autoNoteDeletion?: boolean }

export function candidateMasks(entries: readonly number[], diagonal = false): number[] {
  const { size, cells, full } = sudokuGeometry(sudokuSize(entries.length))
  const groups = peerGroups(diagonal, size)
  return cells.map(cell => entries[cell] ? 0 : groups[cell].reduce((mask, peer) =>
    entries[peer] ? mask & ~bit(entries[peer]) : mask, full))
}

function boardRules(size: SudokuSize, diagonal: boolean, ruleset: number): GameRules<readonly number[], Board, Move, readonly number[]> {
  const { cells } = sudokuGeometry(size)
  const groups = peerGroups(diagonal, size)
  return {
    ruleset,
    saveFormat: 1,
    create: level => ({ entries: [...level], notes: cells.map(() => 0) }),
    apply(level, state, { cell, digit, note, autoNoteDeletion = true }) {
      if (!Number.isInteger(cell) || cell < 0 || cell >= cells.length || level[cell] ||
          !Number.isInteger(digit) || digit < 0 || digit > size) return state
      if (note && digit) {
        if (state.entries[cell]) return state
        const notes = [...state.notes]
        notes[cell] ^= bit(digit)
        return { ...state, notes }
      }
      if (state.entries[cell] === digit && !state.notes[cell]) return state
      const entries = [...state.entries]
      const notes = [...state.notes]
      entries[cell] = digit
      notes[cell] = 0
      if (digit && autoNoteDeletion) for (const peer of groups[cell]) notes[peer] &= ~bit(digit)
      return { entries, notes }
    },
    verify(level, candidate) {
      return candidate.length === cells.length && cells.every(cell =>
        Number.isInteger(candidate[cell]) && candidate[cell] >= 1 && candidate[cell] <= size &&
        (!level[cell] || candidate[cell] === level[cell])) && conflicts(candidate, diagonal).size === 0
    },
  }
}

export const rules = boardRules(9, false, 1)
const diagonalRules = boardRules(9, true, 2)
const miniRules = boardRules(6, false, 3)
export const rulesFor = (diagonal: boolean, size: SudokuSize = 9) => size === 6 ? miniRules : diagonal ? diagonalRules : rules
