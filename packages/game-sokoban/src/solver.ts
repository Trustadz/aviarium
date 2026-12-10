import {
  sokobanDeadCells, sokobanDirections, sokobanInitialState, sokobanIsSolved, sokobanMove, sokobanOpposite,
  sokobanQuickDeadlock, sokobanReachable, sokobanStep, type SokobanBoard, type SokobanDirection,
  type SokobanState,
} from './board.js'

export interface SokobanSolveOptions {
  /** Deterministic search cap. Never time-based for generated content. */
  maxNodes?: number
  /** Wall-clock cap for interactive deadlock proofs; makes the result inconclusive. */
  maxMs?: number
  /** Start from a later state instead of the level start. */
  initial?: SokobanState
  /** >1 makes the search greedy; the solution is legal but not proved optimal. */
  heuristicWeight?: number
}

export interface SokobanPush {
  from: number
  direction: SokobanDirection
}

export type SokobanSolveStatus = 'solved' | 'unsolvable' | 'inconclusive'

export interface SokobanSolution {
  status: SokobanSolveStatus
  /** Pushes in the found solution; 0 unless solved. */
  pushes: number
  /** Every player step in the found solution, including walking. */
  moves: number
  /** Player steps that were not pushes. */
  walking: number
  pushPath: SokobanPush[]
  directions: SokobanDirection[]
  nodes: number
}

interface QueueEntry {
  key: string
  boxes: readonly number[]
  player: number
  g: number
  h: number
  f: number
}

interface Trace {
  parent?: string
  push?: SokobanPush
}

class MinHeap {
  private items: QueueEntry[] = []

  get size() { return this.items.length }

  push(entry: QueueEntry) {
    const items = this.items
    items.push(entry)
    let index = items.length - 1
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (compareQueue(items[parent]!, entry) <= 0) break
      items[index] = items[parent]!
      index = parent
    }
    items[index] = entry
  }

  pop(): QueueEntry | undefined {
    const items = this.items
    if (!items.length) return undefined
    const top = items[0]!
    const last = items.pop()!
    if (!items.length) return top
    let index = 0
    for (;;) {
      const left = index * 2 + 1
      if (left >= items.length) break
      const right = left + 1
      const child = right < items.length && compareQueue(items[right]!, items[left]!) < 0 ? right : left
      if (compareQueue(items[child]!, last) >= 0) break
      items[index] = items[child]!
      index = child
    }
    items[index] = last
    return top
  }
}

function compareQueue(left: QueueEntry, right: QueueEntry) {
  return left.f - right.f || left.h - right.h || left.key.localeCompare(right.key)
}

function popcount(value: number) {
  let count = 0
  for (let bits = value; bits; bits >>= 1) count += bits & 1
  return count
}

/**
 * A lower bound on remaining pushes: the cheapest assignment of boxes to
 * targets by Manhattan distance. Walls only make the real cost higher, so the
 * bound is admissible.
 */
export function assignmentDistance(boxes: readonly number[], targets: readonly number[], width: number) {
  if (!boxes.length) return 0
  if (boxes.length > 10) {
    return boxes.reduce((total, box) => total + Math.min(...targets.map(target =>
      Math.abs((box % width) - (target % width)) + Math.abs(Math.floor(box / width) - Math.floor(target / width)))), 0)
  }
  const count = boxes.length
  const size = 1 << count
  const best = new Uint32Array(size).fill(0xffffffff)
  best[0] = 0
  for (let mask = 0; mask < size; mask += 1) {
    const boxIndex = popcount(mask)
    if (boxIndex >= count) continue
    const box = boxes[boxIndex]!
    const boxRow = Math.floor(box / width)
    const boxColumn = box % width
    for (let targetIndex = 0; targetIndex < count; targetIndex += 1) {
      if (mask & (1 << targetIndex)) continue
      const target = targets[targetIndex]!
      const distance = Math.abs(boxColumn - (target % width)) + Math.abs(boxRow - Math.floor(target / width))
      const next = mask | (1 << targetIndex)
      const value = best[mask]! + distance
      if (value < best[next]!) best[next] = value
    }
  }
  return best[size - 1]!
}

function stateKey(board: SokobanBoard, player: number, boxes: readonly number[]) {
  const boxSet = new Set(boxes)
  const reachable = sokobanReachable(board, player, boxSet)
  let canonical = player
  for (const cell of reachable) if (cell < canonical) canonical = cell
  return boxes.join(',') + '|' + canonical
}

/** A 2 x 2 immovable box cluster is a dead end unless every box is home. */
function frozenCluster(board: SokobanBoard, boxes: readonly number[], targets: ReadonlySet<number>) {
  const boxSet = new Set(boxes)
  for (const box of boxes) {
    const right = sokobanStep(box, 'right', board.width, board.height)
    const down = sokobanStep(box, 'down', board.width, board.height)
    if (right === undefined || down === undefined) continue
    const diagonal = sokobanStep(right, 'down', board.width, board.height)
    if (diagonal === undefined) continue
    const cluster = [box, right, down, diagonal]
    if (!cluster.every(cell => boxSet.has(cell))) continue
    if (cluster.every(cell => targets.has(cell))) continue
    return true
  }
  return false
}

function shortestWalk(board: SokobanBoard, state: SokobanState, target: number): SokobanDirection[] | undefined {
  if (state.player === target) return []
  const boxes = new Set(state.boxes)
  if (boxes.has(target)) return undefined
  const previous = new Map<number, { cell: number; direction: SokobanDirection }>()
  const seen = new Set([state.player])
  const queue = [state.player]
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head]!
    for (const direction of sokobanDirections) {
      const next = sokobanStep(cell, direction, board.width, board.height)
      if (next === undefined || board.walls.has(next) || boxes.has(next) || seen.has(next)) continue
      seen.add(next)
      previous.set(next, { cell, direction })
      if (next === target) {
        const path: SokobanDirection[] = []
        let at = target
        while (at !== state.player) {
          const step = previous.get(at)!
          path.push(step.direction)
          at = step.cell
        }
        return path.reverse()
      }
      queue.push(next)
    }
  }
  return undefined
}

/**
 * Expand a push-only solution into a legal full player history. Walking is
 * solved with BFS between pushes, so every push proves that the player could
 * reach the square behind the box.
 */
export function sokobanExpandPushPath(board: SokobanBoard, initial: SokobanState, pushPath: readonly SokobanPush[]):
  { directions: SokobanDirection[]; pushes: number; walking: number } | undefined {
  let state = initial
  const directions: SokobanDirection[] = []
  let pushes = 0
  for (const push of pushPath) {
    if (!state.boxes.includes(push.from)) return undefined
    const behind = sokobanStep(push.from, sokobanOpposite(push.direction), board.width, board.height)
    if (behind === undefined) return undefined
    const walk = shortestWalk(board, state, behind)
    if (!walk) return undefined
    for (const direction of walk) {
      const moved = sokobanMove(board, state, direction)
      if (!moved) return undefined
      directions.push(direction)
      state = moved.state
    }
    const pushed = sokobanMove(board, state, push.direction)
    if (!pushed?.pushed) return undefined
    directions.push(push.direction)
    pushes += 1
    state = pushed.state
  }
  if (!sokobanIsSolved(board, state)) return undefined
  return { directions, pushes, walking: directions.length - pushes }
}

/** Replay a legal full move history and record just its pushes. */
export function sokobanPushPathFromDirections(board: SokobanBoard, initial: SokobanState,
  directions: readonly SokobanDirection[]): SokobanPush[] | undefined {
  let state = initial
  const pushPath: SokobanPush[] = []
  for (const direction of directions) {
    const moved = sokobanMove(board, state, direction)
    if (!moved) return undefined
    if (moved.pushed) {
      const from = sokobanStep(state.player, direction, board.width, board.height)
      if (from === undefined) return undefined
      pushPath.push({ from, direction })
    }
    state = moved.state
  }
  if (!sokobanIsSolved(board, state)) return undefined
  return pushPath
}

/**
 * A* over push states. The player's exact square is reduced to the smallest
 * reachable square, because only which boxes the player can get behind matters
 * for future pushes. Walking is reconstructed afterwards.
 */
export function solveSokoban(board: SokobanBoard, options: SokobanSolveOptions = {}): SokobanSolution {
  const maxNodes = options.maxNodes ?? 250_000
  const maxMs = options.maxMs
  const heuristicWeight = Math.max(1, options.heuristicWeight ?? 1)
  const started = Date.now()
  const initial = options.initial ?? sokobanInitialState(board)
  const dead = sokobanDeadCells(board)
  const targets = [...board.targets].sort((left, right) => left - right)
  const nodesByKey = new Map<string, Trace>()
  const bestG = new Map<string, number>()
  const heap = new MinHeap()
  const initialBoxes = [...initial.boxes].sort((left, right) => left - right)
  const initialKey = stateKey(board, initial.player, initialBoxes)
  const initialH = assignmentDistance(initialBoxes, targets, board.width)
  bestG.set(initialKey, 0)
  nodesByKey.set(initialKey, {})
  heap.push({ key: initialKey, boxes: initialBoxes, player: initial.player, g: 0, h: initialH, f: initialH })
  let nodes = 0
  let timedOut = false

  if (sokobanIsSolved(board, initial)) {
    return { status: 'solved', pushes: 0, moves: 0, walking: 0, pushPath: [], directions: [], nodes: 0 }
  }
  if (sokobanQuickDeadlock(board, initial, dead)) {
    return { status: 'unsolvable', pushes: 0, moves: 0, walking: 0, pushPath: [], directions: [], nodes: 0 }
  }

  let goalKey: string | undefined
  while (heap.size) {
    if (maxMs !== undefined && (nodes & 255) === 0 && Date.now() - started > maxMs) { timedOut = true; break }
    const entry = heap.pop()!
    if (entry.g !== bestG.get(entry.key)) continue
    nodes += 1
    if (nodes > maxNodes) { timedOut = true; break }
    const boxes = new Set(entry.boxes)
    if (entry.boxes.every(box => board.targets.has(box))) { goalKey = entry.key; break }
    const reachable = sokobanReachable(board, entry.player, boxes)
    for (const box of entry.boxes) {
      for (const direction of sokobanDirections) {
        const destination = sokobanStep(box, direction, board.width, board.height)
        if (destination === undefined || board.walls.has(destination) || boxes.has(destination)) continue
        const behind = sokobanStep(box, sokobanOpposite(direction), board.width, board.height)
        if (behind === undefined || board.walls.has(behind) || boxes.has(behind) || !reachable.has(behind)) continue
        if (dead.has(destination) && !board.targets.has(destination)) continue
        const nextBoxes = entry.boxes.filter(cell => cell !== box)
        nextBoxes.push(destination)
        nextBoxes.sort((left, right) => left - right)
        if (frozenCluster(board, nextBoxes, board.targets)) continue
        const nextKey = stateKey(board, box, nextBoxes)
        const g = entry.g + 1
        if (g >= (bestG.get(nextKey) ?? Number.POSITIVE_INFINITY)) continue
        bestG.set(nextKey, g)
        nodesByKey.set(nextKey, { parent: entry.key, push: { from: box, direction } })
        const h = assignmentDistance(nextBoxes, targets, board.width)
        heap.push({ key: nextKey, boxes: nextBoxes, player: box, g, h, f: g + h * heuristicWeight })
      }
    }
  }

  if (!goalKey) {
    return { status: timedOut ? 'inconclusive' : 'unsolvable', pushes: 0, moves: 0, walking: 0,
      pushPath: [], directions: [], nodes }
  }
  const pushPath: SokobanPush[] = []
  for (let key = goalKey; ;) {
    const trace = nodesByKey.get(key)
    if (!trace?.parent) break
    pushPath.push(trace.push!)
    key = trace.parent
  }
  pushPath.reverse()
  const expanded = sokobanExpandPushPath(board, initial, pushPath)
  if (!expanded) {
    return { status: 'inconclusive', pushes: 0, moves: 0, walking: 0, pushPath, directions: [], nodes }
  }
  return { status: 'solved', pushes: expanded.pushes, moves: expanded.directions.length,
    walking: expanded.walking, pushPath, directions: expanded.directions, nodes }
}

export type SokobanDeadlockProof = 'deadlock' | 'open' | 'inconclusive'

/**
 * Prove whether a position can still be finished. A timeout or node cap is
 * inconclusive and must never be shown as a deadlock.
 */
export function proveSokobanDeadlock(board: SokobanBoard, state: SokobanState,
  options: { maxNodes?: number; maxMs?: number } = {}): SokobanDeadlockProof {
  if (sokobanIsSolved(board, state)) return 'open'
  if (sokobanQuickDeadlock(board, state)) return 'deadlock'
  const solution = solveSokoban(board, { initial: state, maxNodes: options.maxNodes ?? 120_000,
    maxMs: options.maxMs ?? 700 })
  if (solution.status === 'solved') return 'open'
  if (solution.status === 'unsolvable') return 'deadlock'
  return 'inconclusive'
}
