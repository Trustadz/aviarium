import { matchesClues, type Cell, type Puzzle } from '../puzzles.js'
import { analyzeLine, FILLED, UNKNOWN } from './line.js'
import { solvePuzzle, type PuzzleSolveMetrics, type WaveRecord } from './solve.js'
import {
  clamp, defaultDifficultyConfig, difficultyLabels, gradingAlgorithmVersion,
  type DifficultyConfig, type DifficultyLevel, type DifficultyLabel,
} from './config.js'

export type UniquenessStatus = 'unique' | 'invalid' | 'ambiguous' | 'unverified'

export interface QualityDiagnostics {
  fillDensity: number
  averageClueCountPerLine: number
  averageClueSlack: number
  averageCellsPerWave: number
  repetitiveWaveRatio: number
  advancedWaveRatio: number
}

export interface NormalizedComponents {
  techniqueComplexity: number
  dependencyDepth: number
  bottlenecks: number
  initialScarcity: number
  advancedFrequency: number
  gridSize: number
}

export interface DifficultyReport {
  status: 'rated' | 'stalled' | 'invalid' | 'solution_mismatch'
  validationStatus: UniquenessStatus
  difficultyLevel: DifficultyLevel | null
  baseDifficultyLevel: number | null
  difficultyScore: number | null
  difficultyLabel: DifficultyLabel | null
  isUnique: boolean | null
  logicallySolved: boolean
  requiresMultiLineReasoning: boolean
  width: number
  height: number
  totalCells: number
  /** Alias for totalCells, matching the research report. */
  gridArea: number
  filledCellCount: number
  initialUnknownCells: number
  maxTechniqueTier: number
  cellsSolvedByTier: number[]
  wavesSolvedByTier: number[]
  productiveWaves: number
  horizontalFirstSweeps: number | null
  verticalFirstSweeps: number | null
  initialForcedCells: number
  initialSolvability: number
  initialProductiveLines: number
  initiallyFullyDeterminedLines: number
  bottleneckWaves: number
  bottleneckRatio: number
  advancedCells: number
  advancedWaves: number
  contradictionDeductions: number
  totalProductiveLineOperations: number
  normalized: NormalizedComponents
  qualityDiagnostics: QualityDiagnostics
  warnings: string[]
  gradingAlgorithmVersion: number
  trace?: WaveRecord[]
}

export function checkPuzzleShape(puzzle: Puzzle): string | undefined {
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  if (!width || !height) return 'empty_grid'
  if (width * height > 900) return 'grid_too_large'
  const lines: { clues: readonly number[]; length: number }[] = [
    ...puzzle.rows.map(clues => ({ clues, length: width })),
    ...puzzle.columns.map(clues => ({ clues, length: height })),
  ]
  for (const line of lines) {
    if (!line.clues.length) return 'missing_clue'
    if (line.clues.length === 1 && line.clues[0] === 0) continue
    if (!line.clues.every(run => Number.isInteger(run) && run > 0)) return 'invalid_clue'
    if (line.clues.length > Math.ceil(line.length / 2)) return 'too_many_clues'
    const required = line.clues.reduce((sum, run) => sum + run, line.clues.length - 1)
    if (required > line.length) return 'clues_do_not_fit'
  }
  return undefined
}

/**
 * Exact uniqueness check. Single-line propagation is sound, so a solved board
 * proves uniqueness; otherwise the search branches on one cell at a time and
 * stops after a second solution. A deterministic node budget distinguishes
 * "could not finish" from "unique".
 */
export function verifyUniqueness(puzzle: Puzzle, budget = 200_000): { status: UniquenessStatus; solution?: Cell[] } {
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  const lines = [
    ...puzzle.rows.map((clues, row) => ({ clues, indexes: Array.from({ length: width }, (_, column) => row * width + column) })),
    ...puzzle.columns.map((clues, column) => ({ clues, indexes: Array.from({ length: height }, (_, row) => row * width + column) })),
  ]
  let remaining = budget
  let solutions = 0
  let firstSolution: Cell[] | undefined
  let exhausted = false

  function propagate(board: Cell[]) {
    while (true) {
      let changed = false
      const snapshot = board.slice()
      for (const line of lines) {
        const analysis = analyzeLine(line.clues, line.indexes.map(index => snapshot[index]!))
        if (!analysis.valid) return 'invalid' as const
        line.indexes.forEach((index, offset) => {
          if (board[index] !== UNKNOWN) return
          if (analysis.forcedFilled[offset]) { board[index] = FILLED; changed = true }
          else if (analysis.forcedEmpty[offset]) { board[index] = 2; changed = true }
        })
      }
      if (!changed) return 'stuck' as const
      if (board.every(cell => cell !== UNKNOWN)) return 'solved' as const
    }
  }

  function search(board: Cell[]): void {
    if (exhausted || solutions >= 2) return
    if (remaining-- <= 0) { exhausted = true; return }
    const state = propagate(board)
    if (state === 'invalid') return
    if (state === 'solved') {
      if (!matchesClues(puzzle, board)) return
      solutions++
      if (!firstSolution) firstSolution = board.slice()
      return
    }
    const cell = board.findIndex(value => value === UNKNOWN)
    if (cell < 0) return
    for (const value of [1, 2] as const) {
      const next = board.slice()
      next[cell] = value
      search(next)
      if (exhausted || solutions >= 2) return
    }
  }

  search(Array<Cell>(width * height).fill(UNKNOWN))
  if (exhausted) return { status: 'unverified' }
  if (!solutions) return { status: 'invalid' }
  if (solutions > 1) return { status: 'ambiguous' }
  return { status: 'unique', solution: firstSolution }
}

export interface GradeOptions {
  config?: DifficultyConfig
  intendedSolution?: readonly Cell[]
  collectTrace?: boolean
  uniquenessBudget?: number
  /** Skip the diagnostic sweep solver when only the rating is needed. */
  computeSweeps?: boolean
}

export function gradePuzzle(puzzle: Puzzle, options: GradeOptions = {}): DifficultyReport {
  const config = options.config ?? defaultDifficultyConfig
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  const totalCells = width * height
  const problem = checkPuzzleShape(puzzle)
  const emptyMetrics = (): PuzzleSolveMetrics => solvePuzzle(puzzle, { config, computeSweeps: options.computeSweeps })
  const base = {
    width, height, totalCells, gridArea: totalCells, filledCellCount: 0, gradingAlgorithmVersion,
    initialUnknownCells: totalCells, maxTechniqueTier: 0,
    cellsSolvedByTier: [0, 0, 0, 0, 0, 0], wavesSolvedByTier: [0, 0, 0, 0, 0, 0],
    productiveWaves: 0, horizontalFirstSweeps: null, verticalFirstSweeps: null,
    initialForcedCells: 0, initialSolvability: 0, initialProductiveLines: 0,
    initiallyFullyDeterminedLines: 0, bottleneckWaves: 0, bottleneckRatio: 0,
    advancedCells: 0, advancedWaves: 0, contradictionDeductions: 0,
    totalProductiveLineOperations: 0,
    normalized: {
      techniqueComplexity: 0, dependencyDepth: 0, bottlenecks: 0,
      initialScarcity: 0, advancedFrequency: 0, gridSize: 0,
    },
    qualityDiagnostics: {
      fillDensity: 0, averageClueCountPerLine: 0, averageClueSlack: 0,
      averageCellsPerWave: 0, repetitiveWaveRatio: 0, advancedWaveRatio: 0,
    },
    warnings: [] as string[],
  }
  const rejected = (status: DifficultyReport['status'], validationStatus: UniquenessStatus,
    warnings: string[], isUnique: boolean | null, logicallySolved: boolean, report?: PuzzleSolveMetrics): DifficultyReport => ({
    ...base,
    ...(report ? {
      initialUnknownCells: report.initialUnknownCells,
      maxTechniqueTier: report.maxTechniqueTier,
      cellsSolvedByTier: report.cellsSolvedByTier,
      wavesSolvedByTier: report.wavesSolvedByTier,
      productiveWaves: report.productiveWaves,
      horizontalFirstSweeps: report.horizontalFirstSweeps,
      verticalFirstSweeps: report.verticalFirstSweeps,
      initialForcedCells: report.initialForcedCells,
      initialSolvability: report.initialSolvability,
      initialProductiveLines: report.initialProductiveLines,
      initiallyFullyDeterminedLines: report.initiallyFullyDeterminedLines,
      bottleneckWaves: report.bottleneckWaves,
      bottleneckRatio: report.eligibleProductiveWaves
        ? report.bottleneckWaves / report.eligibleProductiveWaves : 0,
      advancedCells: report.advancedCells,
      advancedWaves: report.advancedWaves,
      contradictionDeductions: report.contradictionDeductions,
      totalProductiveLineOperations: report.totalProductiveLineOperations,
      qualityDiagnostics: qualityDiagnostics(puzzle, report, width, height),
    } : {}),
    status, validationStatus,
    difficultyLevel: null, baseDifficultyLevel: null, difficultyScore: null, difficultyLabel: null,
    isUnique, logicallySolved, requiresMultiLineReasoning: false,
    warnings: [...base.warnings, ...warnings],
  })

  if (problem) return rejected('invalid', 'invalid', [problem], null, false)
  const metrics = emptyMetrics()
  if (metrics.status === 'contradicted') return rejected('invalid', 'invalid', metrics.warnings, false, false, metrics)
  if (metrics.status === 'stalled') {
    const uniqueness = verifyUniqueness(puzzle, options.uniquenessBudget)
    return rejected('stalled', uniqueness.status,
      [...metrics.warnings, 'unsupported_by_permitted_techniques'], uniqueness.status === 'unique', false, metrics)
  }

  // A solved board is a proof of uniqueness because every deduction is sound.
  let validationStatus: UniquenessStatus = 'unique'
  let isUnique = true
  if (options.intendedSolution) {
    const intended = options.intendedSolution
    const matches = intended.length === metrics.solution.length &&
      intended.every((cell, index) => (cell === 1 ? 1 : 0) === (metrics.solution[index] === 1 ? 1 : 0))
    if (!matches) return rejected('solution_mismatch', 'unique', ['intended_solution_differs'], true, true, metrics)
  }

  const initialUnknown = metrics.initialUnknownCells
  const initialSolvability = initialUnknown ? metrics.initialForcedCells / initialUnknown : 1
  const normalized = normalizeComponents(metrics, width * height, initialSolvability, config)
  const score = difficultyScore(normalized, config)
  const baseDifficulty = baseDifficultyForScore(score, config.difficultyThresholds)
  const finalDifficulty = config.enforceTechniqueFloor
    ? clamp(Math.max(baseDifficulty, metrics.maxTechniqueTier), 1, 5) as DifficultyLevel
    : clamp(baseDifficulty, 1, 5) as DifficultyLevel
  const warnings = [...metrics.warnings]
  if (initialUnknown === 0) warnings.push('pre_solved_grid')
  if (metrics.maxTechniqueTier === 4 && metrics.advancedCells === 0) warnings.push('tier4_without_advanced_cells')
  if (metrics.repetitiveWaveRatio >= 0.9 && metrics.productiveWaves > 3) warnings.push('repetitive_waves')
  if (totalCells > config.maximumReferenceGridArea) warnings.push('grid_larger_than_reference')

  const report: DifficultyReport = {
    ...base,
    status: 'rated', validationStatus, isUnique, logicallySolved: true,
    initialUnknownCells: metrics.initialUnknownCells,
    maxTechniqueTier: metrics.maxTechniqueTier,
    cellsSolvedByTier: metrics.cellsSolvedByTier,
    wavesSolvedByTier: metrics.wavesSolvedByTier,
    productiveWaves: metrics.productiveWaves,
    horizontalFirstSweeps: metrics.horizontalFirstSweeps,
    verticalFirstSweeps: metrics.verticalFirstSweeps,
    initialForcedCells: metrics.initialForcedCells,
    initialSolvability,
    initialProductiveLines: metrics.initialProductiveLines,
    initiallyFullyDeterminedLines: metrics.initiallyFullyDeterminedLines,
    bottleneckWaves: metrics.bottleneckWaves,
    bottleneckRatio: metrics.eligibleProductiveWaves
      ? metrics.bottleneckWaves / metrics.eligibleProductiveWaves : 0,
    advancedCells: metrics.advancedCells,
    advancedWaves: metrics.advancedWaves,
    contradictionDeductions: metrics.contradictionDeductions,
    totalProductiveLineOperations: metrics.totalProductiveLineOperations,
    normalized,
    qualityDiagnostics: qualityDiagnostics(puzzle, metrics, width, height),
    difficultyLevel: finalDifficulty,
    baseDifficultyLevel: baseDifficulty,
    difficultyScore: score,
    difficultyLabel: difficultyLabels[finalDifficulty - 1]!,
    filledCellCount: metrics.solution.filter(cell => cell === FILLED).length,
    requiresMultiLineReasoning: metrics.maxTechniqueTier >= 5,
    warnings,
    ...(options.collectTrace ? { trace: metrics.waves } : {}),
  }
  return report
}

/**
 * Default thresholds are [20, 40, 60, 80], so this is equivalent to the
 * specification's `min(5, floor(score / 20) + 1)` until the balancing values
 * change. Lower bounds are inclusive.
 */
export function baseDifficultyForScore(score: number, thresholds: readonly number[] = [20, 40, 60, 80]) {
  let level = 1
  for (const threshold of thresholds) if (score >= threshold) level++
  return Math.min(5, level)
}

export function normalizeComponents(
  metrics: Pick<PuzzleSolveMetrics,
    'maxTechniqueTier' | 'productiveWaves' | 'bottleneckWaves' | 'eligibleProductiveWaves' |
    'advancedCells' | 'initialUnknownCells'>,
  gridArea: number,
  initialSolvability: number,
  config: DifficultyConfig,
): NormalizedComponents {
  const tiers = Math.max(1, config.maximumAllowedTechniqueTier - 1)
  const techniqueComplexity = clamp((metrics.maxTechniqueTier - 1) / tiers, 0, 1)
  const dependencyDepth = clamp((metrics.productiveWaves - 1) / config.dependencyNormalizationMaximum, 0, 1)
  const bottlenecks = metrics.eligibleProductiveWaves
    ? metrics.bottleneckWaves / metrics.eligibleProductiveWaves : 0
  const initialScarcity = 1 - initialSolvability
  const advancedFrequency = metrics.initialUnknownCells
    ? Math.sqrt(metrics.advancedCells / metrics.initialUnknownCells) : 0
  const gridSize = clamp((gridArea - config.gridSizeNormalizationMinimum) /
    (config.gridSizeNormalizationMaximum - config.gridSizeNormalizationMinimum), 0, 1)
  return { techniqueComplexity, dependencyDepth, bottlenecks, initialScarcity, advancedFrequency, gridSize }
}

export function difficultyScore(normalized: NormalizedComponents, config: DifficultyConfig) {
  return clamp(
    config.techniqueWeight * normalized.techniqueComplexity +
    config.dependencyWeight * normalized.dependencyDepth +
    config.bottleneckWeight * normalized.bottlenecks +
    config.initialScarcityWeight * normalized.initialScarcity +
    config.advancedWeight * normalized.advancedFrequency +
    config.gridSizeWeight * normalized.gridSize,
    0, 100)
}

function qualityDiagnostics(puzzle: Puzzle, metrics: PuzzleSolveMetrics, width: number, height: number): QualityDiagnostics {
  const solution = metrics.solution
  const filled = solution.filter(cell => cell === FILLED).length
  const lines = [...puzzle.rows, ...puzzle.columns]
  const lengths = [...puzzle.rows.map(() => width), ...puzzle.columns.map(() => height)]
  const clueCounts: number[] = []
  const slacks: number[] = []
  lines.forEach((clues, index) => {
    const count = clues.length === 1 && clues[0] === 0 ? 0 : clues.length
    clueCounts.push(count)
    const required = clues.reduce((sum, run) => sum + run, 0) + Math.max(0, count - 1)
    slacks.push(lengths[index]! - required)
  })
  return {
    fillDensity: solution.length ? filled / solution.length : 0,
    averageClueCountPerLine: clueCounts.reduce((sum, value) => sum + value, 0) / Math.max(1, clueCounts.length),
    averageClueSlack: slacks.reduce((sum, value) => sum + value, 0) / Math.max(1, slacks.length),
    averageCellsPerWave: metrics.averageCellsPerWave,
    repetitiveWaveRatio: metrics.repetitiveWaveRatio,
    advancedWaveRatio: metrics.advancedWaveRatio,
  }
}
