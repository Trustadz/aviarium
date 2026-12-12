import assert from 'node:assert/strict'
import test from 'node:test'
import {
  assessZipContent, solveHumanLike, zipDifficultyConfig, zipRatingVersion, zipTierForLevel, zipTierForScore,
} from './difficulty.js'
import { generateZipForTier, generateZipPuzzle } from './generation.js'
import { buildZipGraph, zipCountSolutions } from './graph.js'
import { zipEdgeKey, zipTiers, type ZipContent } from './rules.js'

function rotate(content: ZipContent): ZipContent {
  const width = content.width
  const height = content.height
  const nextWidth = height
  const nextHeight = width
  const map = (cell: number) => {
    const column = cell % width
    const row = Math.floor(cell / width)
    return column * nextWidth + (height - 1 - row)
  }
  return {
    width: nextWidth,
    height: nextHeight,
    cells: (content.cells ?? Array.from({ length: width * height }, (_, index) => index))
      .map(map).sort((left, right) => left - right),
    checkpoints: content.checkpoints.map(map),
    walls: content.walls.map(wall => {
      const [left, right] = wall.split('-').map(Number) as [number, number]
      return zipEdgeKey(map(left), map(right))
    }).sort(),
    ...(content.shape ? { shape: content.shape } : {}),
  }
}

test('the five tiers keep the shipped labels', () => {
  assert.deepEqual([...zipTiers], ['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'])
  assert.equal(zipTierForLevel(1), 'Easy')
  assert.equal(zipTierForLevel(3), 'Hard')
  assert.equal(zipTierForLevel(5), 'Genius')
})

test('score boundaries classify without rounding the score', () => {
  assert.equal(zipTierForScore(0), 'Easy')
  assert.equal(zipTierForScore(19.999), 'Easy')
  assert.equal(zipTierForScore(20), 'Medium')
  assert.equal(zipTierForScore(39.999), 'Medium')
  assert.equal(zipTierForScore(40), 'Hard')
  assert.equal(zipTierForScore(59.999), 'Hard')
  assert.equal(zipTierForScore(60), 'Extreme')
  assert.equal(zipTierForScore(79.999), 'Extreme')
  assert.equal(zipTierForScore(80), 'Genius')
  assert.equal(zipTierForScore(100), 'Genius')
})

test('a unique puzzle is RATED with every metric bounded', () => {
  let assessment
  let content
  for (const seed of ['z4.assess', 'z5.assess', 'z3.assess', 'z4.assess~1']) {
    content = generateZipPuzzle(seed).content
    assessment = assessZipContent(content)
    if (assessment.status === 'RATED') break
  }
  assert.ok(assessment)
  assert.ok(content)
  assert.equal(assessment.status, 'RATED')
  assert.equal(assessment.confirmed, true)
  assert.equal(assessment.metrics.validationStatus, 'RATED')
  assert.equal(assessment.uniqueSolution, true)
  assert.ok(assessment.score !== null && assessment.score >= 0 && assessment.score <= 100)
  assert.ok(assessment.finalLevel >= 1 && assessment.finalLevel <= 5)
  for (const value of [assessment.metrics.ambiguityScore, assessment.metrics.deductionScore,
    assessment.metrics.lookaheadScore, assessment.metrics.dependencyScore,
    assessment.metrics.misleadingPathsScore, assessment.metrics.searchSpaceComplexityScore,
    assessment.metrics.gridSizeScore, assessment.metrics.checkpointSparsityScore,
    assessment.metrics.checkpointSeparationScore]) {
    assert.ok(value >= 0 && value <= 100)
  }
  assert.ok(0.05 * assessment.metrics.searchSpaceComplexityScore <= 5.000001)
  assert.equal(assessment.metrics.humanLikeSolverCompleted, true)
  assert.ok(assessment.metrics.moves.length > 0)
})

test('the assessment is deterministic and invariant under rotation', () => {
  const content = generateZipPuzzle('z4.canonical').content
  const first = assessZipContent(content)
  const second = assessZipContent(rotate(content))
  assert.equal(first.status, 'RATED')
  assert.equal(second.status, 'RATED')
  assert.equal(first.score, second.score)
  assert.equal(first.finalLevel, second.finalLevel)
  assert.equal(first.tier, second.tier)
  assert.deepEqual(first.metrics.moves, second.metrics.moves)
})

test('zero, one and two solutions are distinguished', () => {
  const unique = generateZipPuzzle('z4.unique-check').content
  assert.equal(assessZipContent(unique).status, 'RATED')
  const open: ZipContent = { width: 4, height: 4, checkpoints: [0, 14], walls: [] }
  const nonUnique = assessZipContent(open)
  assert.equal(nonUnique.status, 'NON_UNIQUE')
  assert.equal(nonUnique.confirmed, false)
  assert.equal(nonUnique.score, null)
  // A 4x4 Hamiltonian path cannot run between two same-colour corners.
  const unsolvable: ZipContent = { width: 4, height: 4, checkpoints: [0, 15], walls: [] }
  assert.equal(assessZipContent(unsolvable).status, 'UNSOLVABLE')
})

test('an exhausted uniqueness budget is UNVERIFIED, never a difficulty claim', () => {
  const content = generateZipPuzzle('z4.unverified').content
  const assessment = assessZipContent(content, { ...zipDifficultyConfig, uniquenessBudget: 0 })
  assert.equal(assessment.status, 'UNVERIFIED')
  assert.equal(assessment.confirmed, false)
  assert.equal(assessment.score, null)
})

test('the grader rejects structurally invalid content', () => {
  const assessment = assessZipContent({ width: 5, height: 5, checkpoints: [0], walls: [] })
  assert.equal(assessment.status, 'INVALID')
  assert.equal(assessment.confirmed, false)
})

test('a forced Easy board is graded Easy', () => {
  const puzzle = generateZipForTier('Easy', 'difficulty-easy', { maxCandidates: 8 })
  assert.ok(puzzle, 'an Easy board should be generatable')
  assert.equal(puzzle.assessment.status, 'RATED')
  assert.equal(puzzle.assessment.finalLevel, 1)
  assert.equal(puzzle.assessment.tier, 'Easy')
})

test('the advanced deduction override can raise the final level above the base score', () => {
  const assessment = assessZipContent(generateZipPuzzle('z4.ov1').content)
  assert.equal(assessment.status, 'RATED')
  assert.ok(assessment.metrics.highestDeductionTier >= 4)
  assert.equal(assessment.overrideApplied, true)
  assert.ok(assessment.finalLevel >= assessment.metrics.highestDeductionTier)
  assert.ok(assessment.finalLevel >= assessment.baseLevel)
  assert.ok(assessment.finalLevel > assessment.baseLevel)
})

test('the rating version is recorded so future configurations stay comparable', () => {
  const assessment = assessZipContent(generateZipPuzzle('z4.version').content)
  assert.equal(assessment.ratingVersion, zipRatingVersion)
  assert.equal(assessment.metrics.ratingVersion, zipRatingVersion)
})

test('the exact solution count agrees with the RATED decision', () => {
  const content = generateZipPuzzle('z4.count').content
  const solved = zipCountSolutions(content, 2, 2_000_000)
  assert.equal(solved.solutions.length, 1)
  assert.equal(solved.complete, true)
  assert.equal(assessZipContent(content).status, 'RATED')
})


test('human-like solving agrees with the unique solution on small boards', () => {
  for (let index = 0; index < 10; index += 1) {
    const content = generateZipPuzzle('z2.sound-' + index).content
    const exact = zipCountSolutions(content, 2, 2_000_000)
    assert.equal(exact.solutions.length, 1)
    const human = solveHumanLike(buildZipGraph(content))
    if (human.status === 'RATED') assert.deepEqual(human.path, exact.solutions[0])
    else assert.ok(human.status === 'UNGRADED' || human.status === 'PROVISIONAL_EXPERT')
  }
})
