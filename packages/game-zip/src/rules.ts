import { z } from 'zod'
import { GameRuleError } from '../../game-sdk/src/game.js'
import { createRandom, zipGeneratorVersion } from './random.js'

export { zipGeneratorVersion }

/** The five difficulty ratings. A board's tier is measured, never chosen. */
export const zipTiers = ['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'] as const
export type ZipTier = (typeof zipTiers)[number]
export const zipShapes = ['square', 'rectangle', 'diamond', 'octagon', 'ell', 'holes'] as const
export type ZipShape = (typeof zipShapes)[number]
export const zipRulesVersion = 2
export const zipMaxWidth = 15
export const zipMaxCells = zipMaxWidth * zipMaxWidth
/** Mobile is the leading experience: generated boards stay within 8 columns by 10 rows. */
export const zipMobileMaxWidth = 8
export const zipMobileMaxHeight = 10

/** The puzzle the player can see: playable cells, checkpoints and blocked edges. */
export interface ZipContent {
  width: number
  height: number
  /** Playable cell indices. Omitted by the first pre-release rectangle levels. */
  cells?: number[]
  shape?: ZipShape
  /** Cell indices of checkpoint 1 through N, in order. */
  checkpoints: number[]
  /** Blocked edges, encoded as sorted `a-b` cell-index pairs. */
  walls: string[]
}

export const zipTierSchema = z.enum(zipTiers)
export const zipShapeSchema = z.enum(zipShapes)
const cellSchema = z.number().int().min(0).max(zipMaxCells - 1)
export const zipContentSchema = z.object({
  width: z.number().int().min(4).max(zipMaxWidth),
  height: z.number().int().min(4).max(zipMaxWidth),
  cells: z.array(cellSchema).min(4).max(zipMaxCells).optional(),
  shape: zipShapeSchema.optional(),
  checkpoints: z.array(cellSchema).min(2).max(zipMaxCells),
  walls: z.array(z.string().regex(/^\d{1,3}-\d{1,3}$/)).max(zipMaxCells * 3),
})

export function zipPlayableCells(content: Pick<ZipContent, 'width' | 'height' | 'cells'>): number[] {
  if (content.cells) return content.cells
  return Array.from({ length: content.width * content.height }, (_, index) => index)
}

export function zipPlayableSet(content: Pick<ZipContent, 'width' | 'height' | 'cells'>) {
  return new Set(zipPlayableCells(content))
}

export function zipCellCount(content: Pick<ZipContent, 'width' | 'height' | 'cells'>) {
  return content.cells?.length ?? content.width * content.height
}

export function zipRow(index: number, width: number) {
  return Math.floor(index / width)
}

export function zipColumn(index: number, width: number) {
  return index % width
}

export function zipNeighbors(index: number, width: number, height: number, playable?: ReadonlySet<number>): number[] {
  const row = zipRow(index, width)
  const column = zipColumn(index, width)
  const cells: number[] = []
  if (row > 0) cells.push(index - width)
  if (row + 1 < height) cells.push(index + width)
  if (column > 0) cells.push(index - 1)
  if (column + 1 < width) cells.push(index + 1)
  return playable ? cells.filter(cell => playable.has(cell)) : cells
}

export function zipEdgeKey(first: number, second: number) {
  return first < second ? first + '-' + second : second + '-' + first
}

export function zipEdgesOf(path: readonly number[]) {
  const edges = new Set<string>()
  for (let index = 0; index + 1 < path.length; index += 1)
    edges.add(zipEdgeKey(path[index]!, path[index + 1]!))
  return edges
}

export function zipCheckpointAt(content: Pick<ZipContent, 'checkpoints'>) {
  return new Map(content.checkpoints.map((cell, index) => [cell, index + 1]))
}

/** Two checkpoints touch when they share an edge and no wall separates them. */
export function zipCheckpointsTouch(content: ZipContent, first: number, second: number) {
  if (!zipNeighbors(first, content.width, content.height, zipPlayableSet(content)).includes(second)) return false
  return !new Set(content.walls).has(zipEdgeKey(first, second))
}

/**
 * Remove checkpoint hints that sit next to each other without a wall between
 * them. The hidden road is unchanged; only redundant numbered stops disappear.
 */
export function normalizeZipCheckpoints(content: ZipContent): ZipContent {
  if (content.checkpoints.length <= 2) return content
  const start = content.checkpoints[0]!
  const end = content.checkpoints[content.checkpoints.length - 1]!
  const kept = [start]
  for (const checkpoint of content.checkpoints.slice(1, -1)) {
    if (kept.some(previous => zipCheckpointsTouch(content, previous, checkpoint))) continue
    kept.push(checkpoint)
  }
  const withoutEndTouches = kept.filter(cell => cell === start ||
    !zipCheckpointsTouch(content, cell, end))
  withoutEndTouches.push(end)
  return withoutEndTouches.length === content.checkpoints.length
    ? content : { ...content, checkpoints: withoutEndTouches }
}

/** Keep a two-checkpoint board from becoming the default for a large route. */
function ensureCheckpointHint(content: ZipContent, path: readonly number[]): ZipContent {
  if (content.checkpoints.length >= 3) return content
  for (let index = 1; index < path.length - 1; index += 1) {
    const cell = path[index]!
    if (content.checkpoints.includes(cell)) continue
    if (content.checkpoints.some(checkpoint => zipCheckpointsTouch(content, checkpoint, cell))) continue
    const checkpoints = [...content.checkpoints, cell]
      .sort((left, right) => path.indexOf(left) - path.indexOf(right))
    return { ...content, checkpoints }
  }
  return content
}

export function zipShapeName(content: Pick<ZipContent, 'shape'>): ZipShape {
  return content.shape ?? 'square'
}

/** Structural validation of a stored or generated level. */
export function zipContentIssue(input: ZipContent): string | undefined {
  if (!Number.isInteger(input.width) || !Number.isInteger(input.height)) return 'zip_level_invalid'
  if (input.width < 4 || input.height < 4 || input.width > zipMaxWidth || input.height > zipMaxWidth)
    return 'zip_level_unsupported'
  if (input.width * input.height > zipMaxCells) return 'zip_level_unsupported'
  if (input.shape !== undefined && !zipShapes.includes(input.shape)) return 'zip_level_invalid'
  const playable = zipPlayableSet(input)
  if (playable.size < 4 || playable.size > zipMaxCells) return 'zip_level_cells'
  if (input.cells) {
    if (input.cells.length !== playable.size || [...playable].some(cell => cell < 0 || cell >= input.width * input.height))
      return 'zip_level_cells'
  }
  // A solution cannot fill disconnected regions.
  const start = playable.values().next().value as number | undefined
  if (start === undefined) return 'zip_level_cells'
  const seen = new Set([start])
  const queue = [start]
  for (let head = 0; head < queue.length; head += 1) {
    for (const next of zipNeighbors(queue[head]!, input.width, input.height, playable)) {
      if (seen.has(next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  if (seen.size !== playable.size) return 'zip_level_cells'
  if (input.checkpoints.length < 2 || input.checkpoints.length > playable.size) return 'zip_level_checkpoints'
  if (new Set(input.checkpoints).size !== input.checkpoints.length) return 'zip_level_checkpoints'
  if (input.checkpoints.some(cell => !playable.has(cell))) return 'zip_level_checkpoints'
  const walls = new Set<string>()
  for (const wall of input.walls) {
    const [left, right] = wall.split('-')
    const first = Number(left)
    const second = Number(right)
    if (!Number.isInteger(first) || !Number.isInteger(second) || first >= second) return 'zip_level_walls'
    if (!playable.has(first) || !playable.has(second)) return 'zip_level_walls'
    if (!zipNeighbors(first, input.width, input.height, playable).includes(second)) return 'zip_level_walls'
    if (walls.has(wall)) return 'zip_level_walls'
    walls.add(wall)
  }
  return undefined
}

export function parseZipContent(input: unknown): ZipContent {
  const parsed = zipContentSchema.safeParse(input)
  if (!parsed.success) throw new GameRuleError('zip_level_invalid')
  const issue = zipContentIssue(parsed.data)
  if (issue) throw new GameRuleError(issue)
  return normalizeZipCheckpoints(parsed.data)
}

/**
 * Validate a path prefix or a completed path.
 *
 * A prefix may stop anywhere. A completed path must use every playable cell
 * exactly once, start on checkpoint 1 and finish on the last checkpoint. The
 * last checkpoint cannot be entered before the final cell.
 */
export function zipPathIssue(content: ZipContent, path: readonly number[], completed: boolean): string | undefined {
  const playable = zipPlayableSet(content)
  const cells = playable.size
  if (path.length > cells) return 'zip_path_length'
  if (!path.length) return completed ? 'zip_path_incomplete' : undefined
  if (path[0] !== content.checkpoints[0]) return 'zip_path_start'
  const walls = new Set(content.walls)
  const checkpoints = zipCheckpointAt(content)
  const seen = new Set<number>()
  let expected = 2
  for (let index = 0; index < path.length; index += 1) {
    const cell = path[index]!
    if (!Number.isInteger(cell) || !playable.has(cell)) return 'zip_path_cell'
    if (seen.has(cell)) return 'zip_path_repeat'
    seen.add(cell)
    if (index === 0) continue
    const previous = path[index - 1]!
    if (!zipNeighbors(previous, content.width, content.height, playable).includes(cell)) return 'zip_path_step'
    if (walls.has(zipEdgeKey(previous, cell))) return 'zip_path_wall'
    const checkpoint = checkpoints.get(cell)
    if (checkpoint !== undefined) {
      if (checkpoint !== expected) return 'zip_path_checkpoint'
      if (checkpoint === content.checkpoints.length && (index < path.length - 1 || path.length !== cells))
        return 'zip_path_finish'
      expected += 1
    }
  }
  if (completed) {
    if (path.length !== cells) return 'zip_path_incomplete'
    if (path[path.length - 1] !== content.checkpoints[content.checkpoints.length - 1]) return 'zip_path_finish'
  }
  return undefined
}

export function zipPathComplete(content: ZipContent, path: readonly number[]) {
  return path.length === zipCellCount(content) && zipPathIssue(content, path, true) === undefined
}

/** The checkpoint number the player must reach next, or N + 1 when complete. */
export function zipNextCheckpoint(content: ZipContent, path: readonly number[]) {
  const checkpoints = zipCheckpointAt(content)
  let next = 1
  for (const cell of path) if (checkpoints.get(cell) === next) next += 1
  return next
}

/** A rejected or applied tap, drag or key press. UI-agnostic so every surface shares it. */
export type ZipStepIssue = 'zip_move_start' | 'zip_move_adjacent' | 'zip_move_wall' | 'zip_move_checkpoint' | 'zip_move_finish'
export interface ZipStepResult {
  path: number[]
  issue?: ZipStepIssue
  /** The tap landed on the existing line and removed later cells. */
  truncated?: boolean
  completed?: boolean
}

/**
 * Apply one cell to the line. Tapping a cell already on the line truncates back
 * to it, which makes dragging backwards and click-to-undo feel the same.
 */
export function zipStep(content: ZipContent, path: readonly number[], cell: number): ZipStepResult {
  const playable = zipPlayableSet(content)
  if (!Number.isInteger(cell) || !playable.has(cell)) return { path: [...path], issue: 'zip_move_adjacent' }
  const existing = path.indexOf(cell)
  if (existing >= 0) {
    if (existing === path.length - 1) return { path: [...path] }
    return { path: path.slice(0, existing + 1), truncated: true }
  }
  if (!path.length) return cell === content.checkpoints[0]
    ? { path: [cell] } : { path: [], issue: 'zip_move_start' }
  const head = path[path.length - 1]!
  if (!zipNeighbors(head, content.width, content.height, playable).includes(cell))
    return { path: [...path], issue: 'zip_move_adjacent' }
  if (new Set(content.walls).has(zipEdgeKey(head, cell)))
    return { path: [...path], issue: 'zip_move_wall' }
  const checkpoint = zipCheckpointAt(content).get(cell)
  if (checkpoint !== undefined) {
    if (checkpoint !== zipNextCheckpoint(content, path))
      return { path: [...path], issue: 'zip_move_checkpoint' }
    if (checkpoint === content.checkpoints.length && path.length + 1 !== playable.size)
      return { path: [...path], issue: 'zip_move_finish' }
  }
  const next = [...path, cell]
  return { path: next, completed: zipPathComplete(content, next) }
}



// ---------------------------------------------------------------------------
// Shape templates, generation and the difficulty rater
// ---------------------------------------------------------------------------

export const zipShapeTitles: Readonly<Record<ZipShape, string>> = {
  square: 'Square', rectangle: 'Rectangle', diamond: 'Diamond', octagon: 'Octagon', ell: 'L-shape',
  holes: 'Holes',
}

interface ZipTemplate {
  id: string
  shape: ZipShape
  width: number
  height: number
  /** Playable cells in row-major order. */
  cells: number[]
  /** A known Hamiltonian route used as the starting point for the backbite. */
  path: number[]
}

function fullCells(width: number, height: number) {
  return Array.from({ length: width * height }, (_, index) => index)
}

function serpentinePath(width: number, height: number) {
  const path: number[] = []
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1)
      path.push(row * width + (row % 2 === 0 ? column : width - 1 - column))
  }
  return path
}

function rectangleTemplate(shape: 'square' | 'rectangle', width: number, height: number): ZipTemplate {
  return { id: shape + width + 'x' + height, shape, width, height, cells: fullCells(width, height),
    path: serpentinePath(width, height) }
}

function diamondTemplate(size: number, cells: number[], path: number[]): ZipTemplate {
  return { id: 'diamond' + size, shape: 'diamond', width: size, height: size, cells, path }
}

function octagonTemplate(width: number, height: number, cells: number[], path: number[]): ZipTemplate {
  return { id: 'octagon' + width + 'x' + height, shape: 'octagon', width, height, cells, path }
}

function holesTemplate(width: number, height: number, cells: number[], path: number[]): ZipTemplate {
  return { id: 'holes' + width + 'x' + height, shape: 'holes', width, height, cells, path }
}

/**
 * An L made from a full-width top bar and a narrower bottom leg. The route is
 * constructed, so no search is needed: the top bar snakes down and the leg
 * continues from the top bar's last square.
 */
function ellTemplate(size: number, cut: number): ZipTemplate {
  const top = size - cut
  const cells: number[] = []
  for (let row = 0; row < size; row += 1) {
    const width = row < top ? size : size - cut
    for (let column = 0; column < width; column += 1) cells.push(row * size + column)
  }
  const path: number[] = []
  const lastTopRow = top - 1
  const lastRowEven = lastTopRow % 2 === 0
  for (let row = 0; row < top; row += 1) {
    const leftToRight = lastRowEven ? row % 2 === 1 : row % 2 === 0
    for (let step = 0; step < size; step += 1) {
      const column = leftToRight ? step : size - 1 - step
      path.push(row * size + column)
    }
  }
  // The top bar ends in column 0; follow it down and snake through the leg.
  for (let row = top; row < size; row += 1) {
    const leftToRight = (row - top) % 2 === 0
    for (let step = 0; step < size - cut; step += 1) {
      const column = leftToRight ? step : size - cut - 1 - step
      path.push(row * size + column)
    }
  }
  return { id: 'ell' + size + '-' + cut, shape: 'ell', width: size, height: size, cells, path }
}

const diamond8Cells = [3,4,10,11,12,13,17,18,19,20,21,22,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,41,42,43,44,45,46,50,51,52,53,59,60]
const diamond8Path = [3,4,12,13,21,22,30,31,39,38,46,45,53,52,60,59,51,50,42,41,33,32,24,25,17,18,10,11,19,20,28,29,37,36,44,43,35,27,26,34]

const holes8x10Cells = [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,37,38,39,40,41,42,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79]
const holes8x10Path = [0,8,16,24,32,40,48,56,64,72,73,65,57,49,41,33,25,17,9,1,2,10,18,26,34,42,50,58,66,74,75,67,59,51,52,60,68,76,77,69,61,53,45,37,29,28,27,19,11,3,4,12,20,21,13,5,6,7,15,14,22,23,31,30,38,39,47,46,54,55,63,62,70,78,79,71]

const octagon8x10Cells = [1,2,3,4,5,6,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,73,74,75,76,77,78]
const octagon8x10Path = [1,2,3,4,5,6,14,15,23,31,39,47,55,63,71,70,78,77,69,61,62,54,46,38,30,22,21,13,12,20,28,29,37,45,53,52,44,36,35,27,19,11,10,18,26,34,42,43,51,50,58,59,60,68,76,75,67,66,74,73,65,64,56,57,49,48,40,41,33,32,24,25,17,9,8,16]

export const zipTemplates: readonly ZipTemplate[] = [
  ...[6, 7, 8].map(size => rectangleTemplate('square', size, size)),
  ...([[4, 8], [8, 4], [4, 10], [5, 10], [6, 8], [8, 6], [7, 9], [8, 10], [6, 10]] as const)
    .map(([width, height]) => rectangleTemplate('rectangle', width, height)),
  diamondTemplate(8, diamond8Cells, diamond8Path),
  octagonTemplate(8, 10, octagon8x10Cells, octagon8x10Path),
  holesTemplate(8, 10, holes8x10Cells, holes8x10Path),
  ellTemplate(8, 3),
]

function neighborMap(width: number, height: number, cells: readonly number[]) {
  const playable = new Set(cells)
  return new Map(cells.map(cell => [cell, zipNeighbors(cell, width, height, playable)]))
}

/** The backbite move keeps a Hamiltonian path while randomising its route. */
function backbite(path: number[], neighbors: ReadonlyMap<number, readonly number[]>, random: () => number) {
  const cells = path.length
  const iterations = Math.max(900, cells * 22)
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    if (random() < 0.5) {
      const endpoint = path[0]!
      const candidates: number[] = []
      for (let index = 2; index < cells; index += 1)
        if (neighbors.get(endpoint)!.includes(path[index]!)) candidates.push(index)
      if (!candidates.length) continue
      const at = candidates[Math.floor(random() * candidates.length)]!
      path.splice(0, at, ...path.slice(0, at).reverse())
    } else {
      const endpoint = path[cells - 1]!
      const candidates: number[] = []
      for (let index = 0; index < cells - 2; index += 1)
        if (neighbors.get(endpoint)!.includes(path[index]!)) candidates.push(index)
      if (!candidates.length) continue
      const at = candidates[Math.floor(random() * candidates.length)]!
      path.splice(at + 1, cells - at - 1, ...path.slice(at + 1).reverse())
    }
  }
  return path
}

function checkpointIndices(cells: number, count: number, random: () => number) {
  const internal = Math.max(0, Math.min(count - 2, cells - 2))
  if (!internal) return [0, cells - 1]
  const indices = [0]
  const buckets = internal + 1
  for (let bucket = 0; bucket < internal; bucket += 1) {
    const start = 1 + Math.floor(((cells - 2) * bucket) / buckets)
    const end = 1 + Math.floor(((cells - 2) * (bucket + 1)) / buckets) - 1
    const at = start + Math.floor(random() * Math.max(1, end - start + 1))
    indices.push(Math.min(cells - 2, at))
  }
  indices.push(cells - 1)
  return indices
}

function sortedWalls(walls: Iterable<string>) {
  return [...new Set(walls)].sort((left, right) => {
    const [a1 = 0, b1 = 0] = left.split('-').map(Number)
    const [a2 = 0, b2 = 0] = right.split('-').map(Number)
    return a1 - a2 || b1 - b2
  })
}

function chooseWalls(template: ZipTemplate, path: readonly number[], count: number, random: () => number) {
  const pathEdges = zipEdgesOf(path)
  const pathCells = new Set(path)
  const neighbors = neighborMap(template.width, template.height, template.cells)
  const candidates: { key: string; near: boolean }[] = []
  for (const cell of template.cells) {
    for (const next of neighbors.get(cell)!) {
      if (next < cell) continue
      const key = zipEdgeKey(cell, next)
      if (pathEdges.has(key)) continue
      candidates.push({ key, near: pathCells.has(cell) || pathCells.has(next) })
    }
  }
  const near = candidates.filter(candidate => candidate.near)
  const far = candidates.filter(candidate => !candidate.near)
  const pool = [...near, ...far]
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    ;[pool[index], pool[swap]] = [pool[swap]!, pool[index]!]
  }
  return sortedWalls(pool.slice(0, Math.min(count, pool.length)).map(candidate => candidate.key))
}

export interface ZipRatingMetrics {
  thinkStops: number
  maxChoices: number
  forcedRatio: number
  cells: number
  shape: ZipShape
  width: number
  height: number
  checkpoints: number
  walls: number
}

export interface ZipRating {
  tier: ZipTier
  /** The primary score: how many times the easiest found route has to stop and choose. */
  score: number
  metrics: ZipRatingMetrics
}

export function zipTierForScore(score: number): ZipTier {
  if (score < 40) return 'Easy'
  if (score < 60) return 'Medium'
  if (score < 85) return 'Hard'
  if (score < 110) return 'Extreme'
  return 'Genius'
}

interface RatingState {
  path: number[]
  visited: bigint
  expected: number
  thinkStops: number
  maxChoices: number
}

function bit(cell: number) {
  return 1n << BigInt(cell)
}

function safeMoves(
  content: ZipContent,
  neighbors: ReadonlyMap<number, readonly number[]>,
  walls: ReadonlySet<string>,
  path: readonly number[],
  visited: bigint,
  expected: number,
): number[] {
  const head = path[path.length - 1]
  if (head === undefined) return []
  const playable = content.cells?.length ?? content.width * content.height
  const at = zipCheckpointAt(content)
  const end = content.checkpoints[content.checkpoints.length - 1]!
  const moves: number[] = []
  for (const next of neighbors.get(head)!) {
    if ((visited & bit(next)) !== 0n) continue
    if (walls.has(zipEdgeKey(head, next))) continue
    const checkpoint = at.get(next)
    if (checkpoint !== undefined) {
      if (checkpoint !== expected) continue
      if (checkpoint === content.checkpoints.length && path.length + 1 !== playable) continue
    }
    const nextVisited = visited | bit(next)
    let dead = false
    for (const lost of neighbors.get(head)!) {
      if (lost === next || (nextVisited & bit(lost)) !== 0n) continue
      let degree = 0
      for (const option of neighbors.get(lost)!) {
        if ((nextVisited & bit(option)) === 0n || option === next) degree += 1
      }
      if (lost === end ? degree < 1 : degree < 2) { dead = true; break }
    }
    if (dead) continue
    // Every unvisited square must still be reachable from the new head.
    let seen = nextVisited | bit(next)
    const queue = [next]
    let reached = 1
    const unvisited = playable - path.length - 1
    for (let index = 0; index < queue.length; index += 1) {
      for (const option of neighbors.get(queue[index]!)!) {
        if ((seen & bit(option)) !== 0n || walls.has(zipEdgeKey(queue[index]!, option))) continue
        seen |= bit(option)
        queue.push(option)
        reached += 1
      }
    }
    if (reached - 1 !== unvisited) continue
    moves.push(next)
  }
  return moves
}

interface AdvanceResult {
  done: boolean
  state?: RatingState
  moves?: number[]
  path?: number[]
  visited?: bigint
  expected?: number
  thinkStops?: number
  maxChoices?: number
}

function advance(
  content: ZipContent,
  neighbors: ReadonlyMap<number, readonly number[]>,
  walls: ReadonlySet<string>,
  state: RatingState,
): AdvanceResult {
  const cells = content.cells?.length ?? content.width * content.height
  const at = zipCheckpointAt(content)
  let path = [...state.path]
  let visited = state.visited
  let expected = state.expected
  let maxChoices = state.maxChoices
  while (path.length < cells) {
    const moves = safeMoves(content, neighbors, walls, path, visited, expected)
    if (!moves.length) return { done: false }
    if (moves.length === 1) {
      const next = moves[0]!
      path.push(next)
      visited |= bit(next)
      if (at.get(next) === expected) expected += 1
      continue
    }
    return { done: false, moves, path, visited, expected, thinkStops: state.thinkStops,
      maxChoices: Math.max(maxChoices, moves.length) }
  }
  return { done: true, state: { path, visited, expected, thinkStops: state.thinkStops, maxChoices } }
}

export function zipSafeMovesForTest(content: ZipContent, path: readonly number[]): number[] {
  const cells = content.cells ?? fullCells(content.width, content.height)
  const neighbors = neighborMap(content.width, content.height, cells)
  const walls = new Set(content.walls)
  let visited = 0n
  for (const cell of path) visited |= bit(cell)
  return safeMoves(content, neighbors, walls, path, visited, zipNextCheckpoint(content, path))
}

function rateFoundPath(content: ZipContent, path: readonly number[]): { thinkStops: number; maxChoices: number } {
  const neighbors = neighborMap(content.width, content.height, content.cells ?? fullCells(content.width, content.height))
  const walls = new Set(content.walls)
  const at = zipCheckpointAt(content)
  let visited = 0n
  let expected = 2
  let thinkStops = 0
  let maxChoices = 0
  for (let index = 0; index < path.length; index += 1) {
    if (index > 0) {
      const moves = safeMoves(content, neighbors, walls, path.slice(0, index), visited, expected)
      if (moves.length > 1) {
        thinkStops += 1
        maxChoices = Math.max(maxChoices, moves.length)
      }
    }
    visited |= bit(path[index]!)
    if (at.get(path[index]!) === expected) expected += 1
  }
  return { thinkStops, maxChoices }
}

function ratingFrom(content: ZipContent, path: readonly number[]): ZipRating {
  const found = rateFoundPath(content, path)
  const cells = content.cells?.length ?? content.width * content.height
  // A rough expected playtime for an average player: scanning/filling a square,
  // stopping at a real decision, and a little extra for wide branching. The
  // tier labels are based on this expected time, not on board size alone.
  const checkpoints = content.checkpoints.length
  // A numbered stop is a hint. Sparse boards are harder than the same road with
  // regular stops; clustered stops are redundant and are removed before this.
  const hintAdjustment = (8 - Math.min(8, checkpoints)) * 4 -
    Math.max(0, checkpoints - 8) * 2
  const score = Math.max(1, Math.round(cells * 0.55 + found.thinkStops * 2.5 +
    Math.max(0, found.maxChoices - 2) * 1.5 + hintAdjustment))
  const metrics: ZipRatingMetrics = {
    thinkStops: found.thinkStops, maxChoices: found.maxChoices,
    forcedRatio: cells - found.thinkStops,
    cells,
    shape: zipShapeName(content), width: content.width, height: content.height,
    checkpoints: content.checkpoints.length, walls: content.walls.length,
  }
  return { tier: zipTierForScore(score), score, metrics }
}

/**
 * Rate the visible board by finding an easy route. The search keeps a small
 * beam of partial routes, always following forced moves and only branching at
 * genuine choices. It is a heuristic, not a proof that no easier route exists;
 * the brute-force test helper checks it on small boards.
 */
export function rateZipContent(content: ZipContent, proof?: readonly number[]): ZipRating {
  const cellList = content.cells ?? fullCells(content.width, content.height)
  const cells = cellList.length
  const neighbors = neighborMap(content.width, content.height, cellList)
  const walls = new Set(content.walls)
  const at = zipCheckpointAt(content)
  const start = content.checkpoints[0]!
  const beamWidth = 64
  let beam: RatingState[] = [{ path: [start], visited: bit(start), expected: 2, thinkStops: 0, maxChoices: 0 }]
  let best: RatingState | undefined
  for (let round = 0; round < cells + 2; round += 1) {
    const next: RatingState[] = []
    for (const state of beam) {
      const result = advance(content, neighbors, walls, state)
      if (result.done && result.state) {
        if (!best || result.state.thinkStops < best.thinkStops) best = result.state
        continue
      }
      if (!result.moves?.length) continue
      const branchMax = Math.max(state.maxChoices, result.moves.length)
      for (const move of result.moves) {
        const path = [...result.path!, move]
        const visited = result.visited! | bit(move)
        const expected = at.get(move) === result.expected ? result.expected! + 1 : result.expected!
        next.push({ path, visited, expected, thinkStops: result.thinkStops! + 1, maxChoices: branchMax })
      }
    }
    if (!next.length) break
    next.sort((left, right) => left.thinkStops - right.thinkStops ||
      right.path.length - left.path.length || left.maxChoices - right.maxChoices)
    beam = next.slice(0, beamWidth)
    if (best && beam[0]!.thinkStops >= best.thinkStops) break
  }
  const candidates: ZipRating[] = []
  if (best) candidates.push(ratingFrom(content, best.path))
  if (proof && !zipPathIssue(content, proof, true)) candidates.push(ratingFrom(content, proof))
  if (!candidates.length) {
    const solved = zipSolve(content, 1, 1_500_000)
    if (solved.solutions[0]) candidates.push(ratingFrom(content, solved.solutions[0]))
  }
  if (!candidates.length) throw new GameRuleError('zip_level_unsolved')
  return candidates.sort((left, right) => left.score - right.score)[0]!
}

/** Test-only ground truth: enumerate all solutions on a small board. */
export function zipBruteForceRating(content: ZipContent): ZipRating | undefined {
  const solved = zipSolve(content, 100_000, 5_000_000)
  if (!solved.solutions.length) return undefined
  let best: ZipRating | undefined
  for (const path of solved.solutions) {
    const rating = ratingFrom(content, path)
    if (!best || rating.score < best.score) best = rating
  }
  return best
}

export interface ZipPuzzle {
  content: ZipContent
  /** The hidden path the generator verified. Never persisted with the level. */
  solution: number[]
  rating: ZipRating
}

/**
 * Generate one varied board from a seed. Shape, size, checkpoint count and wall
 * count are all ingredients; the rating decides the difficulty tier.
 */
export function generateZipPuzzle(seed: string, version = zipGeneratorVersion): ZipPuzzle {
  const random = createRandom(seed, version)
  const template = zipTemplates[Math.floor(random() * zipTemplates.length)]!
  if (template.width > zipMobileMaxWidth || template.height > zipMobileMaxHeight)
    throw new GameRuleError('zip_generation_failed')
  const neighbors = neighborMap(template.width, template.height, template.cells)
  const path = backbite([...template.path], neighbors, random)
  const maximumHints = Math.min(24, Math.max(1, Math.floor(path.length / 2)))
  const allowSparse = random() < (path.length <= 20 ? 0.25 : 0.03)
  const minimumHints = allowSparse ? 2 : 3
  const checkpoints = minimumHints + Math.floor(random() *
    Math.max(1, maximumHints - minimumHints + 1))
  const checkpointCount = Math.min(path.length, checkpoints)
  const indices = checkpointIndices(path.length, checkpointCount, random)
  const walls = Math.floor(random() * (Math.min(30, Math.max(2, Math.floor(path.length / 4))) + 1))
  const content: ZipContent = ensureCheckpointHint(normalizeZipCheckpoints({
    width: template.width, height: template.height, cells: [...template.cells], shape: template.shape,
    checkpoints: indices.map(index => path[index]!), walls: chooseWalls(template, path, walls, random),
  }), path)
  if (zipPathIssue(content, path, true)) throw new GameRuleError('zip_generation_failed')
  return { content, solution: path, rating: rateZipContent(content, path) }
}

export function generateZipContent(seed: string, version = zipGeneratorVersion): ZipContent {
  return generateZipPuzzle(seed, version).content
}

/** The exact starting puzzle, used for the leaderboard cooldown. */
export function zipPuzzleContent(content: ZipContent, generatorVersion = zipGeneratorVersion) {
  return 'zip|v' + generatorVersion + '|' + content.width + 'x' + content.height + '|' +
    (content.cells?.join(',') ?? 'rect') + '|' + content.checkpoints.join(',') + '|' + content.walls.join(',')
}

/** Find up to `limit` solutions. Used by authored content, tests and legacy checks. */
export interface ZipSolveResult {
  solutions: number[][]
  complete: boolean
  nodes: number
}

export function zipSolve(content: ZipContent, limit = 2, budget = 350_000): ZipSolveResult {
  const playable = zipPlayableSet(content)
  const cells = playable.size
  const { width, height, checkpoints } = content
  const start = checkpoints[0]!
  const end = checkpoints[checkpoints.length - 1]!
  const at = zipCheckpointAt(content)
  const walls = new Set(content.walls)
  const neighbors = new Map([...playable].map(cell => [cell, zipNeighbors(cell, width, height, playable)]))
  const visited = new Uint8Array(zipMaxCells)
  const reach = new Int32Array(zipMaxCells)
  let reachStamp = 0
  const path = [start]
  visited[start] = 1
  const solutions: number[][] = []
  let nodes = 0
  let exhausted = false

  function connected(from: number) {
    reachStamp += 1
    reach[from] = reachStamp
    const queue = [from]
    let seen = 1
    let total = 1
    for (const cell of playable) if (!visited[cell]) total += 1
    for (let head = 0; head < queue.length; head += 1) {
      const cell = queue[head]!
      for (const next of neighbors.get(cell)!) {
        if (reach[next] === reachStamp || visited[next]) continue
        if (walls.has(zipEdgeKey(cell, next))) continue
        reach[next] = reachStamp
        seen += 1
        queue.push(next)
      }
    }
    return seen === total
  }

  function search(current: number, expected: number) {
    nodes += 1
    if (nodes > budget) { exhausted = true; return }
    if (path.length === cells) {
      if (current === end && expected === checkpoints.length + 1) solutions.push([...path])
      return
    }
    if (current === end) return
    for (const next of neighbors.get(current)!) {
      if (visited[next]) continue
      if (walls.has(zipEdgeKey(current, next))) continue
      const checkpoint = at.get(next)
      if (checkpoint !== undefined) {
        if (checkpoint !== expected) continue
        if (checkpoint === checkpoints.length && path.length + 1 < cells) continue
      }
      visited[next] = 1
      path.push(next)
      let dead = false
      for (const lost of neighbors.get(current)!) {
        if (lost === next || visited[lost]) continue
        let degree = 0
        for (const option of neighbors.get(lost)!) if (!visited[option] || option === next) degree += 1
        if (lost === end ? degree < 1 : degree < 2) { dead = true; break }
      }
      if (!dead && !connected(next)) dead = true
      if (!dead) search(next, checkpoint === undefined ? expected : expected + 1)
      visited[next] = 0
      path.pop()
      if (solutions.length >= limit || exhausted) return
    }
  }

  search(start, 2)
  return { solutions, complete: !exhausted, nodes }
}
