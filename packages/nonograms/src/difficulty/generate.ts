import { fromPicture, type Cell, type Puzzle } from '../puzzles.js'
import { gradePuzzle, type DifficultyReport } from './grade.js'
import {
  defaultDifficultyConfig, type DifficultyConfig, type DifficultyLevel,
} from './config.js'

/** Supported sizes for each user-facing difficulty (size A profile). */
export const tierSizes: Readonly<Record<DifficultyLevel, readonly number[]>> = {
  1: [5],
  2: [10],
  3: [10, 15],
  4: [15],
  5: [15],
}

/** Generation budgets are operation counts, never wall-clock time. */
export const defaultGenerationBudget: Readonly<Record<DifficultyLevel, number>> = {
  1: 80,
  2: 160,
  3: 200,
  4: 160,
  5: 200,
}

export interface GenerationConstraints {
  maxEvaluations?: number
  maxMutations?: number
  /** Optional explicit density range; otherwise the tier profile decides. */
  density?: readonly [number, number]
  quality?: Partial<QualityRequirements>
}

export interface QualityRequirements {
  minFillDensity: number
  maxFillDensity: number
  minProductiveWaves: number
  maxRepetitiveWaveRatio: number
}

export const defaultQuality: QualityRequirements = {
  minFillDensity: 0.15,
  maxFillDensity: 0.85,
  minProductiveWaves: 1,
  maxRepetitiveWaveRatio: 0.98,
}

export interface PuzzleGenerationRequest {
  width: number
  height: number
  target: DifficultyLevel
  random: () => number
  config?: DifficultyConfig
  constraints?: GenerationConstraints
}

export interface PuzzleGenerationSuccess {
  status: 'generated'
  picture: string[]
  content: Puzzle
  report: DifficultyReport
  evaluations: number
}

export interface PuzzleGenerationFailure {
  status: 'failed'
  reason: 'budget' | 'unsupported_size' | 'unsupported_target'
  evaluations: number
  best?: { picture: string[]; report: DifficultyReport }
}

/**
 * Deterministic seeded RNG. Integer-only so every browser and the server
 * produce the same stream for a seed.
 */
export function createRandom(seed: string) {
  let state = 2166136261 >>> 0
  for (let index = 0; index < seed.length; index++)
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619) >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function densityFor(target: DifficultyLevel, width: number, height: number): [number, number] {
  const small = width * height <= 100
  switch (target) {
    case 1: return [0.68, 0.80]
    case 2: return [0.66, 0.74]
    case 3: return small ? [0.55, 0.63] : [0.60, 0.68]
    case 4: return [0.55, 0.64]
    case 5: return [0.46, 0.54]
  }
}

function randomPicture(width: number, height: number, density: number, random: () => number) {
  return Array.from({ length: height }, () =>
    Array.from({ length: width }, () => random() < density ? '#' : '.').join(''))
}

function mutatePicture(picture: readonly string[], flips: number, random: () => number) {
  const cells = picture.map(row => row.split(''))
  const height = cells.length
  const width = cells[0]!.length
  for (let flip = 0; flip < flips; flip++) {
    const row = Math.min(height - 1, Math.floor(random() * height))
    const column = Math.min(width - 1, Math.floor(random() * width))
    cells[row]![column] = cells[row]![column] === '#' ? '.' : '#'
  }
  return cells.map(row => row.join(''))
}

function pictureCells(picture: readonly string[]) {
  return picture.map(row => Array.from(row, cell => (cell === '#' ? 1 : 0) as Cell))
}

function scoreCenter(target: DifficultyLevel) {
  return target === 1 ? 10 : target === 2 ? 30 : target === 3 ? 50 : target === 4 ? 70 : 90
}

function distance(report: DifficultyReport, target: DifficultyLevel) {
  if (report.status !== 'rated' || report.difficultyLevel === null || report.difficultyScore === null)
    return Number.POSITIVE_INFINITY
  return Math.abs(report.difficultyLevel - target) * 10_000 +
    Math.abs(report.difficultyScore - scoreCenter(target))
}

function qualityProblem(report: DifficultyReport, target: DifficultyLevel, quality: QualityRequirements) {
  if (report.status !== 'rated' || !report.logicallySolved || !report.isUnique) return 'not_rated'
  const minimumWaves = target >= 3 ? Math.max(2, quality.minProductiveWaves) : quality.minProductiveWaves
  if (report.productiveWaves < minimumWaves) return 'too_few_waves'
  const density = report.qualityDiagnostics.fillDensity
  if (density < quality.minFillDensity || density > quality.maxFillDensity) return 'density'
  // repetitiveWaveRatio is a diagnostic, not a veto: easy and hard puzzles can
  // legitimately spend every wave on the same technique.
  if (report.difficultyScore === null || report.difficultyScore < 0 || report.difficultyScore > 100) return 'score'
  return undefined
}

/**
 * Difficulty-directed generator. It samples monochrome pictures at a density
 * range appropriate to the target, grades every candidate through the same
 * human-style solver used for players, and only accepts a unique puzzle whose
 * measured difficulty equals the request. Mutations of the closest candidate
 * are used after sampling, so harder targets do not rely on luck alone.
 *
 * The requested difficulty is never applied as a label: it is a target that
 * the candidate must earn.
 */
export function generatePuzzle(request: PuzzleGenerationRequest): PuzzleGenerationSuccess | PuzzleGenerationFailure {
  const { width, height, target, random } = request
  if (target < 1 || target > 5) return { status: 'failed', reason: 'unsupported_target', evaluations: 0 }
  if (width < 3 || height < 3 || width * height > 900)
    return { status: 'failed', reason: 'unsupported_size', evaluations: 0 }
  const config = request.config ?? defaultDifficultyConfig
  const constraints = request.constraints ?? {}
  const quality = { ...defaultQuality, ...constraints.quality }
  const range = constraints.density ?? densityFor(target, width, height)
  const budget = constraints.maxEvaluations ?? defaultGenerationBudget[target]
  const mutations = constraints.maxMutations ?? Math.floor(budget / 2)
  let evaluations = 0
  let best: { picture: string[]; report: DifficultyReport } | undefined
  let bestDistance = Number.POSITIVE_INFINITY

  const evaluate = (picture: string[]) => {
    evaluations++
    const solution = pictureCells(picture)
    const content = fromPicture(picture)
    const report = gradePuzzle(content, {
      config, intendedSolution: solution.flat(), computeSweeps: false, uniquenessBudget: 0,
    })
    if (report.status !== 'rated') return undefined
    return { picture, content, report }
  }

  const accept = (candidate: { picture: string[]; content: Puzzle; report: DifficultyReport }) => {
    // Re-grade the accepted puzzle with the diagnostic sweep solver so callers
    // receive a complete report. If the full report disagrees with the fast
    // candidate check, refuse to return a mislabelled puzzle.
    const report = gradePuzzle(candidate.content, {
      config, intendedSolution: pictureCells(candidate.picture).flat(),
    })
    if (report.status !== 'rated' || report.difficultyLevel !== target) return undefined
    return { status: 'generated' as const, picture: candidate.picture, content: candidate.content, report, evaluations }
  }

  for (let evaluation = 0; evaluation < budget; evaluation++) {
    let picture: string[]
    const useMutation = best && evaluation >= Math.ceil(budget / 3) && evaluation % 4 !== 0
    if (useMutation) {
      const flips = 1 + Math.floor(random() * Math.min(3, width * height - 1))
      picture = mutatePicture(best!.picture, flips, random)
    } else {
      const density = range[0] + random() * (range[1] - range[0])
      picture = randomPicture(width, height, density, random)
    }
    const candidate = evaluate(picture)
    if (!candidate) continue
    const candidateDistance = distance(candidate.report, target)
    if (candidateDistance < bestDistance) {
      bestDistance = candidateDistance
      best = { picture: candidate.picture, report: candidate.report }
    }
    if (candidate.report.difficultyLevel !== target) continue
    if (qualityProblem(candidate.report, target, quality)) continue
    const accepted = accept(candidate)
    if (accepted) return accepted
  }

  // A final mutation pass gives hard targets a chance to cross a threshold even
  // when the sampled basin only produced near misses.
  if (best) {
    for (let mutation = 0; mutation < mutations; mutation++) {
      const flips = 1 + Math.floor(random() * Math.min(3, width * height - 1))
      const picture = mutatePicture(best.picture, flips, random)
      const candidate = evaluate(picture)
      if (!candidate) continue
      if (distance(candidate.report, target) < bestDistance) {
        bestDistance = distance(candidate.report, target)
        best = { picture: candidate.picture, report: candidate.report }
      }
      if (candidate.report.difficultyLevel !== target) continue
      if (qualityProblem(candidate.report, target, quality)) continue
      const accepted = accept(candidate)
      if (accepted) return accepted
    }
  }
  return {
    status: 'failed', reason: 'budget', evaluations,
    ...(best ? { best: { picture: best.picture, report: best.report } } : {}),
  }
}
