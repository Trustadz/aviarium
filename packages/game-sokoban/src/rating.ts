import {
  sokobanDeadCells, sokobanDirections, sokobanMove, sokobanOpposite, sokobanStep, type SokobanBoard, type SokobanDirection, type SokobanState,
  type SokobanTier,
} from './board.js'
import {
  assignmentDistance, sokobanPushPathFromDirections, type SokobanSolution,
} from './solver.js'

export interface SokobanRatingMetrics {
  width: number
  height: number
  floor: number
  boxes: number
  pushes: number
  moves: number
  walking: number
  /** Pushes where the box moved farther from its eventual target. */
  counterintuitivePushes: number
  /** Pushes above what each box would need alone, caused by the other boxes. */
  interactionPushes: number
  /** Boxes whose eventual target starts under a different box. */
  orderConflicts: number
  /** Share of floor cells that are corridors or dead ends. */
  corridorRatio: number
  /** Straight corridor and dead-end cells. */
  tightCells: number
  /** One wrong push that would trap a box in a dead square. */
  deadlockExposure: number
  /** Pushes needed if every box were solved alone. */
  soloPushes: number
  /** Minimum possible pushes from the start, ignoring walls: an assignment lower bound. */
  assignmentLowerBound: number
}

export interface SokobanRating {
  tier: SokobanTier
  /** Lower is easier. Start-state metrics only; walking is excluded. */
  score: number
  /** The public, explainable difficulty number: displacement, box count and constraints. */
  complexity: number
  metrics: SokobanRatingMetrics
}

/**
 * The published tier rubric. It is computed from the starting board only, so it
 * cannot depend on the generator's scramble. Box count sets the base tier;
 * minimum box-to-target displacement (a lower bound on pushes) acts as the
 * guardrail that stops a low-work board from claiming a higher tier.
 */
export function sokobanTierForBoard(boxes: number, assignmentLowerBound: number): SokobanTier {
  if (boxes <= 3) return assignmentLowerBound <= 6 ? 'Easy' : 'Medium'
  if (boxes === 4) return assignmentLowerBound >= 8 ? 'Hard' : 'Medium'
  if (boxes === 5) return assignmentLowerBound >= 14 ? 'Extreme' : 'Hard'
  return assignmentLowerBound >= 20 ? 'Genius' : 'Extreme'
}

/**
 * Minimum pushes for one box on an otherwise empty board. The player may stand
 * anywhere behind the box, which makes this a deliberate lower bound: actual
 * play has to walk there and may have other boxes in the way.
 */
function soloBoxPushes(board: SokobanBoard, start: number, target: number): number | undefined {
  if (start === target) return 0
  const floor = new Set(board.floor)
  const seen = new Set([start])
  const queue: { cell: number; pushes: number }[] = [{ cell: start, pushes: 0 }]
  for (let head = 0; head < queue.length; head += 1) {
    const { cell, pushes } = queue[head]!
    for (const direction of sokobanDirections) {
      const destination = sokobanStep(cell, direction, board.width, board.height)
      if (destination === undefined || !floor.has(destination)) continue
      const behind = sokobanStep(cell, sokobanOpposite(direction), board.width, board.height)
      if (behind === undefined || !floor.has(behind)) continue
      if (seen.has(destination)) continue
      seen.add(destination)
      if (destination === target) return pushes + 1
      queue.push({ cell: destination, pushes: pushes + 1 })
    }
  }
  return undefined
}

function corridorMetrics(board: SokobanBoard) {
  const floor = new Set(board.floor)
  let tight = 0
  for (const cell of board.floor) {
    const neighbors: number[] = []
    for (const direction of sokobanDirections) {
      const next = sokobanStep(cell, direction, board.width, board.height)
      if (next !== undefined && floor.has(next)) neighbors.push(next)
    }
    if (neighbors.length <= 1) { tight += 1; continue }
    if (neighbors.length === 2) {
      const first = neighbors[0]! - cell
      const second = neighbors[1]! - cell
      if (first + second === 0) tight += 1
    }
  }
  return { tightCells: tight, corridorRatio: board.floor.length ? tight / board.floor.length : 0 }
}

/**
 * Rate the visible board, not the generator's scramble. The headline score
 * combines pushes, box-to-box interactions, counterintuitive pushes, corridor
 * pressure and immediate deadlock risk. Walking is reported separately and
 * never raises the tier.
 */
export function rateSokobanSolution(board: SokobanBoard, initial: SokobanState, solution: SokobanSolution): SokobanRating {
  if (solution.status !== 'solved') throw new Error('sokoban_unsolved')
  const dead = sokobanDeadCells(board)
  const targets = [...board.targets]
  const assignments = new Map<number, number>()
  // Match the starting boxes to their eventual targets through the actual
  // push path. This is exact box identity, not a distance guess.
  const boxes = initial.boxes.map((cell, id) => ({ id, cell }))
  const boxAt = new Map(boxes.map(box => [box.cell, box]))
  for (const push of solution.pushPath) {
    const box = boxAt.get(push.from)
    if (!box) continue
    const destination = sokobanStep(push.from, push.direction, board.width, board.height)
    if (destination === undefined) continue
    boxAt.delete(push.from)
    box.cell = destination
    boxAt.set(destination, box)
  }
  for (const box of boxes) assignments.set(box.id, box.cell)
  const startingTargetOf = new Map(initial.boxes.map((cell, id) => [cell, id]))

  let counterintuitivePushes = 0
  let orderConflicts = 0
  for (const box of boxes) {
    const target = assignments.get(box.id)!
    const initialOwner = startingTargetOf.get(target)
    if (initialOwner !== undefined && initialOwner !== box.id) orderConflicts += 1
  }
  {
    const live = initial.boxes.map((cell, id) => ({ id, cell }))
    const at = new Map(live.map(box => [box.cell, box]))
    for (const push of solution.pushPath) {
      const box = at.get(push.from)
      if (!box) continue
      const target = assignments.get(box.id)!
      const before = Math.abs((push.from % board.width) - (target % board.width)) +
        Math.abs(Math.floor(push.from / board.width) - Math.floor(target / board.width))
      const destination = sokobanStep(push.from, push.direction, board.width, board.height)!
      const after = Math.abs((destination % board.width) - (target % board.width)) +
        Math.abs(Math.floor(destination / board.width) - Math.floor(target / board.width))
      if (after > before) counterintuitivePushes += 1
      at.delete(push.from)
      box.cell = destination
      at.set(destination, box)
    }
  }

  let soloPushes = 0
  let soloKnown = true
  for (const box of boxes) {
    const target = assignments.get(box.id)!
    const startIndex = initial.boxes[box.id]!
    const distance = soloBoxPushes(board, startIndex, target)
    if (distance === undefined) { soloKnown = false; break }
    soloPushes += distance
  }
  const interactionPushes = soloKnown ? Math.max(0, solution.pushes - soloPushes) : 0
  const assignmentLowerBound = assignmentDistance([...initial.boxes].sort((left, right) => left - right),
    [...board.targets].sort((left, right) => left - right), board.width)
  const { tightCells, corridorRatio } = corridorMetrics(board)
  let deadlockExposure = 0
  for (const box of initial.boxes) {
    if (board.targets.has(box)) continue
    for (const direction of sokobanDirections) {
      const destination = sokobanStep(box, direction, board.width, board.height)
      if (destination === undefined || board.walls.has(destination)) continue
      if (!dead.has(destination) || board.targets.has(destination)) continue
      if (initial.boxes.includes(destination)) continue
      deadlockExposure += 1
    }
  }
  const metrics: SokobanRatingMetrics = {
    width: board.width, height: board.height, floor: board.floor.length,
    boxes: initial.boxes.length, pushes: solution.pushes, moves: solution.moves, walking: solution.walking,
    counterintuitivePushes, interactionPushes, orderConflicts,
    corridorRatio: Math.round(corridorRatio * 1000) / 1000, tightCells, deadlockExposure, soloPushes,
    assignmentLowerBound,
  }
  // Walking distance is intentionally absent: a long walk around an open room
  // is not a harder placement problem, and the generator's scramble length is
  // irrelevant. Pushes and their interactions carry the score.
  // Both the score and the tier come from the starting board only. The
  // verified solution's pushes, interaction and counterintuitive counters are
  // reported for evidence, but they never choose a tier or a score.
  const score = Math.max(1, Math.round(
    assignmentLowerBound * 3 +
    Math.max(0, initial.boxes.length - 2) * 5 +
    corridorRatio * 30 +
    deadlockExposure * 2,
  ))
  const complexity = Math.max(1, Math.round(
    assignmentLowerBound +
    Math.max(0, initial.boxes.length - 2) * 4 +
    corridorRatio * 10 +
    Math.min(4, deadlockExposure) * 0.5,
  ))
  return { tier: sokobanTierForBoard(initial.boxes.length, assignmentLowerBound), score, complexity, metrics }
}

/** Rate a verified full move history, without requiring an optimal search. */
export function rateSokobanDirections(board: SokobanBoard, initial: SokobanState,
  directions: readonly SokobanDirection[]): SokobanRating {
  const pushPath = sokobanPushPathFromDirections(board, initial, directions)
  if (!pushPath) throw new Error('sokoban_solution_invalid')
  let walking = 0
  let pushes = 0
  let state = initial
  for (const direction of directions) {
    const moved = sokobanMove(board, state, direction)
    if (!moved) throw new Error('sokoban_solution_invalid')
    if (moved.pushed) pushes += 1
    else walking += 1
    state = moved.state
  }
  const solution: SokobanSolution = {
    status: 'solved', pushes, moves: directions.length, walking, pushPath,
    directions: [...directions], nodes: 0,
  }
  return rateSokobanSolution(board, initial, solution)
}
