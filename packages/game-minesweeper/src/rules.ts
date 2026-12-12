import { GameRuleError } from '../../game-sdk/src/game.js'
import { createRandom } from './random.js'
import type {
  MinesweeperContent, MinesweeperDifficulty, MinesweeperPreset,
} from './types.js'

export const minesweeperRulesVersion = 1
export const minesweeperSaveFormat = 2

export const minesweeperPresets: Record<MinesweeperDifficulty, MinesweeperPreset> = {
  easy: { key: 'easy', label: 'Easy', width: 9, height: 9, mineCount: 10 },
  medium: { key: 'medium', label: 'Medium', width: 16, height: 16, mineCount: 40 },
  hard: { key: 'hard', label: 'Hard', width: 20, height: 16, mineCount: 60 },
  extreme: { key: 'extreme', label: 'Extreme', width: 30, height: 16, mineCount: 99 },
  genius: { key: 'genius', label: 'Genius', width: 30, height: 20, mineCount: 140 },
}

export function presetFor(difficulty: MinesweeperDifficulty): MinesweeperPreset {
  return minesweeperPresets[difficulty]
}

/** Recover the difficulty key from a stored level without trusting its title. */
export function difficultyForContent(content: Pick<MinesweeperContent, 'width' | 'height' | 'mineCount'>) {
  return (Object.values(minesweeperPresets) as readonly MinesweeperPreset[])
    .find(preset => preset.width === content.width && preset.height === content.height &&
      preset.mineCount === content.mineCount)?.key
}

export function areaOf(content: Pick<MinesweeperContent, 'width' | 'height'>) {
  return content.width * content.height
}

export function neighbors(content: Pick<MinesweeperContent, 'width' | 'height'>, cell: number): number[] {
  const { width, height } = content
  const column = cell % width
  const row = Math.floor(cell / width)
  const result: number[] = []
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (!dx && !dy) continue
      const x = column + dx
      const y = row + dy
      if (x >= 0 && x < width && y >= 0 && y < height) result.push(y * width + x)
    }
  }
  return result
}

export function adjacentMines(mines: ReadonlySet<number>, content: Pick<MinesweeperContent, 'width' | 'height'>, cell: number) {
  let count = 0
  for (const neighbor of neighbors(content, cell)) if (mines.has(neighbor)) count += 1
  return count
}

function shuffledCells(content: Pick<MinesweeperContent, 'width' | 'height'>, random: () => number) {
  const cells = Array.from({ length: areaOf(content) }, (_, index) => index)
  for (let index = cells.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const value = cells[index]!
    cells[index] = cells[swap]!
    cells[swap] = value
  }
  return cells
}

/** Pure, seed-derived mine layout. Sorted so equal boards serialize equally. */
export function generateMines(seed: string, difficulty: MinesweeperDifficulty, version: number, salt = '') {
  const preset = presetFor(difficulty)
  const content = { width: preset.width, height: preset.height }
  const random = createRandom(seed, version, 'board|' + difficulty + (salt ? '|' + salt : ''))
  return shuffledCells(content, random).slice(0, preset.mineCount).sort((left, right) => left - right)
}

/**
 * A first reveal always opens a safe 3 × 3 neighborhood. Mines in that
 * neighborhood are relocated to free cells outside it, using a deterministic
 * stream keyed by the seed, difficulty, version and the clicked cell. The
 * server repeats this exact transformation, so a forged opening is rejected.
 */
export function openingMines(content: MinesweeperContent, firstClick: number,
  seed: string, version: number, difficulty: MinesweeperDifficulty) {
  const canonical = new Set(content.mines)
  const safe = new Set([firstClick, ...neighbors(content, firstClick)])
  const moving = content.mines.filter(cell => safe.has(cell))
  if (!moving.length) return [...content.mines].sort((left, right) => left - right)

  const blocked = new Set([...canonical, ...safe])
  const candidates = Array.from({ length: areaOf(content) }, (_, index) => index)
    .filter(cell => !blocked.has(cell))
  if (candidates.length < moving.length)
    throw new GameRuleError('minesweeper_level_invalid')

  const random = createRandom(seed, version, 'opening|' + difficulty + '|' + firstClick)
  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const value = candidates[index]!
    candidates[index] = candidates[swap]!
    candidates[swap] = value
  }

  const adjusted = new Set(content.mines)
  for (const cell of moving) adjusted.delete(cell)
  for (let index = 0; index < moving.length; index += 1) adjusted.add(candidates[index]!)
  return [...adjusted].sort((left, right) => left - right)
}

export type MinesweeperMoveKind = 'reveal' | 'flag' | 'chord'

export interface MinesweeperMove {
  kind: MinesweeperMoveKind
  cell: number
}

const kinds: readonly MinesweeperMoveKind[] = ['reveal', 'flag', 'chord']

/** Encode an action into the compact integer move log. */
export function encodeMove(kind: MinesweeperMoveKind, cell: number, area: number) {
  return kinds.indexOf(kind) * area + cell
}

export function decodeMove(value: number, area: number): MinesweeperMove {
  if (!Number.isInteger(value) || value < 0 || value >= kinds.length * area)
    throw new GameRuleError('minesweeper_move_invalid')
  return { kind: kinds[Math.floor(value / area)]!, cell: value % area }
}

export interface MinesweeperState {
  mines: ReadonlySet<number>
  revealed: ReadonlySet<number>
  flags: ReadonlySet<number>
  exploded: number | null
  won: boolean
  firstClick: number | null
}

export function initialMinesweeperState(): MinesweeperState {
  return { mines: new Set(), revealed: new Set(), flags: new Set(), exploded: null, won: false, firstClick: null }
}

export function minesweeperTerminal(state: Pick<MinesweeperState, 'won' | 'exploded'>) {
  return state.won || state.exploded !== null
}

export function clearedSafeCells(state: Pick<MinesweeperState, 'mines' | 'revealed'>) {
  let cleared = 0
  for (const cell of state.revealed) if (!state.mines.has(cell)) cleared += 1
  return cleared
}

function revealFlood(content: MinesweeperContent, mines: ReadonlySet<number>,
  revealed: Set<number>, flags: ReadonlySet<number>, start: number) {
  const stack = [start]
  while (stack.length) {
    const cell = stack.pop()!
    if (revealed.has(cell) || flags.has(cell)) continue
    revealed.add(cell)
    if (adjacentMines(mines, content, cell) === 0) {
      for (const neighbor of neighbors(content, cell)) {
        if (!revealed.has(neighbor) && !flags.has(neighbor)) stack.push(neighbor)
      }
    }
  }
}

/**
 * Apply one meaningful action. Throws `minesweeper_move_invalid` for an action
 * the rules do not allow, so replay and the server validator fail closed.
 */
export function applyMinesweeperMove(content: MinesweeperContent, seed: string, version: number,
  difficulty: MinesweeperDifficulty, state: MinesweeperState, move: MinesweeperMove): MinesweeperState {
  const area = areaOf(content)
  if (!Number.isInteger(move.cell) || move.cell < 0 || move.cell >= area)
    throw new GameRuleError('minesweeper_move_invalid')
  if (minesweeperTerminal(state)) throw new GameRuleError('minesweeper_move_invalid')

  if (move.kind === 'flag') {
    if (state.revealed.has(move.cell)) throw new GameRuleError('minesweeper_move_invalid')
    const flags = new Set(state.flags)
    if (flags.has(move.cell)) flags.delete(move.cell)
    else flags.add(move.cell)
    return { ...state, flags }
  }

  if (move.kind === 'reveal') {
    if (state.revealed.has(move.cell) || state.flags.has(move.cell))
      throw new GameRuleError('minesweeper_move_invalid')
    const firstClick = state.firstClick ?? move.cell
    const mines = state.firstClick === null
      ? new Set(openingMines(content, move.cell, seed, version, difficulty))
      : state.mines
    const revealed = new Set(state.revealed)
    if (mines.has(move.cell)) {
      revealed.add(move.cell)
      return { ...state, mines, firstClick, revealed, exploded: move.cell, won: false }
    }
    revealFlood(content, mines, revealed, state.flags, move.cell)
    const won = clearedSafeCells({ mines, revealed }) === area - mines.size
    return { ...state, mines, firstClick, revealed, won }
  }

  // Chord: a revealed number with exactly that many flagged neighbours opens
  // every other hidden neighbour. It can still hit a mine.
  if (!state.revealed.has(move.cell)) throw new GameRuleError('minesweeper_move_invalid')
  const count = adjacentMines(state.mines, content, move.cell)
  if (count === 0) throw new GameRuleError('minesweeper_move_invalid')
  const around = neighbors(content, move.cell)
  const flags = around.filter(cell => state.flags.has(cell)).length
  if (flags !== count) throw new GameRuleError('minesweeper_move_invalid')
  const hidden = around.filter(cell => !state.revealed.has(cell) && !state.flags.has(cell))
  if (!hidden.length) throw new GameRuleError('minesweeper_move_invalid')

  const revealed = new Set(state.revealed)
  for (const cell of hidden) {
    if (state.mines.has(cell)) {
      revealed.add(cell)
      return { ...state, revealed, exploded: cell, won: false }
    }
    revealFlood(content, state.mines, revealed, state.flags, cell)
  }
  const won = clearedSafeCells({ mines: state.mines, revealed }) === area - state.mines.size
  return { ...state, revealed, won }
}

export function replayMinesweeper(content: MinesweeperContent, seed: string, version: number,
  difficulty: MinesweeperDifficulty, moves: readonly number[]) {
  let state = initialMinesweeperState()
  for (const value of moves) {
    const move = decodeMove(value, areaOf(content))
    state = applyMinesweeperMove(content, seed, version, difficulty, state, move)
  }
  return state
}

export function sortedCells(cells: ReadonlySet<number>) {
  return [...cells].sort((left, right) => left - right)
}

export function sameCells(left: readonly number[], right: ReadonlySet<number>) {
  return left.length === right.size && left.every(cell => right.has(cell))
}

export function countFlags(state: Pick<MinesweeperState, 'flags'>) {
  return state.flags.size
}
