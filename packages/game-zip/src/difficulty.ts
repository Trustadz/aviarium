import type { ZipContent, ZipTier } from './rules.js'
import { zipContentIssue, zipEdgeKey, zipShapeName, zipTiers } from './rules.js'
import {
  articulationIssue, buildZipGraph, canonicalZipContent, zipCacheKey, zipCountSolutions,
  zipSearchSpace, type ZipGraph,
} from './graph.js'

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export const zipRatingVersion = 1

export interface ZipDifficultyConfig {
  ratingVersion: number
  weights: {
    ambiguity: number
    deduction: number
    lookahead: number
    dependency: number
    misleading: number
    searchSpace: number
    gridSize: number
    checkpointSparsity: number
    checkpointSeparation: number
  }
  /** Maximum hypothetical-decision depth per deduction tier. */
  lookaheadByTier: readonly number[]
  /** Highest rule set permitted per deduction tier. */
  rulesByTier: readonly number[]
  dependencyCap: number
  searchSpaceLogCap: number
  depthCap: number
  gridMin: number
  gridMax: number
  easyDensity: number
  hardDensity: number
  separationFloor: number
  separationCap: number
  overrideMinimumTier: number
  /** Exact-solver node budget for uniqueness verification. */
  uniquenessBudget: number
  /** State budget for the standardized metric-X search. */
  searchSpaceBudget: number
  /** Refutation node budget for one full assessment. */
  reasoningBudget: number
  /** Contradiction searches are not allowed to starve the rest of a phase. */
  phaseBudget: number
  /** Safety valve: a single assessment cannot run longer than this. */
  timeLimitMs: number
  /**
   * Extra depth allowed for remote (non-candidate) connections. Zero keeps
   * generation bounded while direct R2/R3/R4 propagation still reasons about
   * the whole board; raise it for a fully exhaustive analysis.
   */
  globalContradictionDepth: number
}

export const zipDifficultyConfig: ZipDifficultyConfig = {
  ratingVersion: zipRatingVersion,
  weights: {
    ambiguity: 0.20,
    deduction: 0.20,
    lookahead: 0.15,
    dependency: 0.15,
    misleading: 0.10,
    searchSpace: 0.05,
    gridSize: 0.05,
    checkpointSparsity: 0.05,
    checkpointSeparation: 0.05,
  },
  lookaheadByTier: [0, 1, 3, 7, 12],
  rulesByTier: [1, 2, 3, 4, 4],
  dependencyCap: 8,
  searchSpaceLogCap: 5,
  depthCap: 12,
  gridMin: 16,
  gridMax: 100,
  easyDensity: 0.50,
  hardDensity: 0.10,
  separationFloor: 2,
  separationCap: 20,
  overrideMinimumTier: 4,
  uniquenessBudget: 1_500_000,
  searchSpaceBudget: 250_000,
  reasoningBudget: 4_000_000,
  phaseBudget: 400_000,
  // Safety valve, not a rating input: only a pathological candidate reaches it.
  timeLimitMs: 20_000,
  globalContradictionDepth: 0,
}

export type ZipRatingStatus =
  | 'RATED'
  | 'INVALID'
  | 'UNSOLVABLE'
  | 'NON_UNIQUE'
  | 'UNVERIFIED'
  | 'UNGRADED'
  | 'PROVISIONAL_EXPERT'
  | 'SOLVER_INCONSISTENCY'

export interface ZipMoveDiagnostic {
  index: number
  legalCandidateCount: number
  locallyViableCandidateCount: number
  locallyForced: boolean
  deductionTier: number
  lookaheadDepth: number
  productiveDeductionWaves: number
  maximumInternalProofWaves: number
  dependencyDepth: number
  newIncludedConnections: number
  newExcludedConnections: number
  misleadingCandidateCount: number
  misleadingSeverity: number
}

export interface ZipAssessmentMetrics {
  /** Legacy seed-pool columns. */
  thinkStops: number
  maxChoices: number
  forcedRatio: number
  cells: number
  shape: string
  width: number
  height: number
  checkpoints: number
  walls: number

  validationStatus: ZipRatingStatus
  uniqueSolution: boolean
  confirmedRating: boolean
  ratingVersion: number

  ambiguityScore: number
  deductionScore: number
  lookaheadScore: number
  dependencyScore: number
  misleadingPathsScore: number
  searchSpaceComplexityScore: number
  gridSizeScore: number
  checkpointSparsityScore: number
  checkpointSeparationScore: number

  totalCells: number
  totalCheckpoints: number
  totalMoves: number
  forcedMoves: number
  forcedMoveRatio: number
  ambiguousDecisions: number

  highestDeductionTier: number
  averageDeductionTier: number
  maximumLookaheadDepth: number
  averageLookaheadDepth: number
  maximumDependencyDepth: number
  averageDependencyDepth: number
  productiveDeductionWaves: number

  misleadingDecisions: number
  misleadingFrequency: number
  misleadingSeverity: number
  conditionalMisleadingRatio: number

  distinctViableSearchStates: number
  searchSpaceMeasurementCompleted: boolean
  searchSpaceScoreSaturated: boolean
  longestCheckpointGap: number

  humanLikeSolverCompleted: boolean
  dominantDifficultyFactor: string
  moves: ZipMoveDiagnostic[]
}

export interface ZipAssessment {
  status: ZipRatingStatus
  ratingVersion: number
  uniqueSolution: boolean
  confirmed: boolean
  score: number | null
  baseLevel: number
  finalLevel: number
  tier: ZipTier
  overrideApplied: boolean
  metrics: ZipAssessmentMetrics
  solution?: number[]
}

// ---------------------------------------------------------------------------
// Constraint state
// ---------------------------------------------------------------------------

const UNDECIDED = 0
const INCLUDED = 1
const EXCLUDED = 2

function zipDebug(...values: unknown[]) {
  if (typeof process !== 'undefined' && process.env.ZIP_DEBUG)
    console.warn('[zip-solver]', ...values)
}

interface Budget {
  nodes: number
  limit: number
  exhausted: boolean
  deadline?: number
}

function spend(budget: Budget, amount = 1) {
  if (budget.deadline !== undefined && Date.now() > budget.deadline) {
    budget.exhausted = true
    return false
  }
  budget.nodes += amount
  if (budget.nodes > budget.limit) budget.exhausted = true
  return !budget.exhausted
}

class ConstraintState {
  readonly graph: ZipGraph
  readonly edgeState: Uint8Array
  readonly included: Uint8Array
  readonly undecided: Uint8Array

  constructor(graph: ZipGraph, edgeState?: Uint8Array, included?: Uint8Array, undecided?: Uint8Array) {
    this.graph = graph
    this.edgeState = edgeState ?? new Uint8Array(graph.edges.length)
    const size = graph.width * graph.height
    this.included = included ?? new Uint8Array(size)
    this.undecided = undecided ?? new Uint8Array(size)
    if (!included) for (const cell of graph.cells) this.undecided[cell] = graph.incident[cell]!.length
  }

  clone() {
    return new ConstraintState(this.graph, this.edgeState.slice(), this.included.slice(),
      this.undecided.slice())
  }

  required(cell: number) {
    return cell === this.graph.start || cell === this.graph.end ? 1 : 2
  }

  possible(cell: number) {
    return this.included[cell]! + this.undecided[cell]!
  }

  includedEdgeCount() {
    let count = 0
    for (const state of this.edgeState) if (state === INCLUDED) count += 1
    return count
  }

  excludedEdgeCount() {
    let count = 0
    for (const state of this.edgeState) if (state === EXCLUDED) count += 1
    return count
  }

  connectedByIncluded(first: number, second: number) {
    if (first === second) return true
    const seen = new Uint8Array(this.graph.width * this.graph.height)
    const stack = [first]
    seen[first] = 1
    while (stack.length) {
      const cell = stack.pop()!
      for (const id of this.graph.incident[cell]!) {
        if (this.edgeState[id] !== INCLUDED) continue
        const edge = this.graph.edges[id]!
        const next = edge.a === cell ? edge.b : edge.a
        if (seen[next]) continue
        if (next === second) return true
        seen[next] = 1
        stack.push(next)
      }
    }
    return false
  }

  include(id: number) {
    if (this.edgeState[id] === INCLUDED) return true
    if (this.edgeState[id] === EXCLUDED) return false
    const edge = this.graph.edges[id]!
    if (this.included[edge.a]! >= this.required(edge.a)) return false
    if (this.included[edge.b]! >= this.required(edge.b)) return false
    if (this.connectedByIncluded(edge.a, edge.b)) return false
    this.edgeState[id] = INCLUDED
    this.included[edge.a] = this.included[edge.a]! + 1
    this.included[edge.b] = this.included[edge.b]! + 1
    this.undecided[edge.a] = this.undecided[edge.a]! - 1
    this.undecided[edge.b] = this.undecided[edge.b]! - 1
    return true
  }

  exclude(id: number) {
    if (this.edgeState[id] === EXCLUDED) return true
    if (this.edgeState[id] === INCLUDED) return false
    const edge = this.graph.edges[id]!
    this.edgeState[id] = EXCLUDED
    this.undecided[edge.a] = this.undecided[edge.a]! - 1
    this.undecided[edge.b] = this.undecided[edge.b]! - 1
    return true
  }

  set(id: number, value: number) {
    return value === INCLUDED ? this.include(id) : this.exclude(id)
  }

  allAssigned() {
    for (const state of this.edgeState) if (state === UNDECIDED) return false
    return true
  }

  /** True when the included connections form the one complete valid path. */
  isComplete() {
    const { graph } = this
    for (const cell of graph.cells)
      if (this.included[cell] !== this.required(cell)) return false
    if (this.includedEdgeCount() !== graph.cells.length - 1) return false
    const path: number[] = []
    let previous = -1
    let current = graph.start
    const seen = new Uint8Array(graph.width * graph.height)
    while (current !== undefined) {
      if (seen[current]) return false
      seen[current] = 1
      path.push(current)
      if (current === graph.end) break
      let next = -1
      for (const id of graph.incident[current]!) {
        if (this.edgeState[id] !== INCLUDED) continue
        const edge = graph.edges[id]!
        const other = edge.a === current ? edge.b : edge.a
        if (other !== previous) { next = other; break }
      }
      if (next < 0) return false
      previous = current
      current = next
    }
    if (path.length !== graph.cells.length) return false
    if (path[path.length - 1] !== graph.end) return false
    let expected = 1
    for (const cell of path) {
      const number = graph.checkpointNumber.get(cell)
      if (number !== undefined) {
        if (number !== expected) return false
        expected += 1
      }
    }
    return expected === graph.checkpoints.length + 1
  }
}

// ---------------------------------------------------------------------------
// Prefix helpers
// ---------------------------------------------------------------------------

interface Prefix {
  path: number[]
  visited: Uint8Array
  head: number
  next: number
}

function prefixOf(graph: ZipGraph, path: readonly number[]): Prefix {
  const visited = new Uint8Array(graph.width * graph.height)
  for (const cell of path) visited[cell] = 1
  let next = 2
  for (const cell of path) if (graph.checkpointNumber.get(cell) === next) next += 1
  return { path: [...path], visited, head: path[path.length - 1]!, next }
}

interface LegalMove {
  cell: number
  edge: number
}

function legalMoves(graph: ZipGraph, prefix: Prefix): LegalMove[] {
  const moves: LegalMove[] = []
  for (const next of graph.adjacent[prefix.head]!) {
    if (prefix.visited[next]) continue
    const checkpoint = graph.checkpointNumber.get(next)
    if (checkpoint !== undefined) {
      if (checkpoint !== prefix.next) continue
      if (checkpoint === graph.checkpoints.length && prefix.path.length + 1 !== graph.cells.length) continue
    }
    const edge = graph.edgeId.get(zipEdgeKey(prefix.head, next))
    if (edge === undefined) continue
    moves.push({ cell: next, edge })
  }
  return moves
}

/** Immediate R2 residual-degree test for one hypothetical forward move. */
function residualDegreeOk(graph: ZipGraph, visited: Uint8Array, head: number) {
  let unvisited = 0
  for (const cell of graph.cells) if (!visited[cell]) unvisited += 1
  if (unvisited === 0) return head === graph.end
  if (head === graph.end) return false
  let headPossible = 0
  for (const neighbor of graph.adjacent[head]!) if (!visited[neighbor]) headPossible += 1
  if (headPossible === 0) return false
  for (const neighbor of graph.adjacent[head]!) {
    if (visited[neighbor]) continue
    let possible = 0
    for (const option of graph.adjacent[neighbor]!)
      if (option === head || !visited[option]) possible += 1
    if (neighbor === graph.end ? possible < 1 : possible < 2) return false
  }
  return true
}

function localCandidates(graph: ZipGraph, prefix: Prefix): LegalMove[] {
  const result: LegalMove[] = []
  for (const move of legalMoves(graph, prefix)) {
    const visited = prefix.visited.slice()
    visited[move.cell] = 1
    if (residualDegreeOk(graph, visited, move.cell)) result.push(move)
  }
  return result
}

// ---------------------------------------------------------------------------
// Propagation and deduction rules
// ---------------------------------------------------------------------------

interface Propagation {
  contradiction: boolean
  waves: number
}

function propagate(state: ConstraintState, prefix: Prefix, rules: number, budget: Budget): Propagation {
  const { graph } = state
  let waves = 0
  while (true) {
    if (!spend(budget, graph.cells.length)) return { contradiction: false, waves }
    const facts: { edge: number; value: number }[] = []
    if (rules >= 2) {
      for (const cell of graph.cells) {
        const included = state.included[cell]!
        const possible = state.possible(cell)
        const required = state.required(cell)
        if (included > required || possible < required) return { contradiction: true, waves }
        if (state.undecided[cell] === 0) continue
        if (included === required) {
          for (const id of graph.incident[cell]!)
            if (state.edgeState[id] === UNDECIDED) facts.push({ edge: id, value: EXCLUDED })
        } else if (possible === required) {
          for (const id of graph.incident[cell]!)
            if (state.edgeState[id] === UNDECIDED) facts.push({ edge: id, value: INCLUDED })
        }
      }
    }
    if (rules >= 3 && r3Issue(state, prefix)) return { contradiction: true, waves }
    if (rules >= 4 && r4Issue(state, prefix)) return { contradiction: true, waves }
    if (!facts.length) return { contradiction: false, waves }
    for (const fact of facts) if (!state.set(fact.edge, fact.value)) return { contradiction: true, waves }
    waves += 1
  }
}

function r3Issue(state: ConstraintState, prefix: Prefix): boolean {
  const { graph } = state
  const size = graph.width * graph.height
  // The possible-connection graph must stay connected.
  const seen = new Uint8Array(size)
  const queue = [graph.cells[0]!]
  seen[queue[0]!] = 1
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head]!
    for (const id of graph.incident[cell]!) {
      if (state.edgeState[id] === EXCLUDED) continue
      const edge = graph.edges[id]!
      const next = edge.a === cell ? edge.b : edge.a
      if (seen[next]) continue
      seen[next] = 1
      queue.push(next)
    }
  }
  if (queue.length !== graph.cells.length) return true

  // The unvisited region must be reachable through the current head.
  const reached = new Uint8Array(size)
  reached[prefix.head] = 1
  const residual = [prefix.head]
  for (let head = 0; head < residual.length; head += 1) {
    const cell = residual[head]!
    for (const next of graph.adjacent[cell]!) {
      if (prefix.visited[next] || reached[next]) continue
      const edge = graph.edgeId.get(zipEdgeKey(cell, next))
      if (edge === undefined || state.edgeState[edge] === EXCLUDED) continue
      reached[next] = 1
      residual.push(next)
    }
  }
  let unvisited = 0
  for (const cell of graph.cells) if (!prefix.visited[cell]) unvisited += 1
  if (residual.length !== unvisited + 1) return true

  // The next checkpoint must still be reachable before any later one.
  if (prefix.next <= graph.checkpoints.length) {
    const target = graph.checkpoints[prefix.next - 1]!
    const labels = new Uint8Array(size)
    labels[prefix.head] = 1
    const search = [prefix.head]
    let found = false
    for (let head = 0; head < search.length && !found; head += 1) {
      const cell = search[head]!
      for (const next of graph.adjacent[cell]!) {
        if (prefix.visited[next] || labels[next]) continue
        const number = graph.checkpointNumber.get(next)
        if (number !== undefined && number > prefix.next) continue
        const edge = graph.edgeId.get(zipEdgeKey(cell, next))
        if (edge === undefined || state.edgeState[edge] === EXCLUDED) continue
        if (next === target) { found = true; break }
        labels[next] = 1
        search.push(next)
      }
    }
    if (!found) return true
  }

  // Included fragments must respect checkpoint order.
  if (fragmentIssue(state)) return true

  // The start and end may not be joined before the board is covered.
  if (state.connectedByIncluded(graph.start, graph.end) &&
      state.includedEdgeCount() < graph.cells.length - 1) return true

  return false
}

function consecutive(numbers: readonly number[]) {
  for (let index = 1; index < numbers.length; index += 1) {
    if (numbers[index] !== numbers[index - 1]! + 1) return false
  }
  return true
}

function fragmentIssue(state: ConstraintState): boolean {
  const { graph } = state
  const size = graph.width * graph.height
  const seen = new Uint8Array(size)
  for (const root of graph.cells) {
    if (seen[root]) continue
    seen[root] = 1
    if (state.included[root] === 0) continue
    const component: number[] = []
    const stack = [root]
    while (stack.length) {
      const cell = stack.pop()!
      component.push(cell)
      for (const id of graph.incident[cell]!) {
        if (state.edgeState[id] !== INCLUDED) continue
        const edge = graph.edges[id]!
        const next = edge.a === cell ? edge.b : edge.a
        if (seen[next]) continue
        seen[next] = 1
        stack.push(next)
      }
    }
    if (component.length < 2) continue
    const ends = component.filter(cell => state.included[cell] === 1)
    if (ends.length !== 2) return true
    const order: number[] = []
    let previous = -1
    let current = ends[0]!
    while (true) {
      order.push(current)
      if (current === ends[1]) break
      let next = -1
      for (const id of graph.incident[current]!) {
        if (state.edgeState[id] !== INCLUDED) continue
        const edge = graph.edges[id]!
        const other = edge.a === current ? edge.b : edge.a
        if (other !== previous) { next = other; break }
      }
      if (next < 0 || order.length > component.length) return true
      previous = current
      current = next
    }
    if (order.length !== component.length) return true
    const hasStart = order.includes(graph.start)
    const hasEnd = order.includes(graph.end)
    let traversal = order
    if (hasStart && hasEnd) {
      if (order[0] === graph.start && order[order.length - 1] === graph.end) {
        // already oriented
      } else if (order[0] === graph.end && order[order.length - 1] === graph.start) {
        traversal = [...order].reverse()
      } else return true
    } else if (hasStart) {
      if (order[order.length - 1] === graph.start) traversal = [...order].reverse()
      if (traversal[0] !== graph.start) return true
    } else if (hasEnd) {
      if (order[0] === graph.end) traversal = [...order].reverse()
      if (traversal[traversal.length - 1] !== graph.end) return true
    } else {
      const numbers = order.map(cell => graph.checkpointNumber.get(cell)).filter(
        (number): number is number => number !== undefined)
      if (!consecutive(numbers) && !consecutive([...numbers].reverse())) return true
      continue
    }
    const numbers = traversal.map(cell => graph.checkpointNumber.get(cell)).filter(
      (number): number is number => number !== undefined)
    if (!consecutive(numbers)) return true
  }
  return false
}

function r4Issue(state: ConstraintState, prefix: Prefix): boolean {
  const { graph } = state
  const allowed = (a: number, b: number) => {
    const id = graph.edgeId.get(zipEdgeKey(a, b))
    return id !== undefined && state.edgeState[id] !== EXCLUDED
  }
  if (articulationIssue(new Set(graph.cells), graph.adjacent, allowed, graph.start, graph.end)) return true
  const present = new Set<number>([prefix.head])
  for (const cell of graph.cells) if (!prefix.visited[cell]) present.add(cell)
  if (present.size > 1) {
    if (articulationIssue(present, graph.adjacent, allowed, prefix.head, graph.end)) return true
  }
  return false
}

// ---------------------------------------------------------------------------
// Bounded contradiction search
// ---------------------------------------------------------------------------

type SearchResult = 'VALID' | 'CONTRADICTION' | 'UNKNOWN_DEPTH' | 'UNKNOWN_BUDGET'

interface SearchOutcome {
  result: SearchResult
  waves: number
}

function refute(state: ConstraintState, depth: number, rules: number, budget: Budget): SearchOutcome {
  if (budget.exhausted) return { result: 'UNKNOWN_BUDGET', waves: 0 }
  spend(budget)
  const propagation = propagate(state, prefixForState(state), rules, budget)
  if (budget.exhausted) return { result: 'UNKNOWN_BUDGET', waves: propagation.waves }
  if (propagation.contradiction) return { result: 'CONTRADICTION', waves: propagation.waves }
  if (state.isComplete()) return { result: 'VALID', waves: propagation.waves }
  if (depth === 0) return { result: 'UNKNOWN_DEPTH', waves: propagation.waves }
  const edge = chooseBranchEdge(state)
  if (edge === undefined) return { result: 'CONTRADICTION', waves: propagation.waves }
  const included = state.clone()
  const includedOutcome = included.include(edge)
    ? refute(included, depth - 1, rules, budget)
    : { result: 'CONTRADICTION' as const, waves: 0 }
  if (includedOutcome.result === 'UNKNOWN_BUDGET') return includedOutcome
  const excluded = state.clone()
  const excludedOutcome = excluded.exclude(edge)
    ? refute(excluded, depth - 1, rules, budget)
    : { result: 'CONTRADICTION' as const, waves: 0 }
  if (excludedOutcome.result === 'UNKNOWN_BUDGET') return excludedOutcome
  const waves = Math.max(includedOutcome.waves, excludedOutcome.waves)
  if (includedOutcome.result === 'VALID' || excludedOutcome.result === 'VALID')
    return { result: 'VALID', waves }
  if (includedOutcome.result === 'CONTRADICTION' && excludedOutcome.result === 'CONTRADICTION')
    return { result: 'CONTRADICTION', waves }
  return { result: 'UNKNOWN_DEPTH', waves }
}

// The contradiction search keeps the committed prefix fixed. A local copy is
// synthesized from the state's included path is not possible without the path,
// so the solver passes an explicit prefix through a module-scoped slot.
let activePrefix: Prefix | undefined

function prefixForState(_state: ConstraintState): Prefix {
  return activePrefix!
}

function chooseBranchEdge(state: ConstraintState) {
  let best = -1
  let bestScore = Number.POSITIVE_INFINITY
  for (let id = 0; id < state.edgeState.length; id += 1) {
    if (state.edgeState[id] !== UNDECIDED) continue
    const edge = state.graph.edges[id]!
    const score = Math.min(state.possible(edge.a), state.possible(edge.b))
    if (score < bestScore) { bestScore = score; best = id }
  }
  return best >= 0 ? best : undefined
}

// ---------------------------------------------------------------------------
// Human-like solving
// ---------------------------------------------------------------------------

interface MoveOutcome {
  cell: number
  tier: number
  lookahead: number
  waves: number
  internalWaves: number
  inconsistency?: boolean
  incomplete?: boolean
  provisional?: boolean
}

interface HumanMove {
  index: number
  correct: number
  next: number
  visitedBefore: bigint
  legalCandidateCount: number
  localCandidates: number[]
  tier: number
  lookahead: number
  waves: number
  internalWaves: number
  dependencyDepth: number
  newIncluded: number
  newExcluded: number
}

export interface HumanSolveResult {
  status: Extract<ZipRatingStatus, 'RATED' | 'UNGRADED' | 'PROVISIONAL_EXPERT' | 'SOLVER_INCONSISTENCY'>
  path: number[]
  moves: HumanMove[]
}

export function solveHumanLike(graph: ZipGraph, config: ZipDifficultyConfig = zipDifficultyConfig,
  deadline?: number): HumanSolveResult {
  const state = new ConstraintState(graph)
  const path: number[] = [graph.start]
  const moves: HumanMove[] = []
  const budget: Budget = { nodes: 0, limit: config.reasoningBudget, exhausted: false, deadline }
  let incomplete = false

  for (let step = 0; step < graph.cells.length - 1; step += 1) {
    const prefix = prefixOf(graph, path)
    activePrefix = prefix
    const legal = legalMoves(graph, prefix)
    const local = localCandidates(graph, prefix)
    if (!legal.length || !local.length) {
      zipDebug('no moves', step, legal.length, local.length, prefix)
      return { status: 'SOLVER_INCONSISTENCY', path, moves }
    }
    const includedBefore = state.includedEdgeCount()
    const excludedBefore = state.excludedEdgeCount()
    const phaseStart = budget.nodes
    const outcome = reason(state, prefix, legal, config, budget, phaseStart)
    if (typeof process !== 'undefined' && process.env.ZIP_DEBUG) {
      const inc = graph.edges.filter((edge, id) => state.edgeState[id] === INCLUDED)
        .map(edge => edge.key)
      const exc = graph.edges.filter((edge, id) => state.edgeState[id] === EXCLUDED)
        .map(edge => edge.key)
      zipDebug('step', step, 'head', prefix.head, 'next', prefix.next,
        'legal', legal.map(move => move.cell), 'local', local.map(move => move.cell),
        'included', inc, 'excludedCount', exc.length, 'outcome', outcome)
    }
    if (budget.exhausted || budget.nodes - phaseStart > config.phaseBudget) incomplete = true
    if (incomplete || outcome.incomplete) {
      zipDebug('human ungraded at step', step, 'budget nodes', budget.nodes, 'limit',
        budget.limit, 'outcome', outcome)
      return { status: 'UNGRADED', path, moves }
    }
    if (outcome.inconsistency) {
      zipDebug('phase inconsistency', step, JSON.stringify(outcome))
      return { status: 'SOLVER_INCONSISTENCY', path, moves }
    }
    if (outcome.provisional) return { status: 'PROVISIONAL_EXPERT', path, moves }

    const moveEdge = graph.edgeId.get(zipEdgeKey(prefix.head, outcome.cell))
    if (moveEdge === undefined || !state.include(moveEdge)) {
      zipDebug('commit include failed', step, outcome, moveEdge)
      return { status: 'SOLVER_INCONSISTENCY', path, moves }
    }
    const incoming = step > 0
      ? graph.edgeId.get(zipEdgeKey(path[step - 1]!, path[step]!)) : undefined
    for (const id of graph.incident[prefix.head]!) {
      if (id === moveEdge || id === incoming) continue
      if (state.edgeState[id] === INCLUDED) {
        zipDebug('second included at old head', step, id)
        return { status: 'SOLVER_INCONSISTENCY', path, moves }
      }
      state.exclude(id)
    }
    let visitedBefore = 0n
    for (const cell of path) visitedBefore |= 1n << BigInt(cell)
    moves.push({
      index: step,
      correct: outcome.cell,
      next: prefix.next,
      visitedBefore,
      legalCandidateCount: legal.length,
      localCandidates: local.map(move => move.cell),
      tier: outcome.tier,
      lookahead: outcome.lookahead,
      waves: outcome.waves,
      internalWaves: outcome.internalWaves,
      dependencyDepth: Math.max(0, outcome.waves - 1, outcome.internalWaves - 1),
      newIncluded: state.includedEdgeCount() - includedBefore,
      newExcluded: state.excludedEdgeCount() - excludedBefore,
    })
    path.push(outcome.cell)
  }
  activePrefix = undefined
  if (!state.isComplete()) {
    zipDebug('final not complete', path.length)
    return { status: 'SOLVER_INCONSISTENCY', path, moves }
  }
  return { status: 'RATED', path, moves }
}

function reason(state: ConstraintState, prefix: Prefix, legal: LegalMove[], config: ZipDifficultyConfig,
  budget: Budget, phaseStart: number): MoveOutcome {
  const phaseExhausted = () => budget.exhausted || budget.nodes - phaseStart > config.phaseBudget
  const forced = forcedMove(state, legal)
  if (typeof process !== 'undefined' && process.env.ZIP_DEBUG && legal.length <= 1) {
    zipDebug('reason start', prefix.head, prefix.next,
      legal.map(move => [move.cell, state.edgeState[move.edge], state.possible(prefix.head)]),
      'forced', forced)
  }
  if (forced !== undefined) return { cell: forced, tier: 1, lookahead: 0, waves: 0, internalWaves: 0 }
  let tier = 1
  let waves = 0
  let internalWaves = 0
  let lookahead = 0
  let highestTier = 1
  while (true) {
    if (phaseExhausted()) return { cell: -1, tier: highestTier, lookahead, waves, internalWaves,
      incomplete: true }
    const rules = config.rulesByTier[tier - 1]!
    const propagation = propagate(state, prefix, rules, budget)
    if (phaseExhausted()) return { cell: -1, tier: highestTier, lookahead, waves, internalWaves,
      incomplete: true }
    if (propagation.contradiction) {
      zipDebug('propagation contradiction at tier', tier, prefix.path.length)
      return { cell: -1, tier: highestTier, lookahead, waves, internalWaves, inconsistency: true }
    }
    if (propagation.waves > 0) {
      waves += propagation.waves
      highestTier = Math.max(highestTier, tier)
      const nextForced = forcedMove(state, legal)
      if (nextForced !== undefined) return { cell: nextForced, tier: highestTier, lookahead, waves, internalWaves }
      tier = 1
      continue
    }
    const nextForced = forcedMove(state, legal)
    if (nextForced !== undefined) return { cell: nextForced, tier: highestTier, lookahead, waves, internalWaves }
    if (tier === 1) { tier = 2; continue }
    const wave = contradictionWave(state, prefix, legal, tier, config, budget)
    if (wave.incomplete) return { cell: -1, tier: highestTier, lookahead, waves, internalWaves,
      incomplete: true }
    if (wave.inconsistency) return { cell: -1, tier: highestTier, lookahead, waves, internalWaves,
      inconsistency: true }
    if (wave.facts.length) {
      for (const fact of wave.facts) {
        if (!state.set(fact.edge, fact.value))
          return { cell: -1, tier: highestTier, lookahead, waves, internalWaves, inconsistency: true }
      }
      waves += 1
      highestTier = Math.max(highestTier, tier)
      lookahead = Math.max(lookahead, wave.depth)
      internalWaves = Math.max(internalWaves, wave.internalWaves)
      const nextForced = forcedMove(state, legal)
      if (nextForced !== undefined) return { cell: nextForced, tier: highestTier, lookahead, waves, internalWaves }
      tier = 1
      continue
    }
    if (tier >= config.lookaheadByTier.length) return { cell: -1, tier: highestTier, lookahead,
      waves, internalWaves, provisional: true }
    tier += 1
  }
}

function forcedMove(state: ConstraintState, legal: LegalMove[]): number | undefined {
  const included: LegalMove[] = []
  const possible: LegalMove[] = []
  for (const move of legal) {
    const edge = state.edgeState[move.edge]
    if (edge === INCLUDED) included.push(move)
    else if (edge === UNDECIDED) possible.push(move)
  }
  if (included.length > 1) return undefined
  if (included.length === 1) return included[0]!.cell
  if (possible.length === 1) return possible[0]!.cell
  return undefined
}

interface ContradictionWave {
  facts: { edge: number; value: number }[]
  depth: number
  internalWaves: number
  incomplete: boolean
  inconsistency: boolean
}

function contradictionWave(state: ConstraintState, prefix: Prefix, legal: LegalMove[], tier: number,
  config: ZipDifficultyConfig, budget: Budget): ContradictionWave {
  const result: ContradictionWave = { facts: [], depth: 0, internalWaves: 0, incomplete: false,
    inconsistency: false }
  const rules = config.rulesByTier[tier - 1]!
  const maxDepth = config.lookaheadByTier[tier - 1]!
  const tested = new Set<number>()
  const test = (id: number, value: number, depthLimit: number) => {
    if (budget.exhausted) { result.incomplete = true; return }
    if (state.edgeState[id] !== UNDECIDED) return
    for (let depth = 0; depth <= depthLimit; depth += 1) {
      const copy = state.clone()
      const applied = copy.set(id, value)
      const outcome = applied ? refute(copy, depth, rules, budget) : { result: 'CONTRADICTION' as const,
        waves: 0 }
      if (budget.exhausted) { result.incomplete = true; return }
      if (outcome.result === 'CONTRADICTION') {
        const opposite = value === INCLUDED ? EXCLUDED : INCLUDED
        const existing = result.facts.find(fact => fact.edge === id)
        if (existing && existing.value !== opposite) { result.inconsistency = true; return }
        if (!existing) result.facts.push({ edge: id, value: opposite })
        result.depth = Math.max(result.depth, depth)
        result.internalWaves = Math.max(result.internalWaves, outcome.waves)
        return
      }
      if (outcome.result === 'VALID') return
    }
  }
  // Forward candidates decide the next move; test them at the full permitted
  // depth first. This is where most of the difficulty signal comes from.
  for (const move of legal) {
    tested.add(move.edge)
    test(move.edge, INCLUDED, maxDepth)
    if (result.incomplete || result.inconsistency) return result
  }
  if (result.facts.length) return result
  // No candidate was refuted. Direct contradictions on any other connection
  // are cheap and keep global reasoning in the model; deep remote proofs are
  // usually dominated by the candidate proofs and are left to direct R2/R3/R4
  // propagation so one board cannot consume the generation budget.
  const remoteDepth = Math.min(maxDepth, config.globalContradictionDepth)
  for (let id = 0; id < state.edgeState.length; id += 1) {
    if (state.edgeState[id] !== UNDECIDED) continue
    if (tested.has(id)) continue
    test(id, INCLUDED, remoteDepth)
    if (result.incomplete || result.inconsistency) return result
    test(id, EXCLUDED, remoteDepth)
    if (result.incomplete || result.inconsistency) return result
  }
  return result
}

// ---------------------------------------------------------------------------
// Metrics and assessment
// ---------------------------------------------------------------------------

function clamp(value: number, lower: number, upper: number) {
  return Math.max(lower, Math.min(upper, value))
}

function normalized(value: number) {
  return clamp(value, 0, 100)
}

export function zipTierForLevel(level: number): ZipTier {
  return zipTiers[clamp(Math.round(level), 1, 5) - 1]!
}

function shortestDistance(graph: ZipGraph, from: number, to: number, visited: bigint, next: number) {
  if (from === to) return 0
  const labels = new Map<number, number>([[from, 0]])
  const queue = [from]
  const blocked = (cell: number) => {
    if (visited & (1n << BigInt(cell))) return true
    const number = graph.checkpointNumber.get(cell)
    return number !== undefined && number > next
  }
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head]!
    const distance = labels.get(cell)! + 1
    for (const neighbor of graph.adjacent[cell]!) {
      if (labels.has(neighbor)) continue
      if (neighbor !== to && blocked(neighbor)) continue
      if (neighbor === to) return distance
      labels.set(neighbor, distance)
      queue.push(neighbor)
    }
  }
  return undefined
}

interface MisleadingSummary {
  totalDecisions: number
  misleadingDecisions: number
  frequency: number
  severity: number
  conditional: number
  perMove: Map<number, { count: number; severity: number }>
}

function misleadingSummary(graph: ZipGraph, moves: HumanMove[], totalMoves: number): MisleadingSummary {
  const perMove = new Map<number, { count: number; severity: number }>()
  let misleadingDecisions = 0
  let severitySum = 0
  for (const move of moves) {
    if (move.localCandidates.length <= 1) continue
    const target = graph.checkpoints[move.next - 1]
    if (target === undefined) continue
    const correctDistance = shortestDistance(graph, move.correct, target, move.visitedBefore, move.next)
    let count = 0
    let maximumAdvantage = 0
    for (const candidate of move.localCandidates) {
      if (candidate === move.correct) continue
      const wrongDistance = shortestDistance(graph, candidate, target, move.visitedBefore, move.next)
      if (wrongDistance === undefined || correctDistance === undefined) continue
      if (wrongDistance > correctDistance) continue
      count += 1
      const advantage = clamp((correctDistance - wrongDistance) / Math.max(1, correctDistance), 0, 1)
      maximumAdvantage = Math.max(maximumAdvantage, advantage)
    }
    if (!count) continue
    misleadingDecisions += 1
    const alternativeRatio = count / (move.localCandidates.length - 1)
    const severity = 0.5 * alternativeRatio + 0.5 * maximumAdvantage
    severitySum += severity
    perMove.set(move.index, { count, severity })
  }
  const frequency = totalMoves ? 100 * misleadingDecisions / totalMoves : 0
  const severity = totalMoves ? 100 * severitySum / totalMoves : 0
  const ambiguous = moves.filter(move => move.localCandidates.length > 1).length
  return {
    totalDecisions: moves.length,
    misleadingDecisions,
    frequency,
    severity,
    conditional: ambiguous ? misleadingDecisions / ambiguous : 0,
    perMove,
  }
}

function dominantFactor(parts: Record<string, number>) {
  let best = 'ambiguity'
  let value = -1
  for (const key of ['ambiguity', 'deduction', 'lookahead', 'dependency', 'misleading',
    'searchSpace', 'gridSize', 'checkpointSparsity', 'checkpointSeparation']) {
    if (parts[key]! > value) { value = parts[key]!; best = key }
  }
  return best
}

function invalidAssessment(content: ZipContent, status: ZipRatingStatus, level = 1): ZipAssessment {
  const cells = content.cells?.length ?? content.width * content.height
  const metrics: ZipAssessmentMetrics = {
    thinkStops: 0, maxChoices: 0, forcedRatio: 0, cells,
    shape: zipShapeName(content), width: content.width, height: content.height,
    checkpoints: content.checkpoints.length, walls: content.walls.length,
    validationStatus: status, uniqueSolution: false, confirmedRating: false,
    ratingVersion: zipRatingVersion,
    ambiguityScore: 0, deductionScore: 0, lookaheadScore: 0, dependencyScore: 0,
    misleadingPathsScore: 0, searchSpaceComplexityScore: 0, gridSizeScore: 0,
    checkpointSparsityScore: 0, checkpointSeparationScore: 0,
    totalCells: cells, totalCheckpoints: content.checkpoints.length, totalMoves: Math.max(0, cells - 1),
    forcedMoves: 0, forcedMoveRatio: 0, ambiguousDecisions: 0,
    highestDeductionTier: 0, averageDeductionTier: 0, maximumLookaheadDepth: 0,
    averageLookaheadDepth: 0, maximumDependencyDepth: 0, averageDependencyDepth: 0,
    productiveDeductionWaves: 0, misleadingDecisions: 0, misleadingFrequency: 0,
    misleadingSeverity: 0, conditionalMisleadingRatio: 0, distinctViableSearchStates: 0,
    searchSpaceMeasurementCompleted: false, searchSpaceScoreSaturated: false,
    longestCheckpointGap: 0, humanLikeSolverCompleted: false, dominantDifficultyFactor: 'ambiguity',
    moves: [],
  }
  return {
    status, ratingVersion: zipRatingVersion, uniqueSolution: false, confirmed: false, score: null,
    baseLevel: level, finalLevel: level, tier: zipTierForLevel(level), overrideApplied: false, metrics,
  }
}

const assessmentCache = new Map<string, ZipAssessment>()
const assessmentCacheLimit = 192

/**
 * Grade one puzzle with the research model. The board is canonicalized first so
 * a rotation or mirror receives the same confirmed rating.
 */
export function assessZipContent(content: ZipContent,
  config: ZipDifficultyConfig = zipDifficultyConfig): ZipAssessment {
  const structural = zipContentIssue(content)
  if (structural) return invalidAssessment(content, 'INVALID')
  const canonical = canonicalZipContent(content)
  const cacheKey = zipCacheKey(canonical.key, config.ratingVersion) + '#' +
    JSON.stringify(config)
  const cached = assessmentCache.get(cacheKey)
  if (cached) {
    assessmentCache.delete(cacheKey)
    assessmentCache.set(cacheKey, cached)
    return cached
  }
  const assessment = grade(canonical.content, config)
  assessmentCache.set(cacheKey, assessment)
  if (assessmentCache.size > assessmentCacheLimit) {
    const oldest = assessmentCache.keys().next().value
    if (oldest !== undefined) assessmentCache.delete(oldest)
  }
  return assessment
}

function grade(content: ZipContent, config: ZipDifficultyConfig): ZipAssessment {
  const graph = buildZipGraph(content)
  const cells = graph.cells.length
  const totalMoves = cells - 1
  const deadline = Date.now() + config.timeLimitMs
  const exact = zipCountSolutions(content, 2, config.uniquenessBudget, deadline)
  if (exact.solutions.length === 0) {
    return exact.complete ? invalidAssessment(content, 'UNSOLVABLE') : invalidAssessment(content, 'UNVERIFIED')
  }
  if (exact.solutions.length >= 2) return invalidAssessment(content, 'NON_UNIQUE')
  if (!exact.complete) return invalidAssessment(content, 'UNVERIFIED')
  const solution = exact.solutions[0]!
  const human = solveHumanLike(graph, config, deadline)
  if (human.status === 'UNGRADED') return invalidAssessment(content, 'UNGRADED')
  if (human.status === 'PROVISIONAL_EXPERT') {
    const provisional = invalidAssessment(content, 'PROVISIONAL_EXPERT', 5)
    provisional.uniqueSolution = true
    provisional.confirmed = false
    provisional.metrics.humanLikeSolverCompleted = false
    provisional.metrics.uniqueSolution = true
    return provisional
  }
  if (human.status === 'SOLVER_INCONSISTENCY') return invalidAssessment(content, 'SOLVER_INCONSISTENCY')
  if (human.path.length !== solution.length || human.path.some((cell, index) => cell !== solution[index]))
    return invalidAssessment(content, 'SOLVER_INCONSISTENCY')

  const searchSpace = zipSearchSpace(content, config.searchSpaceBudget,
    Math.ceil(cells * 10 ** config.searchSpaceLogCap), deadline)
  if (!searchSpace.complete && !searchSpace.saturated) {
    zipDebug('X ungraded', searchSpace.states, config.searchSpaceBudget)
    return invalidAssessment(content, 'UNGRADED')
  }

  const moves = human.moves
  const forcedMoves = moves.filter(move => move.localCandidates.length <= 1).length
  const ambiguousDecisions = totalMoves - forcedMoves
  const ambiguity = totalMoves ? 100 * ambiguousDecisions / totalMoves : 0

  const tiers = moves.map(move => move.tier)
  const highestTier = tiers.length ? Math.max(...tiers) : 1
  const averageTier = tiers.length ? tiers.reduce((sum, value) => sum + value, 0) / tiers.length : 1
  const peakDeduction = normalized(100 * (highestTier - 1) / 4)
  const meanDeduction = normalized(100 * (averageTier - 1) / 4)
  const deduction = 0.6 * peakDeduction + 0.4 * meanDeduction

  const maxLookahead = moves.length ? Math.max(...moves.map(move => move.lookahead)) : 0
  const peakLookahead = normalized(100 * Math.min(1, maxLookahead / config.depthCap))
  const ambiguousMoves = moves.filter(move => move.localCandidates.length > 1)
  const meanLookahead = ambiguousMoves.length
    ? 100 / ambiguousMoves.length * ambiguousMoves.reduce(
      (sum, move) => sum + Math.min(1, move.lookahead / config.depthCap), 0)
    : 0
  const lookahead = 0.65 * peakLookahead + 0.35 * meanLookahead

  const maxDependency = moves.length ? Math.max(...moves.map(move => move.dependencyDepth)) : 0
  const peakDependency = normalized(100 * Math.min(1, maxDependency / config.dependencyCap))
  const meanDependency = totalMoves
    ? 100 / totalMoves * moves.reduce(
      (sum, move) => sum + Math.min(1, move.dependencyDepth / config.dependencyCap), 0)
    : 0
  const dependency = 0.6 * peakDependency + 0.4 * meanDependency

  const misleading = misleadingSummary(graph, moves, totalMoves)
  const misleadingScore = normalized(0.6 * misleading.frequency + 0.4 * misleading.severity)

  const relative = Math.max(1, searchSpace.states / cells)
  const searchSpaceScore = normalized(100 * clamp(
    Math.log10(relative) / config.searchSpaceLogCap, 0, 1))

  const gridSize = normalized(100 * clamp(
    (cells - config.gridMin) / (config.gridMax - config.gridMin), 0, 1))
  const density = content.checkpoints.length / cells
  const sparsity = normalized(100 * clamp(
    (config.easyDensity - density) / (config.easyDensity - config.hardDensity), 0, 1))

  const positions = new Map(solution.map((cell, index) => [cell, index]))
  let longestGap = 0
  for (let index = 0; index + 1 < content.checkpoints.length; index += 1) {
    const from = positions.get(content.checkpoints[index]!)!
    const to = positions.get(content.checkpoints[index + 1]!)!
    longestGap = Math.max(longestGap, to - from)
  }
  const separation = normalized(100 * clamp(
    (longestGap - config.separationFloor) / (config.separationCap - config.separationFloor), 0, 1))

  const weights = config.weights
  const parts = {
    ambiguity: weights.ambiguity * ambiguity,
    deduction: weights.deduction * deduction,
    lookahead: weights.lookahead * lookahead,
    dependency: weights.dependency * dependency,
    misleading: weights.misleading * misleadingScore,
    searchSpace: weights.searchSpace * searchSpaceScore,
    gridSize: weights.gridSize * gridSize,
    checkpointSparsity: weights.checkpointSparsity * sparsity,
    checkpointSeparation: weights.checkpointSeparation * separation,
  }
  const score = clamp(Object.values(parts).reduce((sum, value) => sum + value, 0), 0, 100)
  const baseLevel = Math.min(5, Math.floor(score / 20) + 1)
  const overrideApplied = highestTier >= config.overrideMinimumTier
  const finalLevel = Math.max(baseLevel, overrideApplied ? highestTier : 1)

  const diagnostics: ZipMoveDiagnostic[] = moves.map(move => {
    const data = misleading.perMove.get(move.index)
    return {
      index: move.index,
      legalCandidateCount: move.legalCandidateCount,
      locallyViableCandidateCount: move.localCandidates.length,
      locallyForced: move.localCandidates.length <= 1,
      deductionTier: move.tier,
      lookaheadDepth: move.lookahead,
      productiveDeductionWaves: move.waves,
      maximumInternalProofWaves: move.internalWaves,
      dependencyDepth: Math.max(0, move.waves - 1, move.internalWaves - 1),
      newIncludedConnections: move.newIncluded,
      newExcludedConnections: move.newExcluded,
      misleadingCandidateCount: data?.count ?? 0,
      misleadingSeverity: data?.severity ?? 0,
    }
  })

  const metrics: ZipAssessmentMetrics = {
    thinkStops: ambiguousDecisions,
    maxChoices: moves.length ? Math.max(...moves.map(move => move.localCandidates.length)) : 0,
    forcedRatio: totalMoves ? forcedMoves / totalMoves : 0,
    cells,
    shape: zipShapeName(content),
    width: content.width,
    height: content.height,
    checkpoints: content.checkpoints.length,
    walls: content.walls.length,

    validationStatus: 'RATED',
    uniqueSolution: true,
    confirmedRating: true,
    ratingVersion: config.ratingVersion,

    ambiguityScore: normalized(ambiguity),
    deductionScore: normalized(deduction),
    lookaheadScore: normalized(lookahead),
    dependencyScore: normalized(dependency),
    misleadingPathsScore: misleadingScore,
    searchSpaceComplexityScore: searchSpaceScore,
    gridSizeScore: gridSize,
    checkpointSparsityScore: sparsity,
    checkpointSeparationScore: separation,

    totalCells: cells,
    totalCheckpoints: content.checkpoints.length,
    totalMoves,
    forcedMoves,
    forcedMoveRatio: totalMoves ? forcedMoves / totalMoves : 0,
    ambiguousDecisions,

    highestDeductionTier: highestTier,
    averageDeductionTier: averageTier,
    maximumLookaheadDepth: maxLookahead,
    averageLookaheadDepth: ambiguousMoves.length
      ? ambiguousMoves.reduce((sum, move) => sum + move.lookahead, 0) / ambiguousMoves.length : 0,
    maximumDependencyDepth: maxDependency,
    averageDependencyDepth: totalMoves
      ? moves.reduce((sum, move) => sum + move.dependencyDepth, 0) / totalMoves : 0,
    productiveDeductionWaves: moves.reduce((sum, move) => sum + move.waves, 0),

    misleadingDecisions: misleading.misleadingDecisions,
    misleadingFrequency: misleading.frequency,
    misleadingSeverity: misleading.severity,
    conditionalMisleadingRatio: misleading.conditional,

    distinctViableSearchStates: searchSpace.states,
    searchSpaceMeasurementCompleted: searchSpace.complete,
    searchSpaceScoreSaturated: searchSpace.saturated,
    longestCheckpointGap: longestGap,

    humanLikeSolverCompleted: true,
    dominantDifficultyFactor: dominantFactor(parts),
    moves: diagnostics,
  }

  return {
    status: 'RATED',
    ratingVersion: config.ratingVersion,
    uniqueSolution: true,
    confirmed: true,
    score,
    baseLevel,
    finalLevel,
    tier: zipTierForLevel(finalLevel),
    overrideApplied,
    metrics,
    solution,
  }
}

/** Compatibility alias for callers that used the old rater name. */
export function rateZipContent(content: ZipContent, config?: ZipDifficultyConfig) {
  return assessZipContent(content, config)
}

export function zipTierForScore(score: number): ZipTier {
  return zipTierForLevel(Math.min(5, Math.floor(score / 20) + 1))
}

