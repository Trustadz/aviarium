import {
  sokobanContentIssue, sokobanUnreachableCells, sokobanDirections, sokobanIsSolved, sokobanOpposite, sokobanReachable, sokobanReplay, sokobanStep,
  sokobanTiers, type SokobanBoard as Board, type SokobanContent, type SokobanDirection, type SokobanState,
  type SokobanTier,
} from './board.js'
import { createRandom, shuffled, sokobanGeneratorVersion } from './random.js'
import { rateSokobanDirections, type SokobanRating } from './rating.js'
import { assignmentDistance, sokobanExpandPushPath } from './solver.js'

interface TierProfile {
  sizes: readonly (readonly [number, number])[]
  boxes: readonly [number, number]
  pulls: readonly [number, number]
  walls: readonly [number, number]
  style: 'open' | 'stumps' | 'shelves' | 'rooms' | 'labyrinth'
  tightBias: number
  minTargetGap: number
  minPullable: number
  minOffTarget: number
  minBoxDistance: number
  minAssignmentDistance: number
  maxAssignmentDistance?: number
  attempts: number
}

/**
 * Calibrated generation envelopes. Easy boards are open 6 x 6 rooms with two
 * or three boxes; later tiers add space and interdependent pulls. Every
 * candidate is measured after generation, so these are starting points rather
 * than labels.
 */
export const sokobanProfiles: Readonly<Record<SokobanTier, TierProfile>> = {
  Easy: {
    sizes: [[6, 6], [6, 7], [7, 6]], boxes: [2, 3], pulls: [3, 6],
    walls: [0, 1], style: 'open', tightBias: 0, minTargetGap: 3, minPullable: 1,
    minOffTarget: 1, minBoxDistance: 1, minAssignmentDistance: 2, maxAssignmentDistance: 6, attempts: 32,
  },
  Medium: {
    sizes: [[7, 7], [7, 8], [8, 7]], boxes: [3, 3], pulls: [10, 14],
    walls: [2, 4], style: 'stumps', tightBias: 0.5, minTargetGap: 2, minPullable: 1,
    minOffTarget: 2, minBoxDistance: 1, minAssignmentDistance: 7, attempts: 80,
  },
  Hard: {
    sizes: [[8, 8], [8, 9], [9, 8]], boxes: [4, 4], pulls: [12, 18],
    walls: [2, 4], style: 'stumps', tightBias: 1.4, minTargetGap: 2, minPullable: 1,
    minOffTarget: 3, minBoxDistance: 1, minAssignmentDistance: 8, attempts: 56,
  },
  Extreme: {
    sizes: [[9, 10], [10, 10], [10, 11]], boxes: [5, 5], pulls: [22, 34],
    walls: [0, 2], style: 'stumps', tightBias: 1.6, minTargetGap: 3, minPullable: 2,
    minOffTarget: 4, minBoxDistance: 1, minAssignmentDistance: 14, attempts: 64,
  },
  Genius: {
    sizes: [[10, 11], [10, 12], [10, 10]], boxes: [6, 6], pulls: [30, 44],
    walls: [0, 2], style: 'stumps', tightBias: 2.4, minTargetGap: 3, minPullable: 2,
    minOffTarget: 5, minBoxDistance: 1, minAssignmentDistance: 20, attempts: 80,
  },
}

export interface GeneratedSokoban {
  content: SokobanContent
  /** A legal forward history the generator verified. Never persisted. */
  solution: SokobanDirection[]
  rating: SokobanRating
}

interface Candidate {
  content: SokobanContent
  board: Board
  initial: SokobanState
  solution: SokobanDirection[]
  rating: SokobanRating
}

interface ReverseMove {
  kind: 'walk' | 'pull'
  direction: SokobanDirection
}

function renderRows(width: number, height: number, walls: ReadonlySet<number>, targets: ReadonlySet<number>,
  boxes: readonly number[], player: number) {
  const cells = Array.from({ length: width * height }, () => '#')
  for (let cell = 0; cell < cells.length; cell += 1) if (!walls.has(cell)) cells[cell] = ' '
  for (const target of targets) cells[target] = '.'
  for (const box of boxes) cells[box] = targets.has(box) ? '*' : '$'
  cells[player] = targets.has(player) ? '+' : '@'
  return Array.from({ length: height }, (_, row) =>
    cells.slice(row * width, (row + 1) * width).join(''))
}

function neighbors(board: Pick<Board, 'width' | 'height' | 'walls' | 'floor'>, cell: number) {
  const floor = new Set(board.floor)
  const result: number[] = []
  for (const direction of sokobanDirections) {
    const next = sokobanStep(cell, direction, board.width, board.height)
    if (next !== undefined && floor.has(next)) result.push(next)
  }
  return result
}

function largestRegion(width: number, height: number, walls: Set<number>) {
  const floor = new Set<number>()
  for (let cell = 0; cell < width * height; cell += 1) if (!walls.has(cell)) floor.add(cell)
  const seen = new Set<number>()
  let best: number[] = []
  for (const start of floor) {
    if (seen.has(start)) continue
    const region: number[] = [start]
    seen.add(start)
    for (let head = 0; head < region.length; head += 1) {
      for (const direction of sokobanDirections) {
        const next = sokobanStep(region[head]!, direction, width, height)
        if (next === undefined || walls.has(next) || seen.has(next)) continue
        seen.add(next)
        region.push(next)
      }
    }
    if (region.length > best.length) best = region
  }
  const keep = new Set(best)
  for (const cell of floor) if (!keep.has(cell)) walls.add(cell)
  return keep
}

function addSegment(walls: Set<number>, width: number, height: number, random: () => number) {
  const horizontal = random() < 0.5
  const length = 2 + Math.floor(random() * 3)
  if (horizontal) {
    const row = 1 + Math.floor(random() * Math.max(1, height - 2))
    const start = 1 + Math.floor(random() * Math.max(1, width - length - 1))
    for (let column = start; column < Math.min(width - 1, start + length); column += 1)
      walls.add(row * width + column)
  } else {
    const column = 1 + Math.floor(random() * Math.max(1, width - 2))
    const start = 1 + Math.floor(random() * Math.max(1, height - length - 1))
    for (let row = start; row < Math.min(height - 1, start + length); row += 1)
      walls.add(row * width + column)
  }
}

/** A full partition with one or two doorways. It creates rooms and corridors. */
function addPartition(walls: Set<number>, width: number, height: number, random: () => number) {
  const vertical = random() < 0.5
  if (vertical) {
    const column = 2 + Math.floor(random() * Math.max(1, width - 4))
    const doorA = 1 + Math.floor(random() * (height - 2))
    const secondDoor = random() < 0.45
    const doorB = 1 + Math.floor(random() * (height - 2))
    for (let row = 1; row < height - 1; row += 1) {
      if (row === doorA || (secondDoor && row === doorB)) continue
      walls.add(row * width + column)
    }
  } else {
    const row = 2 + Math.floor(random() * Math.max(1, height - 4))
    const doorA = 1 + Math.floor(random() * (width - 2))
    const secondDoor = random() < 0.45
    const doorB = 1 + Math.floor(random() * (width - 2))
    for (let column = 1; column < width - 1; column += 1) {
      if (column === doorA || (secondDoor && column === doorB)) continue
      walls.add(row * width + column)
    }
  }
}

function buildWalls(width: number, height: number, profile: TierProfile, random: () => number): Set<number> {
  const walls = new Set<number>()
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      if (row === 0 || row === height - 1 || column === 0 || column === width - 1)
        walls.add(row * width + column)
    }
  }
  const interior: number[] = []
  for (let row = 1; row < height - 1; row += 1)
    for (let column = 1; column < width - 1; column += 1) interior.push(row * width + column)
  const count = profile.walls[0] + Math.floor(random() * (profile.walls[1] - profile.walls[0] + 1))
  if (profile.style === 'open') {
    if (count > 0) {
      // Easy rooms stay open: one small stump near an edge, never a corridor.
      const edge = shuffled(interior.filter(cell => {
        const row = Math.floor(cell / width)
        const column = cell % width
        return row === 1 || column === 1 || row === height - 2 || column === width - 2
      }), random)
      for (const cell of edge.slice(0, count)) walls.add(cell)
    }
    return walls
  }
  if (profile.style === 'stumps') {
    for (const cell of shuffled(interior, random).slice(0, count)) walls.add(cell)
    return walls
  }
  if (profile.style === 'shelves') {
    const segments = 1 + Math.floor(random() * 2)
    for (let index = 0; index < segments; index += 1) addSegment(walls, width, height, random)
    for (const cell of shuffled(interior, random).slice(0, Math.max(0, count - segments * 2))) {
      if (!walls.has(cell)) walls.add(cell)
    }
    return walls
  }
  if (profile.style === 'rooms') {
    addPartition(walls, width, height, random)
    if (random() < 0.65) addPartition(walls, width, height, random)
    for (const cell of shuffled(interior, random).slice(0, Math.max(0, count - 4))) {
      if (!walls.has(cell)) walls.add(cell)
    }
    return walls
  }
  addPartition(walls, width, height, random)
  addPartition(walls, width, height, random)
  const segments = 1 + Math.floor(random() * 2)
  for (let index = 0; index < segments; index += 1) addSegment(walls, width, height, random)
  for (const cell of shuffled(interior, random).slice(0, Math.max(0, count - 6))) {
    if (!walls.has(cell)) walls.add(cell)
  }
  return walls
}

function pullableDirections(board: Pick<Board, 'width' | 'height' | 'floor' | 'walls'>, cell: number) {
  const floor = new Set(board.floor)
  let count = 0
  for (const direction of sokobanDirections) {
    const stand = sokobanStep(cell, direction, board.width, board.height)
    if (stand === undefined || !floor.has(stand)) continue
    const behind = sokobanStep(stand, direction, board.width, board.height)
    if (behind !== undefined && floor.has(behind)) count += 1
  }
  return count
}

function chooseTargets(board: Pick<Board, 'width' | 'height' | 'floor' | 'walls'>, count: number,
  profile: TierProfile, random: () => number): number[] {
  const floor = board.floor
  const neighborCount = new Map<number, number>()
  for (const cell of floor) neighborCount.set(cell, neighbors(board, cell).length)
  const chosen: number[] = []
  const avoid = new Set<number>()
  for (let index = 0; index < count; index += 1) {
    const candidates = floor.filter(cell => {
      if (chosen.includes(cell) || avoid.has(cell)) return false
      const row = Math.floor(cell / board.width)
      const column = cell % board.width
      if (row === 0 || column === 0 || row === board.height - 1 || column === board.width - 1) return false
      if ((neighborCount.get(cell) ?? 0) < 2) return false
      if (profile.style === 'open' && (neighborCount.get(cell) ?? 0) < 3) return false
      if (pullableDirections(board, cell) < profile.minPullable) return false
      return chosen.every(other => {
        const distance = Math.abs((cell % board.width) - (other % board.width)) +
          Math.abs(Math.floor(cell / board.width) - Math.floor(other / board.width))
        return distance >= profile.minTargetGap
      })
    })
    if (!candidates.length) break
    const preferTight = profile.tightBias >= 1.4
    const weighted = candidates.map(cell => {
      const degree = neighborCount.get(cell) ?? 2
      const tight = 4 - Math.min(4, degree)
      const central = -Math.abs(Math.floor(cell / board.width) - board.height / 2) -
        Math.abs((cell % board.width) - board.width / 2)
      const pullable = pullableDirections(board, cell)
      const weight = preferTight
        ? 1 + tight * 3 + (degree === 2 ? 2 : 0) + (pullable >= 2 ? 2 : 0)
        : 1 + Math.max(0, central) * 0.5 + degree
      return { cell, weight }
    })
    const total = weighted.reduce((sum, item) => sum + item.weight, 0)
    let pick = random() * total
    let selected = weighted[weighted.length - 1]!.cell
    for (const item of weighted) {
      pick -= item.weight
      if (pick <= 0) { selected = item.cell; break }
    }
    chosen.push(selected)
    if (profile.minTargetGap >= 2) {
      for (let row = -1; row <= 1; row += 1) {
        for (let column = -1; column <= 1; column += 1) {
          const rowIndex = Math.floor(selected / board.width) + row
          const columnIndex = selected % board.width + column
          if (rowIndex >= 0 && columnIndex >= 0 && rowIndex < board.height && columnIndex < board.width)
            avoid.add(rowIndex * board.width + columnIndex)
        }
      }
    } else {
      avoid.add(selected)
    }
  }
  return chosen
}

function choosePlayer(board: Pick<Board, 'width' | 'height' | 'floor' | 'walls'>, boxes: readonly number[],
  profile: TierProfile, random: () => number): number {
  const floor = board.floor.filter(cell => !boxes.includes(cell))
  const floorSet = new Set(board.floor)
  const stands: number[] = []
  for (const box of boxes) {
    for (const direction of sokobanDirections) {
      const stand = sokobanStep(box, direction, board.width, board.height)
      if (stand === undefined || !floorSet.has(stand) || boxes.includes(stand)) continue
      const playerNew = sokobanStep(stand, direction, board.width, board.height)
      if (playerNew === undefined || !floorSet.has(playerNew) || boxes.includes(playerNew)) continue
      stands.push(stand)
    }
  }
  if (stands.length) return stands[Math.floor(random() * stands.length)]!
  const scored = floor.map(cell => {
    const distance = Math.min(...boxes.map(box =>
      Math.abs((cell % board.width) - (box % board.width)) +
      Math.abs(Math.floor(cell / board.width) - Math.floor(box / board.width))))
    return { cell, distance }
  })
  const minDistance = profile.style === 'open' ? 2 : 1
  const candidates = scored.filter(item => item.distance >= minDistance)
  const pool = candidates.length ? candidates : scored
  const weighted = pool.map(item => ({ cell: item.cell, weight: 1 + item.distance }))
  const total = weighted.reduce((sum, item) => sum + item.weight, 0)
  let pick = random() * total
  for (const item of weighted) {
    pick -= item.weight
    if (pick <= 0) return item.cell
  }
  return weighted[weighted.length - 1]!.cell
}

function walkPath(board: Pick<Board, 'width' | 'height' | 'walls' | 'floor'>, player: number,
  boxes: ReadonlySet<number>, target: number): SokobanDirection[] | undefined {
  if (player === target) return []
  if (boxes.has(target)) return undefined
  const floor = new Set(board.floor)
  const previous = new Map<number, { cell: number; direction: SokobanDirection }>()
  const seen = new Set([player])
  const queue = [player]
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head]!
    for (const direction of sokobanDirections) {
      const next = sokobanStep(cell, direction, board.width, board.height)
      if (next === undefined || !floor.has(next) || boxes.has(next) || seen.has(next)) continue
      seen.add(next)
      previous.set(next, { cell, direction })
      if (next === target) {
        const path: SokobanDirection[] = []
        let at = target
        while (at !== player) {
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


function chainScramble(board: Board, targets: readonly number[], profile: TierProfile, random: () => number):
  { player: number; boxes: number[]; forward: SokobanDirection[] } | undefined {
  let player = choosePlayer(board, targets, profile, random)
  const boxes = [...targets]
  const boxSet = new Set(boxes)
  const floor = new Set(board.floor)
  const unreachable = sokobanUnreachableCells(board)
  const reversePushes: { before: number; direction: SokobanDirection }[] = []
  const targetPulls = profile.pulls[0] + Math.floor(random() * (profile.pulls[1] - profile.pulls[0] + 1))
  let pulls = 0
  const order = shuffled(boxes.map((_, index) => index), random)
  for (let pass = 0; pass < 3 && pulls < targetPulls; pass += 1) {
    for (const index of order) {
      if (pulls >= targetPulls) break
      const after = boxes[index]!
      // Choose the direction with the longest clear, non-dead run. The box
      // moves opposite `direction` during the reverse push.
      const options: { direction: SokobanDirection; length: number; first: number }[] = []
      for (const direction of sokobanDirections) {
        let length = 0
        let cell = after
        for (;;) {
          const before = sokobanStep(cell, sokobanOpposite(direction), board.width, board.height)
          if (before === undefined || !floor.has(before) || boxSet.has(before)) break
          if (unreachable.has(before) && !board.targets.has(before)) break
          const playerBefore = sokobanStep(before, sokobanOpposite(direction), board.width, board.height)
          if (playerBefore === undefined || !floor.has(playerBefore) || boxSet.has(playerBefore)) break
          length += 1
          cell = before
        }
        if (length > 0) {
          const first = sokobanStep(after, sokobanOpposite(direction), board.width, board.height)!
          options.push({ direction, length, first })
        }
      }
      if (!options.length) continue
      options.sort((left, right) => right.length - left.length)
      const choice = options[Math.floor(random() * Math.min(2, options.length))]!
      if (!sokobanReachable(board, player, boxSet).has(choice.first)) continue
      const count = Math.min(choice.length, targetPulls - pulls)
      for (let step = 0; step < count; step += 1) {
        const before = sokobanStep(boxes[index]!, sokobanOpposite(choice.direction), board.width, board.height)!
        const playerBefore = sokobanStep(before, sokobanOpposite(choice.direction), board.width, board.height)!
        boxSet.delete(boxes[index]!)
        boxSet.add(before)
        boxes[index] = before
        player = playerBefore
        reversePushes.push({ before, direction: choice.direction })
        pulls += 1
      }
    }
  }
  if (pulls < profile.pulls[0]) return undefined
  const offTarget = boxes.filter(box => !targets.includes(box)).length
  const distances = boxes.map(box => Math.min(...targets.map(target =>
    Math.abs((box % board.width) - (target % board.width)) +
    Math.abs(Math.floor(box / board.width) - Math.floor(target / board.width)))))
  const assignment = assignmentDistance(boxes, targets, board.width)
  if (offTarget < profile.minOffTarget) return undefined
  for (const distance of distances) if (distance < profile.minBoxDistance) return undefined
  if (assignment < profile.minAssignmentDistance) return undefined
  const initialState: SokobanState = { player, boxes: [...boxes].sort((left, right) => left - right) }
  const pushPath = [...reversePushes].reverse().map(item => ({ from: item.before, direction: item.direction }))
  const expanded = sokobanExpandPushPath(board, initialState, pushPath)
  if (!expanded) return undefined
  return { player, boxes, forward: expanded.directions }
}

function candidateFrom(width: number, height: number, profile: TierProfile, random: () => number): Candidate | undefined {
  const walls = buildWalls(width, height, profile, random)
  largestRegion(width, height, walls)
  const boardBase: Pick<Board, 'width' | 'height' | 'walls'> & { floor: number[] } = {
    width, height, walls, floor: [],
  }
  for (let cell = 0; cell < width * height; cell += 1) if (!walls.has(cell)) boardBase.floor.push(cell)
  const boxCount = profile.boxes[0] + Math.floor(random() * (profile.boxes[1] - profile.boxes[0] + 1))
  if (boardBase.floor.length < boxCount * 3 + 8) {
    return undefined
  }
  const targets = chooseTargets(boardBase, boxCount, profile, random)
  if (targets.length !== boxCount) {
    return undefined
  }
  if (new Set(targets).size !== boxCount) return undefined
  const base: Board = {
    ...boardBase, targets: new Set(targets), player: -1, boxes: [], boxSet: new Set<number>(), rows: [],
  }
  const scramble = chainScramble(base, targets, profile, random)
  if (!scramble) {
    return undefined
  }
  const rows = renderRows(width, height, walls, new Set(targets), scramble.boxes, scramble.player)
  const board: Board = {
    width, height, rows, walls, targets: new Set(targets), floor: boardBase.floor,
    player: scramble.player, boxes: [...scramble.boxes].sort((left, right) => left - right),
    boxSet: new Set(scramble.boxes),
  }
  if (sokobanIsSolved(board, { player: scramble.player, boxes: scramble.boxes })) {
    return undefined
  }
  const issue = sokobanContentIssue({ width, height, rows })
  if (issue) {
    return undefined
  }
  let replay
  try { replay = sokobanReplay(board, scramble.forward) } catch (error) {
    return undefined
  }
  if (!replay.solved) {
    return undefined
  }
  const rating = rateSokobanDirections(board, { player: board.player, boxes: board.boxes }, scramble.forward)
  return {
    content: { width, height, rows }, board, initial: { player: board.player, boxes: board.boxes },
    solution: scramble.forward, rating,
  }
}

function tierDistance(from: SokobanTier, to: SokobanTier) {
  return Math.abs(sokobanTiers.indexOf(from) - sokobanTiers.indexOf(to))
}

/**
 * Generate one deterministic puzzle. Every attempt is fixed-count and uses a
 * deterministic solver node cap, so the same seed and options select the same
 * board on every device. The generator rejects anything it cannot verify and
 * searches for a board whose measured tier matches the requested one.
 */
export function generateSokobanPuzzle(seed: string, tier: SokobanTier, version = sokobanGeneratorVersion): GeneratedSokoban {
  const profile = sokobanProfiles[tier]
  let best: Candidate | undefined
  let bestDistance = Number.POSITIVE_INFINITY
  let bestScore = Number.POSITIVE_INFINITY
  // A fixed number of deterministic batches. A batch that cannot place enough
  // boxes is retried with a derived stream, so rare seeds still produce the
  // requested tier without a time-dependent budget.
  const batches = tier === 'Medium' ? 4 : 2
  for (let batch = 0; batch < batches; batch += 1) {
    const random = createRandom(seed + '|' + tier + (batch ? '|batch' + batch : ''), version)
    for (let attempt = 0; attempt < profile.attempts; attempt += 1) {
      const [width, height] = profile.sizes[Math.floor(random() * profile.sizes.length)]!
      const candidate = candidateFrom(width, height, profile, random)
      if (!candidate) continue
      const distance = tierDistance(candidate.rating.tier, tier)
      if (distance === 0) {
        return { content: candidate.content, solution: candidate.solution, rating: candidate.rating }
      }
      if (distance < bestDistance || (distance === bestDistance && candidate.rating.score < bestScore)) {
        best = candidate
        bestDistance = distance
        bestScore = candidate.rating.score
      }
    }
  }
  if (!best) throw new Error('sokoban_generation_failed')
  return { content: best.content, solution: best.solution, rating: best.rating }
}
