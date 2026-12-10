import { GameRuleError } from '../../game-sdk/src/game.js'

/** The five public difficulty tiers, easiest first. */
export const sokobanTiers = ['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'] as const
export type SokobanTier = (typeof sokobanTiers)[number]

export const sokobanRulesVersion = 1
export const sokobanMaxWidth = 10
/** Content width includes the two wall columns; playable width is capped at 8. */
export const sokobanMaxPlayableWidth = 8
export const sokobanMaxHeight = 12
export const sokobanMaxCells = sokobanMaxWidth * sokobanMaxHeight
export const sokobanMinBoxes = 2
export const sokobanMaxBoxes = 8

export const sokobanDirections = ['up', 'down', 'left', 'right'] as const
export type SokobanDirection = (typeof sokobanDirections)[number]

/** A visible Sokoban board. `rows` is the persisted, human-readable form. */
export interface SokobanContent {
  width: number
  height: number
  /** Row-major rows of `#` wall, ` ` floor, `.` target, `$` box, `*` box on
   *  target, `@` player, `+` player on target. */
  rows: string[]
}

/** A mutable-in-spirit, parsed board. The game never mutates these sets. */
export interface SokobanBoard {
  width: number
  height: number
  rows: readonly string[]
  walls: ReadonlySet<number>
  targets: ReadonlySet<number>
  floor: readonly number[]
  player: number
  boxes: readonly number[]
  boxSet: ReadonlySet<number>
}

export interface SokobanState {
  player: number
  /** Sorted box indices. */
  boxes: readonly number[]
}

export interface SokobanMoveResult {
  state: SokobanState
  pushed: boolean
}

export interface SokobanReplay {
  state: SokobanState
  moves: number
  pushes: number
  solved: boolean
}

const opposite: Record<SokobanDirection, SokobanDirection> = {
  up: 'down', down: 'up', left: 'right', right: 'left',
}

export function sokobanRow(cell: number, width: number) {
  return Math.floor(cell / width)
}

export function sokobanColumn(cell: number, width: number) {
  return cell % width
}

/** The adjacent index in a direction, or undefined at the board edge. */
export function sokobanStep(cell: number, direction: SokobanDirection, width: number, height: number): number | undefined {
  const row = sokobanRow(cell, width)
  const column = sokobanColumn(cell, width)
  if (direction === 'up') return row > 0 ? cell - width : undefined
  if (direction === 'down') return row + 1 < height ? cell + width : undefined
  if (direction === 'left') return column > 0 ? cell - 1 : undefined
  return column + 1 < width ? cell + 1 : undefined
}

export function sokobanOpposite(direction: SokobanDirection) {
  return opposite[direction]
}

function rowsFromSets(board: SokobanBoard): string[] {
  const cells = Array.from({ length: board.width * board.height }, () => '#')
  for (const cell of board.floor) cells[cell] = ' '
  for (const target of board.targets) cells[target] = '.'
  for (const box of board.boxes) cells[box] = board.targets.has(box) ? '*' : '$'
  cells[board.player] = board.targets.has(board.player) ? '+' : '@'
  return Array.from({ length: board.height }, (_, row) =>
    cells.slice(row * board.width, (row + 1) * board.width).join(''))
}

/** Structural issue code, or undefined when the rows describe a valid board. */
export function sokobanContentIssue(content: SokobanContent): string | undefined {
  const { width, height, rows } = content
  if (!Number.isInteger(width) || !Number.isInteger(height)) return 'sokoban_level_invalid'
  if (width < 5 || height < 5) return 'sokoban_level_invalid'
  if (width > sokobanMaxWidth || height > sokobanMaxHeight || width * height > sokobanMaxCells)
    return 'sokoban_level_unsupported'
  if (!Array.isArray(rows) || rows.length !== height) return 'sokoban_level_invalid'
  if (rows.some(row => typeof row !== 'string' || row.length !== width)) return 'sokoban_level_invalid'
  if (rows.some(row => /[^# .$*@+]/.test(row))) return 'sokoban_level_invalid'
  if (rows.some(row => [...row].filter(character => character !== '#').length > sokobanMaxPlayableWidth))
    return 'sokoban_level_width'

  let players = 0
  let boxes = 0
  let targets = 0
  const floor: number[] = []
  const boxCells: number[] = []
  const targetCells: number[] = []
  let player = -1
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const cell = row * width + column
      const character = rows[row]![column]!
      if (character !== '#') floor.push(cell)
      if (character === '@' || character === '+') { players += 1; player = cell }
      if (character === '$' || character === '*') { boxes += 1; boxCells.push(cell) }
      if (character === '.' || character === '*' || character === '+') { targets += 1; targetCells.push(cell) }
    }
  }
  if (players !== 1) return 'sokoban_level_player'
  if (boxes < sokobanMinBoxes || boxes > sokobanMaxBoxes) return 'sokoban_level_boxes'
  if (targets !== boxes) return 'sokoban_level_boxes'
  if (player < 0) return 'sokoban_level_player'

  // Every box and target must be reachable from the player. A disconnected
  // decorative pocket is harmless; a disconnected puzzle piece is not.
  const floorSet = new Set(floor)
  const seen = new Set([player])
  const queue = [player]
  for (let head = 0; head < queue.length; head += 1) {
    for (const direction of sokobanDirections) {
      const next = sokobanStep(queue[head]!, direction, width, height)
      if (next !== undefined && floorSet.has(next) && !seen.has(next)) {
        seen.add(next)
        queue.push(next)
      }
    }
  }
  if (boxCells.some(cell => !seen.has(cell)) || targetCells.some(cell => !seen.has(cell)))
    return 'sokoban_level_connected'
  return undefined
}

export function parseSokobanContent(input: unknown): SokobanContent {
  const value = input as Partial<SokobanContent> | undefined
  if (!value || typeof value !== 'object') throw new GameRuleError('sokoban_level_invalid')
  const content: SokobanContent = {
    width: Number(value.width), height: Number(value.height),
    rows: Array.isArray(value.rows) ? value.rows.map(String) : [],
  }
  const issue = sokobanContentIssue(content)
  if (issue) throw new GameRuleError(issue)
  return content
}

export function sokobanBoard(content: SokobanContent): SokobanBoard {
  const walls = new Set<number>()
  const targets = new Set<number>()
  const floor: number[] = []
  const boxes: number[] = []
  let player = -1
  for (let row = 0; row < content.height; row += 1) {
    for (let column = 0; column < content.width; column += 1) {
      const cell = row * content.width + column
      const character = content.rows[row]![column]!
      if (character === '#') { walls.add(cell); continue }
      floor.push(cell)
      if (character === '.' || character === '*' || character === '+') targets.add(cell)
      if (character === '$' || character === '*') boxes.push(cell)
      if (character === '@' || character === '+') player = cell
    }
  }
  boxes.sort((left, right) => left - right)
  return {
    width: content.width, height: content.height, rows: content.rows,
    walls, targets, floor, player, boxes, boxSet: new Set(boxes),
  }
}

export function sokobanInitialState(board: SokobanBoard): SokobanState {
  return { player: board.player, boxes: [...board.boxes] }
}

export function sokobanIsSolved(board: Pick<SokobanBoard, 'targets'>, state: SokobanState) {
  return state.boxes.every(box => board.targets.has(box))
}

export function sokobanBoxesOnTargets(board: Pick<SokobanBoard, 'targets'>, state: SokobanState) {
  return state.boxes.filter(box => board.targets.has(box)).length
}

/**
 * Apply one cardinal move. A box moves exactly one square and only when the
 * player is directly behind it and the square beyond is free floor. The player
 * never pulls.
 */
export function sokobanMove(board: SokobanBoard, state: SokobanState, direction: SokobanDirection): SokobanMoveResult | undefined {
  const next = sokobanStep(state.player, direction, board.width, board.height)
  if (next === undefined || board.walls.has(next)) return undefined
  const boxes = new Set(state.boxes)
  if (!boxes.has(next)) return { state: { player: next, boxes: state.boxes }, pushed: false }
  const beyond = sokobanStep(next, direction, board.width, board.height)
  if (beyond === undefined || board.walls.has(beyond) || boxes.has(beyond)) return undefined
  const moved = state.boxes.filter(box => box !== next)
  moved.push(beyond)
  moved.sort((left, right) => left - right)
  return { state: { player: next, boxes: moved }, pushed: true }
}

/** Whether a player at `player` can walk to `target` without crossing a box. */
export function sokobanReachable(board: SokobanBoard, player: number, boxes: ReadonlySet<number>): Set<number> {
  const seen = new Set([player])
  const queue = [player]
  for (let head = 0; head < queue.length; head += 1) {
    for (const direction of sokobanDirections) {
      const next = sokobanStep(queue[head]!, direction, board.width, board.height)
      if (next === undefined || board.walls.has(next) || boxes.has(next) || seen.has(next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return seen
}

/**
 * Replay a move history from the level start. Used by the browser, the server
 * validator and the solver's path expansion, so all three agree on legality.
 */
export function sokobanReplay(board: SokobanBoard, history: readonly SokobanDirection[]): SokobanReplay {
  let state = sokobanInitialState(board)
  let pushes = 0
  for (const direction of history) {
    const result = sokobanMove(board, state, direction)
    if (!result) throw new GameRuleError('sokoban_move_invalid')
    if (result.pushed) pushes += 1
    state = result.state
  }
  return { state, moves: history.length, pushes, solved: sokobanIsSolved(board, state) }
}

export interface SokobanBoxSprite {
  id: number
  cell: number
}

/**
 * Carry stable box identities through a move history so the browser can
 * animate a box from square to square instead of fading one out and another in.
 * The game rules never depend on which box is which.
 */
export function sokobanTrackBoxes(board: SokobanBoard, history: readonly SokobanDirection[]): SokobanBoxSprite[] {
  let state = sokobanInitialState(board)
  const boxes = new Map<number, number>()
  board.boxes.forEach((cell, id) => boxes.set(cell, id))
  for (const direction of history) {
    const moved = sokobanMove(board, state, direction)
    if (!moved) throw new GameRuleError('sokoban_move_invalid')
    if (moved.pushed) {
      const from = sokobanStep(state.player, direction, board.width, board.height)
      const to = from === undefined ? undefined : sokobanStep(from, direction, board.width, board.height)
      if (from === undefined || to === undefined) throw new GameRuleError('sokoban_move_invalid')
      const id = boxes.get(from)
      if (id === undefined) throw new GameRuleError('sokoban_move_invalid')
      boxes.delete(from)
      boxes.set(to, id)
    }
    state = moved.state
  }
  return [...boxes.entries()].map(([cell, id]) => ({ id, cell }))
}

/** The full history needed to open the level; all boxes start on targets. */
export function sokobanSolvedHistory(board: SokobanBoard): SokobanDirection[] | undefined {
  // Kept for tests and the guide: a start state that is already solved has an
  // empty history.
  return sokobanIsSolved(board, sokobanInitialState(board)) ? [] : undefined
}

/**
 * Cells from which a box can still be pushed to a target, computed by pulling
 * imaginary boxes backwards out of the targets. It ignores other boxes, so it
 * is optimistic: a box on a cell outside this set can never reach a target and
 * is a proved deadlock.
 */
export function sokobanDeadCells(board: SokobanBoard): Set<number> {
  const live = new Set<number>(board.targets)
  const queue = [...board.targets]
  const floor = new Set(board.floor)
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head]!
    for (const direction of sokobanDirections) {
      // A forward push from `previous` to `cell` needs the player one square
      // behind `previous`.
      const previous = sokobanStep(cell, opposite[direction], board.width, board.height)
      if (previous === undefined || !floor.has(previous)) continue
      const behind = sokobanStep(previous, opposite[direction], board.width, board.height)
      if (behind === undefined || !floor.has(behind)) continue
      if (live.has(previous)) continue
      live.add(previous)
      queue.push(previous)
    }
  }
  const dead = new Set<number>()
  for (const cell of board.floor) if (!live.has(cell)) dead.add(cell)
  return dead
}

export type SokobanQuickDeadlock = 'corner' | 'dead-square' | 'frozen-box' | 'box-cluster'

/**
 * Fast, conservative deadlock proofs. Returning a reason is definitive;
 * returning undefined only means "not proved quickly". The full solver covers
 * interdependent groups and corridors that this check deliberately leaves out.
 */
export function sokobanQuickDeadlock(
  board: SokobanBoard,
  state: SokobanState,
  deadCells: ReadonlySet<number> = sokobanDeadCells(board),
): SokobanQuickDeadlock | undefined {
  if (sokobanIsSolved(board, state)) return undefined
  const boxes = new Set(state.boxes)
  for (const box of state.boxes) {
    if (board.targets.has(box)) continue
    if (deadCells.has(box)) {
      const up = sokobanStep(box, 'up', board.width, board.height)
      const down = sokobanStep(box, 'down', board.width, board.height)
      const left = sokobanStep(box, 'left', board.width, board.height)
      const right = sokobanStep(box, 'right', board.width, board.height)
      const upWall = up === undefined || board.walls.has(up)
      const downWall = down === undefined || board.walls.has(down)
      const leftWall = left === undefined || board.walls.has(left)
      const rightWall = right === undefined || board.walls.has(right)
      const corner = (upWall && leftWall) || (upWall && rightWall) || (downWall && leftWall) || (downWall && rightWall)
      return corner ? 'corner' : 'dead-square'
    }
    let blocked = 0
    for (const direction of sokobanDirections) {
      const next = sokobanStep(box, direction, board.width, board.height)
      if (next === undefined || board.walls.has(next) || boxes.has(next)) blocked += 1
    }
    if (blocked === 4) return 'frozen-box'
  }
  // A 2 x 2 block of boxes is immovable: every outward push needs the player
  // to stand on another box. If any of those boxes is not home, it is over.
  for (const box of state.boxes) {
    const right = sokobanStep(box, 'right', board.width, board.height)
    const down = sokobanStep(box, 'down', board.width, board.height)
    if (right === undefined || down === undefined) continue
    const diagonal = sokobanStep(right, 'down', board.width, board.height)
    if (diagonal === undefined) continue
    const cluster = [box, right, down, diagonal]
    if (!cluster.every(cell => boxes.has(cell))) continue
    if (cluster.every(cell => board.targets.has(cell))) continue
    return 'box-cluster'
  }
  return undefined
}
