import { GameRuleError } from '../../game-sdk/src/game.js'
import {
  zipEdgesOf, zipPathIssue, zipTiers, type ZipContent, type ZipShape, type ZipTier,
} from './rules.js'
import { createRandom, zipGeneratorVersion } from './random.js'
import {
  assessZipContent, zipDifficultyConfig, type ZipAssessment, type ZipDifficultyConfig,
} from './difficulty.js'
import { zipContentKey, zipCountSolutions } from './graph.js'

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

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
  rectangleTemplate('square', 4, 4),
  rectangleTemplate('square', 5, 5),
  rectangleTemplate('square', 6, 6),
  rectangleTemplate('square', 7, 7),
  rectangleTemplate('square', 8, 8),
  ...([[4, 5], [5, 4], [4, 6], [6, 4], [5, 6], [6, 5], [6, 7], [7, 6], [7, 8], [8, 7],
    [7, 9], [8, 9], [8, 10], [4, 8], [8, 4], [4, 10], [6, 8], [8, 6]] as const)
    .map(([width, height]) => rectangleTemplate('rectangle', width, height)),
  diamondTemplate(8, diamond8Cells, diamond8Path),
  octagonTemplate(8, 10, octagon8x10Cells, octagon8x10Path),
  holesTemplate(8, 10, holes8x10Cells, holes8x10Path),
  ellTemplate(8, 3),
]

function templateClass(template: ZipTemplate) {
  const cells = template.cells.length
  if (cells < 25) return 1
  if (cells < 36) return 2
  if (cells < 49) return 3
  if (cells < 64) return 4
  return 5
}

const classTemplates = [1, 2, 3, 4, 5].map(level =>
  zipTemplates.filter(template => templateClass(template) === level))

// ---------------------------------------------------------------------------
// Candidate construction
// ---------------------------------------------------------------------------

interface GenerationParams {
  template: ZipTemplate
  sizeClass: number
  checkpointDensity: number
  wallFraction: number
  evenCheckpoints: boolean
}

function paramsForSeed(seed: string, version: number): GenerationParams {
  const random = createRandom(seed + '|params', version)
  const prefixed = /^z([1-5])\./.exec(seed)
  const sizeClass = prefixed ? Number(prefixed[1]) : 1 + Math.floor(random() * 5)
  const pool = classTemplates[sizeClass - 1]!
  const template = pool[Math.floor(random() * pool.length)]!
  const densityFloor = [0.50, 0.38, 0.26, 0.16, 0.09][sizeClass - 1]!
  const densitySpan = [0.14, 0.14, 0.12, 0.12, 0.10][sizeClass - 1]!
  const wallFloor = [0.18, 0.14, 0.08, 0.05, 0.02][sizeClass - 1]!
  const wallSpan = [0.16, 0.14, 0.10, 0.08, 0.06][sizeClass - 1]!
  return {
    template,
    sizeClass,
    checkpointDensity: densityFloor + random() * densitySpan,
    wallFraction: wallFloor + random() * wallSpan,
    evenCheckpoints: sizeClass <= 2,
  }
}

function neighborMap(width: number, height: number, cells: readonly number[]) {
  const playable = new Set(cells)
  return new Map(cells.map(cell => {
    const neighbors: number[] = []
    const row = Math.floor(cell / width)
    const column = cell % width
    for (const [nextRow, nextColumn] of [[row - 1, column], [row + 1, column],
      [row, column - 1], [row, column + 1]] as const) {
      if (nextRow < 0 || nextColumn < 0 || nextRow >= height || nextColumn >= width) continue
      const next = nextRow * width + nextColumn
      if (playable.has(next)) neighbors.push(next)
    }
    return [cell, neighbors] as const
  }))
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

function evenCheckpointIndices(cells: number, count: number, random: () => number) {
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

function randomCheckpointIndices(cells: number, count: number, random: () => number) {
  const internal = Math.max(0, Math.min(count - 2, cells - 2))
  const pool = Array.from({ length: Math.max(0, cells - 2) }, (_, index) => index + 1)
  for (let index = 0; index < internal && index < pool.length; index += 1) {
    const swap = index + Math.floor(random() * (pool.length - index))
    ;[pool[index], pool[swap]] = [pool[swap]!, pool[index]!]
  }
  const indices = [0, ...pool.slice(0, internal).sort((left, right) => left - right), cells - 1]
  return [...new Set(indices)]
}

function sortedWalls(walls: Iterable<string>) {
  return [...new Set(walls)].sort((left, right) => {
    const [a1 = 0, b1 = 0] = left.split('-').map(Number)
    const [a2 = 0, b2 = 0] = right.split('-').map(Number)
    return a1 - a2 || b1 - b2
  })
}

interface BuiltCandidate {
  content: ZipContent
  solution: number[]
}

function buildCandidate(seed: string, version: number, params: GenerationParams): BuiltCandidate | undefined {
  const random = createRandom(seed + '|board', version)
  const template = params.template
  const neighbors = neighborMap(template.width, template.height, template.cells)
  const path = backbite([...template.path], neighbors, random)
  const cells = path.length
  const checkpointCount = Math.max(2, Math.min(cells,
    Math.round(cells * params.checkpointDensity)))
  const indices = params.evenCheckpoints
    ? evenCheckpointIndices(cells, checkpointCount, random)
    : randomCheckpointIndices(cells, checkpointCount, random)
  const pathEdges = zipEdgesOf(path)
  const candidateEdges: string[] = []
  for (const cell of template.cells) {
    for (const next of neighbors.get(cell)!) {
      if (next < cell) continue
      const key = cell < next ? cell + '-' + next : next + '-' + cell
      if (pathEdges.has(key)) continue
      candidateEdges.push(key)
    }
  }
  const wallCount = Math.min(candidateEdges.length,
    Math.round(candidateEdges.length * params.wallFraction))
  for (let index = candidateEdges.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    ;[candidateEdges[index], candidateEdges[swap]] = [candidateEdges[swap]!, candidateEdges[index]!]
  }
  const content: ZipContent = {
    width: template.width,
    height: template.height,
    cells: [...template.cells],
    shape: template.shape,
    checkpoints: indices.map(index => path[index]!),
    walls: sortedWalls(candidateEdges.slice(0, wallCount)),
  }
  if (zipPathIssue(content, path, true)) return undefined
  return { content, solution: path }
}

/**
 * Add walls on edges that only appear in an alternative solution. This keeps
 * the intended route valid while removing competing routes; it is the
 * generate-validate-refine loop for the uniqueness rule.
 */
function repairUniqueness(built: BuiltCandidate, maxRepairs: number,
  deadline?: number, proofBudget = zipDifficultyConfig.uniquenessBudget): BuiltCandidate | undefined {
  const intended = zipEdgesOf(built.solution)
  let content = built.content
  for (let repair = 0; repair <= maxRepairs; repair += 1) {
    if (deadline !== undefined && Date.now() > deadline) return undefined
    const solved = zipCountSolutions(content, 2, proofBudget, deadline)
    if (solved.solutions.length === 0) return undefined
    if (solved.solutions.length === 1 && solved.complete) return { content, solution: built.solution }
    if (solved.solutions.length < 2) return undefined
    const alternative = solved.solutions[1]!
    let wall: string | undefined
    for (let index = 0; index + 1 < alternative.length; index += 1) {
      const first = alternative[index]!
      const second = alternative[index + 1]!
      const key = first < second ? first + '-' + second : second + '-' + first
      if (!intended.has(key)) { wall = key; break }
    }
    if (!wall || content.walls.includes(wall)) return undefined
    content = { ...content, walls: sortedWalls([...content.walls, wall]) }
  }
  return undefined
}

export interface ZipPuzzle {
  content: ZipContent
  solution: number[]
  /** The effective seed; plain generation from it reproduces this board. */
  seed: string
}

/**
 * Generate one uniquely solvable board. Candidate salts are deterministic, so a
 * shared seed always reproduces the same board on every device.
 */
export function generateZipPuzzle(seed: string, version = zipGeneratorVersion,
  deadline?: number): ZipPuzzle {
  // Client generation passes a short deadline; the exact solver checks that
  // deadline internally. The full proof budget is still used because reducing
  // it rejects valid, already-approved boards instead of making them faster.
  const effectiveDeadline = deadline ?? Date.now() + 20_000
  const proofBudget = zipDifficultyConfig.uniquenessBudget
  for (let attempt = 0; attempt < 24; attempt += 1) {
    if (Date.now() > effectiveDeadline) break
    const effectiveSeed = attempt === 0 ? seed : seed + '~' + attempt
    const params = paramsForSeed(effectiveSeed, version)
    const built = buildCandidate(effectiveSeed, version, params)
    if (!built) continue
    const repaired = repairUniqueness(built, 40, effectiveDeadline, proofBudget)
    if (!repaired) continue
    return { ...repaired, seed: effectiveSeed }
  }
  throw new GameRuleError('zip_generation_failed')
}

export function generateZipContent(seed: string, version = zipGeneratorVersion,
  budgetMs = 1500): ZipContent {
  return generateZipPuzzle(seed, version, Date.now() + budgetMs).content
}

// ---------------------------------------------------------------------------
// Difficulty-targeted generation
// ---------------------------------------------------------------------------

/**
 * Bootstrap boards for a tier whose pool is still filling. Each entry was
 * produced and graded by this generator; its level was recorded when the seed
 * was curated. The unit suite verifies content and uniqueness for every entry
 * and the full grade for Easy/Medium/Hard; grading Extreme/Genius in CI would
 * add tens of seconds. They keep Quick Play available offline and on a cold
 * beta pool; the shared seed pool is still preferred whenever it has entries.
 */
export const zipCuratedSeeds: Readonly<Record<ZipTier, readonly string[]>> = {
  Easy: ['z1.tier-Beginner', 'z1.cbc31e27d496cd97f983'],
  Medium: ['z2.tier-Easy', 'z3.tall-9'],
  Hard: ['z4.tier-Medium~6', 'z5.eebb23a747b7d7e9f134~6'],
  Extreme: ['z5.long-Hard~19', 'z5.ex-b~23', 'z5.ex-c~12', 'z5.fresh-2~7'],
  Genius: ['z4.dist2-Expert-5~1', 'z5.gen-a~11', 'z5.gen-c~31', 'z5.gen-d~3'],
}

export interface ZipGenerationStats {
  attempted: number
  built: number
  unique: number
  rated: number
  targetMatches: number
  ambiguous: number
  rejectedUnverified: number
  rejectedUngraded: number
  rejectedProvisional: number
}

export function emptyZipGenerationStats(): ZipGenerationStats {
  return { attempted: 0, built: 0, unique: 0, rated: 0, targetMatches: 0, ambiguous: 0,
    rejectedUnverified: 0, rejectedUngraded: 0, rejectedProvisional: 0 }
}

export interface ZipTargetOptions {
  version?: number
  maxCandidates?: number
  config?: ZipDifficultyConfig
  stats?: ZipGenerationStats
  avoid?: ReadonlySet<string>
  /** Wall-clock stop for interactive callers; grading itself stays deterministic. */
  deadline?: number
}

export interface ZipTierPuzzle extends ZipPuzzle {
  assessment: ZipAssessment
}

/**
 * Deterministic generate-validate-measure-refine search for one requested tier.
 * Off-prior seeds are skipped before solving, the uniqueness repair runs before
 * grading, and only a complete RATED assessment whose final level matches is
 * returned. An explicit `undefined` is a generation failure.
 */
export function generateZipForTier(tier: ZipTier, seed: string,
  options: ZipTargetOptions = {}): ZipTierPuzzle | undefined {
  const level = zipTiers.indexOf(tier) + 1
  if (level < 1) return undefined
  const version = options.version ?? zipGeneratorVersion
  const config = options.config ?? zipDifficultyConfig
  const maxCandidates = options.maxCandidates ?? 12
  const stats = options.stats
  const targetScore = 20 * level - 10
  let best: ZipTierPuzzle | undefined
  let bestError = Number.POSITIVE_INFINITY
  // A tier is a reasoning target, not a grid-size promise. Medium and Hard are
  // often found on a larger board with sparse checkpoints, so search a band of
  // size classes instead of hard-wiring 6x6 to Medium.
  const classes = level === 1 ? [1] : level === 2 ? [1, 2, 3]
    : level === 3 ? [3, 4, 5] : [4, 5]
  const perClass = Math.max(1, Math.ceil(maxCandidates / classes.length))
  const candidates: string[] = []
  const seen = new Set<string>()
  for (const sizeClass of classes) {
    for (let attempt = 0; attempt < perClass; attempt += 1) {
      candidates.push('z' + sizeClass + '.' + seed + (attempt === 0 ? '' : '~' + attempt))
    }
  }
  for (let index = 0; index < candidates.length && index < maxCandidates; index += 1) {
    if (options.deadline !== undefined && Date.now() > options.deadline) break
    const candidateSeed = candidates[index]!
    if (stats) stats.attempted += 1
    const params = paramsForSeed(candidateSeed, version)
    const built = buildCandidate(candidateSeed, version, params)
    if (!built) continue
    if (stats) stats.built += 1
    const repaired = repairUniqueness(built, 40, options.deadline)
    if (!repaired) continue
    if (stats) stats.unique += 1
    const key = zipContentKey(repaired.content)
    if (seen.has(key) || options.avoid?.has(key)) continue
    seen.add(key)
    const assessment = assessZipContent(repaired.content, config)
    if (assessment.status !== 'RATED') {
      if (stats) {
        if (assessment.status === 'UNVERIFIED') stats.rejectedUnverified += 1
        else if (assessment.status === 'UNGRADED') stats.rejectedUngraded += 1
        else if (assessment.status === 'PROVISIONAL_EXPERT') stats.rejectedProvisional += 1
      }
      continue
    }
    if (stats) stats.rated += 1
    if (assessment.finalLevel !== level) continue
    if (stats) stats.targetMatches += 1
    const error = Math.abs((assessment.score ?? targetScore) - targetScore)
    if (error < bestError) {
      bestError = error
      best = { content: repaired.content, solution: repaired.solution, seed: candidateSeed,
        assessment }
    }
    if (error <= 10) break
  }
  return best
}

/** The seed-pool hook: a seed that reproduces a board of the requested tier. */
export function zipSeedForTier(tier: string, nonce: string, version = zipGeneratorVersion) {
  if (!zipTiers.includes(tier as ZipTier)) return nonce
  const hard = tier === 'Extreme' || tier === 'Genius'
  const puzzle = generateZipForTier(tier as ZipTier, nonce, {
    version,
    maxCandidates: hard ? 96 : 24,
    // The seed pool runs in its own worker thread, so this can take long
    // enough to fill the sparse top tiers without blocking HTTP requests.
    deadline: Date.now() + 15_000,
  })
  return puzzle?.seed ?? nonce
}

/** Approved curated boards, stored as content for the instant cold/offline path. */
export const zipCuratedContent: Readonly<Record<string, ZipContent>> = {"z1.tier-Beginner":{"width":6,"height":4,"cells":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23],"shape":"rectangle","checkpoints":[9,10,5,3,2,15,17,23,21,20,12,0,13],"walls":["1-2","6-7","12-13","13-19"]},"z1.cbc31e27d496cd97f983":{"width":4,"height":4,"cells":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15],"shape":"square","checkpoints":[2,3,5,0,4,12,14,9],"walls":["2-6","4-5"]},"z2.tier-Easy":{"width":5,"height":5,"cells":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24],"shape":"square","checkpoints":[8,12,18,23,19,4,3,0,6,20],"walls":["16-17","18-23"]},"z3.tall-9":{"width":4,"height":10,"cells":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39],"shape":"rectangle","checkpoints":[0,5,4,10,7,16,24,32,35,18,19,26,27],"walls":["8-12","10-11","15-19","29-33"]},"z4.tier-Medium~6":{"width":7,"height":8,"cells":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55],"shape":"rectangle","checkpoints":[12,19,33,32,31,46,55,15,23,50,37],"walls":["3-10","7-14","10-11","22-29","23-24","32-33","37-38","40-41","43-44","44-45"]},"z5.eebb23a747b7d7e9f134~6":{"width":8,"height":9,"cells":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71],"shape":"rectangle","checkpoints":[48,1,66,63,15,5,42,58],"walls":["3-11","10-18","16-24","17-25","19-20","22-23","27-28","28-36","34-42","44-52","49-50","55-63","59-67","60-68","61-62","62-70"]},"z5.long-Hard~19":{"width":8,"height":8,"cells":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63],"shape":"square","checkpoints":[27,9,25,40,50,53,13,29,5,6,23],"walls":["1-2","9-10","18-19","40-48","42-43","43-51","53-61","54-55"]},"z5.ex-b~23":{"width":8,"height":10,"cells":[1,2,3,4,5,6,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,73,74,75,76,77,78],"shape":"octagon","checkpoints":[24,17,28,19,6,23,45,32,66,73],"walls":["13-14","16-24","20-21","20-28","21-29","26-27","43-44","44-52","45-53","51-52","51-59","54-55","57-58","59-60"]},"z5.ex-c~12":{"width":8,"height":10,"cells":[1,2,3,4,5,6,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,73,74,75,76,77,78],"shape":"octagon","checkpoints":[35,34,18,1,47,65,58,20,28,44,51,52],"walls":["4-5","11-19","16-17","18-26","22-23","25-33","28-29","39-47","41-42","55-63","58-59","67-68","69-77"]},"z5.fresh-2~7":{"width":8,"height":9,"cells":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71],"shape":"rectangle","checkpoints":[29,27,19,23,8,40,57,59,35,46,63,30],"walls":["13-21","17-18","18-26","19-20","19-27","21-29","26-34","33-41","36-37","42-50","43-44","48-49","59-67","68-69"]},"z4.dist2-Expert-5~1":{"width":7,"height":7,"cells":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48],"shape":"square","checkpoints":[38,5,46,2,11,18,22,10],"walls":["1-8","7-14","26-33","31-38","32-39","37-38","37-44"]},"z5.gen-a~11":{"width":8,"height":8,"cells":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63],"shape":"square","checkpoints":[52,60,33,34,35,19,31,21,10],"walls":["8-16","19-20","22-23","24-32","28-36","33-34","35-43","37-45","40-48","42-43","47-55","50-58","52-53","52-60"]},"z5.gen-c~31":{"width":8,"height":10,"cells":[1,2,3,4,5,6,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,73,74,75,76,77,78],"shape":"octagon","checkpoints":[46,36,28,13,33,51,57,56,52],"walls":["18-19","19-27","20-21","20-28","21-22","25-26","27-35","38-46","42-50","43-44","53-54","59-67"]},"z5.gen-d~3":{"width":8,"height":10,"cells":[1,2,3,4,5,6,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,73,74,75,76,77,78],"shape":"octagon","checkpoints":[42,18,33,32,15,30,46,54,57,64,63,47],"walls":["10-18","17-18","20-21","27-35","34-42","35-36","41-42","46-54","59-67","61-69"]}}
