import { matchesClues, type Cell, type Puzzle } from '../puzzles.js'
import { analyzeLine, EMPTY, FILLED, UNKNOWN, type LineAnalysis } from './line.js'
import { deduceLine } from './techniques.js'
import {
  defaultDifficultyConfig, type DifficultyConfig, type TechniqueTier,
} from './config.js'

export interface WaveRecord {
  wave: number
  tier: TechniqueTier
  techniqueName: string
  activeLines: number
  productiveLines: number
  cellsDetermined: number
  remainingUnknownBefore: number
  affectedLines: number[]
  affectedCells: number[]
  deductionExplanation: string
}

export interface PuzzleSolveMetrics {
  status: 'solved' | 'stalled' | 'contradicted'
  solution: Cell[]
  maxTechniqueTier: number
  cellsSolvedByTier: number[]
  wavesSolvedByTier: number[]
  productiveWaves: number
  horizontalFirstSweeps: number | null
  verticalFirstSweeps: number | null
  initialForcedCells: number
  initialProductiveLines: number
  initiallyFullyDeterminedLines: number
  initialUnknownCells: number
  initialSolvability: number
  bottleneckWaves: number
  eligibleProductiveWaves: number
  advancedCells: number
  advancedWaves: number
  contradictionDeductions: number
  totalProductiveLineOperations: number
  averageCellsPerWave: number
  repetitiveWaveRatio: number
  advancedWaveRatio: number
  warnings: string[]
  waves: WaveRecord[]
}

interface LineSpec {
  clues: readonly number[]
  indexes: number[]
  orientation: 'row' | 'column'
  line: number
}

const tierNames = ['', 'immediate', 'overlap', 'block', 'consensus', 'contradiction'] as const

/**
 * Solve a puzzle the way a careful player would: try the easiest technique
 * everywhere first, apply every deduction a tier finds in one productive wave,
 * then start again from tier 1. The solver never reads a stored solution.
 */
export function solvePuzzle(puzzle: Puzzle, options: {
  config?: DifficultyConfig
  startCells?: readonly Cell[]
  collectTrace?: boolean
  computeSweeps?: boolean
} = {}): PuzzleSolveMetrics {
  const config = options.config ?? defaultDifficultyConfig
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  const cells = width * height
  const rows: LineSpec[] = puzzle.rows.map((clues, row) => ({
    clues, orientation: 'row', line: row,
    indexes: Array.from({ length: width }, (_, column) => row * width + column),
  }))
  const columns: LineSpec[] = puzzle.columns.map((clues, column) => ({
    clues, orientation: 'column', line: column,
    indexes: Array.from({ length: height }, (_, row) => row * width + column),
  }))
  const lines = [...rows, ...columns]
  const start = options.startCells ? [...options.startCells] : Array<Cell>(cells).fill(UNKNOWN)
  if (start.length !== cells) throw new Error('Start cells do not cover the puzzle.')
  const initialUnknownCells = start.filter(cell => cell === UNKNOWN).length
  const emptyMetrics = (): PuzzleSolveMetrics => ({
    status: 'contradicted', solution: start, maxTechniqueTier: 0,
    cellsSolvedByTier: [0, 0, 0, 0, 0, 0], wavesSolvedByTier: [0, 0, 0, 0, 0, 0],
    productiveWaves: 0, horizontalFirstSweeps: null, verticalFirstSweeps: null,
    initialForcedCells: 0, initialProductiveLines: 0, initiallyFullyDeterminedLines: 0,
    initialUnknownCells, initialSolvability: initialUnknownCells ? 0 : 1,
    bottleneckWaves: 0, eligibleProductiveWaves: 0, advancedCells: 0, advancedWaves: 0,
    contradictionDeductions: 0, totalProductiveLineOperations: 0,
    averageCellsPerWave: 0, repetitiveWaveRatio: 0, advancedWaveRatio: 0,
    warnings: [], waves: [],
  })

  const cache = new Map<string, LineAnalysis>()
  function analysisFor(line: LineSpec, board: readonly Cell[]) {
    const key = line.clues.join(',') + '|' + line.indexes.map(index => board[index]).join('')
    let analysis = cache.get(key)
    if (!analysis) {
      analysis = analyzeLine(line.clues, line.indexes.map(index => board[index]!))
      cache.set(key, analysis)
    }
    return analysis
  }

  // Starting information, evaluated independently at tiers 1 and 2 without
  // propagating their results.
  const initialForced = new Set<number>()
  let initialProductiveLines = 0
  let initiallyFullyDeterminedLines = 0
  for (const line of lines) {
    const analysis = analysisFor(line, start)
    if (!analysis.valid) return emptyMetrics()
    const lineCells = line.indexes.map(index => start[index]!)
    const first = deduceLine(1, line.clues, lineCells, analysis)
    const second = deduceLine(2, line.clues, lineCells, analysis)
    const deduced = new Map<number, 1 | 2>()
    for (const deduction of [...first, ...second]) {
      const index = line.indexes[deduction.index]!
      if (start[index] !== UNKNOWN) continue
      const existing = deduced.get(index)
      if (existing !== undefined && existing !== deduction.value) return emptyMetrics()
      deduced.set(index, deduction.value)
    }
    if (deduced.size) initialProductiveLines++
    for (const index of deduced.keys()) initialForced.add(index)
    if (line.indexes.every(index => start[index] !== UNKNOWN || deduced.has(index)))
      initiallyFullyDeterminedLines++
  }

  const board = start.slice()
  const cellsSolvedByTier = [0, 0, 0, 0, 0, 0]
  const wavesSolvedByTier = [0, 0, 0, 0, 0, 0]
  const waves: WaveRecord[] = []
  let productiveWaves = 0
  let maxTechniqueTier = 0
  let bottleneckWaves = 0
  let eligibleProductiveWaves = 0
  let totalProductiveLineOperations = 0
  let sameTierTransitions = 0
  let previousTier: TechniqueTier | undefined
  let status: PuzzleSolveMetrics['status'] = 'stalled'
  const waveLimit = Math.min(config.maximumWaves, 4 * cells + 100)
  const tiers: TechniqueTier[] = config.allowMultiLineReasoning ? [1, 2, 3, 4, 5] : [1, 2, 3, 4]

  for (let wave = 1; wave <= waveLimit; wave++) {
    if (board.every(cell => cell !== UNKNOWN)) { status = 'solved'; break }
    const remainingUnknownBefore = board.filter(cell => cell === UNKNOWN).length
    let progressed = false
    for (const tier of tiers) {
      if (tier > config.maximumAllowedTechniqueTier) continue
      if (tier === 5) {
        // Bounded contradiction reasoning is disabled by default; when enabled
        // it is handled below as one proven cell per productive wave.
        const forced = contradictionDeduction(puzzle, board, config)
        if (forced) {
          board[forced.index] = forced.value
          maxTechniqueTier = Math.max(maxTechniqueTier, 5)
          cellsSolvedByTier[5]!++
          wavesSolvedByTier[5]!++
          productiveWaves++
          if (previousTier === 5) sameTierTransitions++
          previousTier = 5
          if (options.collectTrace) waves.push({
            wave, tier: 5, techniqueName: tierNames[5], activeLines: 0, productiveLines: 0,
            cellsDetermined: 1, remainingUnknownBefore, affectedLines: [], affectedCells: [forced.index],
            deductionExplanation: 'Bounded contradiction proved one cell',
          })
          progressed = true
        }
        break
      }
      const snapshot = board.slice()
      const changes = new Map<number, 1 | 2>()
      const affectedLines = new Set<number>()
      let activeLines = 0
      let productiveLines = 0
      let conflict = false
      for (const [lineIndex, line] of lines.entries()) {
        if (!line.indexes.some(index => snapshot[index] === UNKNOWN)) continue
        activeLines++
        const analysis = analysisFor(line, snapshot)
        if (!analysis.valid) { conflict = true; break }
        const lineCells = line.indexes.map(index => snapshot[index]!)
        let lineProductive = false
        for (const { index: offset, value } of deduceLine(tier, line.clues, lineCells, analysis)) {
          const index = line.indexes[offset]!
          if (snapshot[index] !== UNKNOWN) continue
          const existing = changes.get(index)
          if (existing !== undefined && existing !== value) { conflict = true; break }
          changes.set(index, value)
          lineProductive = true
        }
        if (conflict) break
        if (lineProductive) { productiveLines++; affectedLines.add(lineIndex) }
      }
      if (conflict) { status = 'contradicted'; break }
      if (!changes.size) continue
      for (const [index, value] of changes) board[index] = value
      maxTechniqueTier = Math.max(maxTechniqueTier, tier)
      cellsSolvedByTier[tier]! += changes.size
      wavesSolvedByTier[tier]!++
      productiveWaves++
      totalProductiveLineOperations += productiveLines
      if (previousTier === tier) sameTierTransitions++
      previousTier = tier
      if (tier <= 4 && remainingUnknownBefore >= config.bottleneckMinimumRemainingRatio * initialUnknownCells) {
        eligibleProductiveWaves++
        if (productiveLines / Math.max(1, activeLines) <= config.bottleneckProductiveLineThreshold)
          bottleneckWaves++
      }
      if (options.collectTrace) waves.push({
        wave, tier, techniqueName: tierNames[tier], activeLines, productiveLines,
        cellsDetermined: changes.size, remainingUnknownBefore,
        affectedLines: [...affectedLines], affectedCells: [...changes.keys()],
        deductionExplanation: tierNames[tier] + ' wave: ' + changes.size + ' cells from ' + productiveLines + ' lines',
      })
      progressed = true
      break
    }
    if (status === 'contradicted') break
    if (!progressed) { status = 'stalled'; break }
  }

  if (board.every(cell => cell !== UNKNOWN)) status = 'solved'
  if (status === 'solved' && !matchesClues(puzzle, board)) status = 'contradicted'

  const initialSolvability = initialUnknownCells ? initialForced.size / initialUnknownCells : 1
  const advancedCells = cellsSolvedByTier[4]! + cellsSolvedByTier[5]!
  const advancedWaves = wavesSolvedByTier[4]! + wavesSolvedByTier[5]!
  const warnings: string[] = []
  if (initialForced.size === 0 && initialUnknownCells > 0) warnings.push('no_initial_deductions')
  if (status === 'stalled') warnings.push('logical_solver_stalled')
  if (status === 'contradicted') warnings.push('contradictory_clues')
  if (productiveWaves && initialUnknownCells / productiveWaves < 1.5) warnings.push('slow_progress')
  if (config.allowMultiLineReasoning) warnings.push('multi_line_reasoning_enabled')

  const computeSweeps = options.computeSweeps !== false
  const horizontalFirstSweeps = computeSweeps ? singleLineSweeps(rows, columns, start, 'rows') : null
  const verticalFirstSweeps = computeSweeps ? singleLineSweeps(rows, columns, start, 'columns') : null

  return {
    status, solution: board, maxTechniqueTier, cellsSolvedByTier, wavesSolvedByTier,
    productiveWaves, horizontalFirstSweeps, verticalFirstSweeps,
    initialForcedCells: initialForced.size, initialProductiveLines, initiallyFullyDeterminedLines,
    initialUnknownCells, initialSolvability, bottleneckWaves, eligibleProductiveWaves,
    advancedCells, advancedWaves, contradictionDeductions: cellsSolvedByTier[5]!,
    totalProductiveLineOperations,
    averageCellsPerWave: productiveWaves ? initialUnknownCells / productiveWaves : 0,
    repetitiveWaveRatio: productiveWaves > 1 ? sameTierTransitions / (productiveWaves - 1) : 0,
    advancedWaveRatio: productiveWaves ? advancedWaves / productiveWaves : 0,
    warnings, waves,
  }
}

/**
 * One proven tier-5 step: assume each value of a deterministic cell and
 * propagate single-line deductions for a bounded number of waves. A disproven
 * assumption commits the opposite value. No guess is ever committed.
 */
function contradictionDeduction(puzzle: Puzzle, board: readonly Cell[], config: DifficultyConfig): Deduction | undefined {
  const unknown = board.findIndex(cell => cell === UNKNOWN)
  if (unknown < 0) return undefined
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  const lines: LineSpec[] = [
    ...puzzle.rows.map((clues, row) => ({ clues, orientation: 'row' as const, line: row,
      indexes: Array.from({ length: width }, (_, column) => row * width + column) })),
    ...puzzle.columns.map((clues, column) => ({ clues, orientation: 'column' as const, line: column,
      indexes: Array.from({ length: height }, (_, row) => row * width + column) })),
  ]
  function contradictions(cells: Cell[]) {
    for (let pass = 0; pass < config.maximumContradictionPropagationWaves; pass++) {
      const snapshot = cells.slice()
      let changed = false
      for (const line of lines) {
        const analysis = analyzeLine(line.clues, line.indexes.map(index => snapshot[index]!))
        if (!analysis.valid) return true
        line.indexes.forEach((index, offset) => {
          if (snapshot[index] !== UNKNOWN) return
          const value = analysis.forcedFilled[offset] ? 1 : analysis.forcedEmpty[offset] ? 2 : undefined
          if (value !== undefined && cells[index] === UNKNOWN) { cells[index] = value; changed = true }
        })
      }
      if (!changed) return false
    }
    return false
  }
  const filled = board.slice()
  filled[unknown] = FILLED
  const filledBad = contradictions(filled)
  const empty = board.slice()
  empty[unknown] = EMPTY
  const emptyBad = contradictions(empty)
  if (filledBad && !emptyBad) return { index: unknown, value: 2 }
  if (emptyBad && !filledBad) return { index: unknown, value: 1 }
  return undefined
}

interface Deduction { index: number; value: 1 | 2 }

/** The Batenburg-Kosters alternating-sweep diagnostic. */
function singleLineSweeps(rows: LineSpec[], columns: LineSpec[], start: readonly Cell[], first: 'rows' | 'columns') {
  const cells = start.length
  const board = [...start]
  if (board.every(cell => cell !== UNKNOWN)) return 0
  const limit = 4 * cells + 100
  let quietPasses = 0
  for (let pass = 1; pass <= limit; pass++) {
    const useRows = first === 'rows' ? pass % 2 === 1 : pass % 2 === 0
    const snapshot = board.slice()
    const changes = new Map<number, 1 | 2>()
    for (const line of useRows ? rows : columns) {
      const analysis = analyzeLine(line.clues, line.indexes.map(index => snapshot[index]!))
      if (!analysis.valid) return null
      line.indexes.forEach((index, offset) => {
        if (snapshot[index] !== UNKNOWN) return
        const value = analysis.forcedFilled[offset] ? 1 : analysis.forcedEmpty[offset] ? 2 : undefined
        if (value !== undefined) changes.set(index, value)
      })
    }
    if (!changes.size) {
      // One quiet pass is not a stall: the other orientation may still move.
      quietPasses++
      if (quietPasses >= 2) return null
      continue
    }
    quietPasses = 0
    for (const [index, value] of changes) board[index] = value
    if (board.every(cell => cell !== UNKNOWN)) return pass
  }
  return null
}
