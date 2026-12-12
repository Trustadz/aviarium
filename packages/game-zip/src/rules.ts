import { z } from 'zod'
import { GameRuleError } from '../../game-sdk/src/game.js'
import { zipGeneratorVersion } from './random.js'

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
 * Authoring helper: remove checkpoint hints that sit next to each other without
 * a wall between them. It is deliberately not applied by `parseZipContent`,
 * because uniqueness must be graded against the board exactly as stored.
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
  return parsed.data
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

export const zipShapeTitles: Readonly<Record<ZipShape, string>> = {
  square: 'Square', rectangle: 'Rectangle', diamond: 'Diamond', octagon: 'Octagon', ell: 'L-shape',
  holes: 'Holes',
}


/** Exact starting-puzzle key used for leaderboard cooldowns. */
export function zipPuzzleContent(content: ZipContent, generatorVersion = zipGeneratorVersion) {
  return 'zip|v' + generatorVersion + '|' + content.width + 'x' + content.height + '|' +
    (content.cells?.join(',') ?? 'rect') + '|' + content.checkpoints.join(',') + '|' + content.walls.join(',')
}
