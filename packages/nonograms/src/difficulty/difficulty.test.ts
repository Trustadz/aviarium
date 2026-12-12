import assert from 'node:assert/strict'
import test from 'node:test'
import { clues, fromPicture, isColorPuzzle, randomPuzzle, starterPack, type Cell, type Puzzle } from '../puzzles.js'
import { analyzeLine, EMPTY, FILLED, UNKNOWN } from './line.js'
import { deduceLine } from './techniques.js'
import { solvePuzzle } from './solve.js'
import { baseDifficultyForScore, gradePuzzle, normalizeComponents, verifyUniqueness } from './grade.js'
import { defaultDifficultyConfig } from './config.js'
import { createRandom, generatePuzzle } from './generate.js'
import { difficultyLabels } from './config.js'
import { nonogramBoardKey, parseNonogramBoard } from '../leaderboards.js'
import { quickNonogram } from '../contracts.js'
import { sha256 } from '../../../game-sdk/src/sha256.js'

function bruteLine(clues: readonly number[], cells: readonly Cell[]) {
  const length = cells.length
  const placements: number[][] = []
  const runs: number[] = []
  function place(index: number, start: number) {
    if (index === clues.length) { placements.push(runs.slice()); return }
    const run = clues[index]!
    let remaining = -1
    for (let next = index; next < clues.length; next++) remaining += clues[next]! + 1
    for (let at = start; at <= length - remaining; at++) { runs[index] = at; place(index + 1, at + run + 1) }
  }
  if (clues.length === 1 && clues[0] === 0) placements.push([])
  else place(0, 0)
  const valid = placements.filter(starts => {
    const filled = new Array<boolean>(length).fill(false)
    starts.forEach((start, index) => {
      for (let cell = start; cell < start + clues[index]!; cell++) filled[cell] = true
    })
    return cells.every((value, cell) => value === UNKNOWN || (value === FILLED) === filled[cell])
  })
  if (!valid.length) return undefined
  const counts = new Array<number>(length).fill(0)
  const minStart = new Array<number>(clues.length).fill(Infinity)
  const maxStart = new Array<number>(clues.length).fill(-Infinity)
  for (const starts of valid) {
    const filled = new Array<boolean>(length).fill(false)
    starts.forEach((start, index) => {
      minStart[index] = Math.min(minStart[index]!, start)
      maxStart[index] = Math.max(maxStart[index]!, start)
      for (let cell = start; cell < start + clues[index]!; cell++) filled[cell] = true
    })
    for (let cell = 0; cell < length; cell++) if (filled[cell]) counts[cell]!++
  }
  return {
    forcedFilled: counts.map(count => count === valid.length),
    forcedEmpty: counts.map(count => count === 0),
    minStart, maxStart,
  }
}

test('the line solver matches exhaustive enumeration', () => {
  const random = createRandom('line-property')
  for (let trial = 0; trial < 250; trial++) {
    const length = 1 + Math.floor(random() * 10)
    const parts = 1 + Math.floor(random() * Math.max(1, Math.ceil(length / 2)))
    let remaining = length - (parts - 1)
    if (remaining < parts) continue
    const lineClues: number[] = []
    for (let part = 0; part < parts; part++) {
      const run = 1 + Math.floor(random() * Math.min(remaining - (parts - part - 1), 5))
      lineClues.push(run)
      remaining -= run
    }
    const cells = Array.from({ length }, () => Math.floor(random() * 3) as Cell)
    const expected = bruteLine(lineClues, cells)
    const actual = analyzeLine(lineClues, cells)
    assert.equal(actual.valid, Boolean(expected), JSON.stringify({ lineClues, cells }))
    if (!expected) continue
    assert.deepEqual(actual.forcedFilled, expected.forcedFilled, JSON.stringify({ lineClues, cells }))
    assert.deepEqual(actual.forcedEmpty, expected.forcedEmpty, JSON.stringify({ lineClues, cells }))
    assert.deepEqual(actual.minStart, expected.minStart, JSON.stringify({ lineClues, cells }))
    assert.deepEqual(actual.maxStart, expected.maxStart, JSON.stringify({ lineClues, cells }))
  }
})

test('per-block overlap is weaker than complete consensus (regression)', () => {
  // Line 8, clues [2,2], ????1x??. The two configurations are 00011011 and
  // 11011000. Cell 3 and 4 are filled in both, but each configuration places a
  // different block over them, so per-block ranges find no forced filled cell.
  const cells: Cell[] = [UNKNOWN, UNKNOWN, UNKNOWN, UNKNOWN, FILLED, EMPTY, UNKNOWN, UNKNOWN]
  const analysis = analyzeLine([2, 2], cells)
  assert.equal(analysis.valid, true)
  assert.deepEqual(analysis.forcedFilled, [false, false, false, true, true, false, false, false])
  assert.deepEqual(analysis.minStart, [0, 3])
  assert.deepEqual(analysis.maxStart, [3, 6])
  const tier3 = deduceLine(3, [2, 2], cells, analysis)
  const tier4 = deduceLine(4, [2, 2], cells, analysis)
  assert.equal(tier3.some(deduction => deduction.index === 3 && deduction.value === 1), false)
  assert.equal(tier4.some(deduction => deduction.index === 3 && deduction.value === 1), true)
})

test('immediate techniques solve exact fits and complete lines', () => {
  const cells = Array<Cell>(10).fill(UNKNOWN)
  const exact = deduceLine(1, [4, 5], cells, analyzeLine([4, 5], cells))
  assert.deepEqual(exact, [
    { index: 0, value: 1 }, { index: 1, value: 1 }, { index: 2, value: 1 }, { index: 3, value: 1 },
    { index: 4, value: 2 },
    { index: 5, value: 1 }, { index: 6, value: 1 }, { index: 7, value: 1 }, { index: 8, value: 1 }, { index: 9, value: 1 },
  ])
  const full = deduceLine(1, [10], cells, analyzeLine([10], cells))
  assert.deepEqual(full, Array.from({ length: 10 }, (_, index) => ({ index, value: 1 as const })))
  const empty = deduceLine(1, [0], cells, analyzeLine([0], cells))
  assert.deepEqual(empty, Array.from({ length: 10 }, (_, index) => ({ index, value: 2 as const })))
})

test('basic overlap fills the shared middle of a 7 in 10', () => {
  const cells = Array<Cell>(10).fill(UNKNOWN)
  const deductions = deduceLine(2, [7], cells, analyzeLine([7], cells))
  assert.deepEqual(deductions, [
    { index: 3, value: 1 }, { index: 4, value: 1 }, { index: 5, value: 1 }, { index: 6, value: 1 },
  ])
})

test('uniqueness distinguishes zero, one and two solutions', () => {
  const ambiguous: Puzzle = { rows: [[1], [1]], columns: [[1], [1]] }
  assert.equal(verifyUniqueness(ambiguous).status, 'ambiguous')
  const invalid: Puzzle = { rows: [[2], [0]], columns: [[2], [0]] }
  assert.equal(verifyUniqueness(invalid).status, 'invalid')
  const unique = fromPicture(['..#..', '..#..', '#####', '..#..', '..#..'])
  assert.equal(verifyUniqueness(unique).status, 'unique')
})

test('grading rejects unsupported puzzles and never assigns level 5', () => {
  const ambiguous = gradePuzzle({ rows: [[1], [1]], columns: [[1], [1]] })
  assert.equal(ambiguous.status, 'stalled')
  assert.equal(ambiguous.difficultyLevel, null)
  assert.equal(ambiguous.validationStatus, 'ambiguous')
  const invalid = gradePuzzle({ rows: [[2], [0]], columns: [[2], [0]] })
  assert.equal(invalid.status, 'invalid')
  assert.equal(invalid.difficultyLevel, null)
})

test('trivial grids receive level 1 regardless of size', () => {
  for (const picture of [
    ['#####', '#####', '#####', '#####', '#####'],
    ['.....', '.....', '.....', '.....', '.....'],
    Array.from({ length: 15 }, () => '#'.repeat(15)),
    Array.from({ length: 15 }, () => '.'.repeat(15)),
  ]) {
    const report = gradePuzzle(fromPicture(picture))
    assert.equal(report.status, 'rated')
    assert.equal(report.difficultyLevel, 1)
    assert.ok(report.difficultyScore! >= 0 && report.difficultyScore! <= 100)
  }
  for (const value of [0, 10, 19.999, 20, 39.999, 40, 59.999, 60, 79.999, 80, 100])
    assert.ok(baseDifficultyForScore(value) >= 1 && baseDifficultyForScore(value) <= 5)
  const boundaries: [number, number][] = [[0, 1], [19.999, 1], [20, 2], [39.999, 2], [40, 3], [59.999, 3], [60, 4], [79.999, 4], [80, 5], [100, 5]]
  for (const [score, level] of boundaries) assert.equal(baseDifficultyForScore(score), level, String(score))
})

test('grading is deterministic and rotation-symmetric', () => {
  const generated = generatePuzzle({
    width: 10, height: 10, target: 3, random: createRandom('rotation'),
  })
  assert.equal(generated.status, 'generated')
  if (generated.status !== 'generated') return
  const first = gradePuzzle(generated.content)
  const second = gradePuzzle(generated.content)
  assert.deepEqual(first, second)
  const transposed: Puzzle = { rows: generated.content.columns, columns: generated.content.rows }
  const rotated = gradePuzzle(transposed)
  assert.equal(rotated.maxTechniqueTier, first.maxTechniqueTier)
  assert.equal(rotated.productiveWaves, first.productiveWaves)
  assert.equal(rotated.initialForcedCells, first.initialForcedCells)
  assert.equal(rotated.bottleneckWaves, first.bottleneckWaves)
  assert.ok(Math.abs(rotated.difficultyScore! - first.difficultyScore!) < 1e-9)
  assert.deepEqual(rotated.cellsSolvedByTier, first.cellsSolvedByTier)
  assert.deepEqual(rotated.normalized, first.normalized)
  assert.equal(rotated.horizontalFirstSweeps, first.verticalFirstSweeps)
  assert.equal(rotated.verticalFirstSweeps, first.horizontalFirstSweeps)
})

test('every accepted puzzle is solved by permitted techniques and metrics add up', () => {
  for (const { puzzle } of starterPack.puzzles) {
    const report = gradePuzzle(puzzle)
    assert.equal(report.status, 'rated')
    assert.equal(report.isUnique, true)
    assert.ok(report.maxTechniqueTier >= 1 && report.maxTechniqueTier <= 4)
    assert.equal(report.cellsSolvedByTier.reduce((sum, value) => sum + value, 0), report.totalCells)
    assert.notEqual(report.horizontalFirstSweeps, null)
    assert.notEqual(report.verticalFirstSweeps, null)
    assert.equal(report.requiresMultiLineReasoning, false)
  }
})

test('a small difficult board can outrank a large easy board', () => {
  const small = generatePuzzle({ width: 10, height: 10, target: 4, random: createRandom('small-hard') })
  assert.equal(small.status, 'generated')
  if (small.status !== 'generated') return
  const largeEasy = gradePuzzle(fromPicture(Array.from({ length: 15 }, () => '#'.repeat(15))))
  const smallHard = gradePuzzle(small.content)
  assert.equal(largeEasy.difficultyLevel, 1)
  assert.ok(smallHard.difficultyLevel! > largeEasy.difficultyLevel!)
})

test('the generator only accepts the requested measured difficulty', () => {
  for (const target of [1, 2, 3, 4, 5] as const) {
    const random = createRandom('generator-' + target)
    const result = generatePuzzle({ width: target <= 2 ? (target === 1 ? 5 : 10) : 10, height: target <= 2 ? (target === 1 ? 5 : 10) : 10, target, random })
    assert.equal(result.status, 'generated', 'target ' + target)
    if (result.status !== 'generated') continue
    assert.equal(result.report.status, 'rated')
    assert.equal(result.report.difficultyLevel, target)
    assert.equal(result.report.isUnique, true)
    assert.equal(result.report.requiresMultiLineReasoning, false)
    assert.equal(Number.isInteger(result.report.difficultyLevel), true)
    assert.ok(result.report.difficultyScore! >= 0 && result.report.difficultyScore! <= 100)
    const regraded = gradePuzzle(result.content)
    assert.equal(regraded.difficultyLevel, target)
  }
})

test('generation is deterministic for a seed and fails explicitly at budget', () => {
  const first = generatePuzzle({ width: 5, height: 5, target: 1, random: createRandom('same-seed') })
  const second = generatePuzzle({ width: 5, height: 5, target: 1, random: createRandom('same-seed') })
  assert.equal(first.status, 'generated')
  assert.equal(second.status, 'generated')
  if (first.status === 'generated' && second.status === 'generated')
    assert.deepEqual(first.picture, second.picture)
  const failed = generatePuzzle({ width: 5, height: 5, target: 5, random: createRandom('no-budget'),
    constraints: { maxEvaluations: 0 } })
  assert.equal(failed.status, 'failed')
  assert.equal(failed.reason, 'budget')
})

test('legacy v1 quick descriptors reproduce the frozen generator exactly', async () => {
  const seed = '11111111-1111-4111-8111-111111111111'
  const descriptor = { seed, size: 10 as const, difficulty: 'Medium' as const, variation: 'classic' as const, version: 1 as const }
  const level = await quickNonogram(descriptor)
  assert.ok(level)
  const key = JSON.stringify([1, seed, descriptor.size, descriptor.difficulty])
  const bytes = await sha256(new TextEncoder().encode(key))
  let state = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0)
  const legacyRandom = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
  assert.deepEqual(level.content, randomPuzzle({ size: descriptor.size, difficulty: descriptor.difficulty }, legacyRandom))
  assert.equal(level.generatorVersion, 1)
})

test('v2 quick descriptors are deterministic and meet the requested tier', async () => {
  const seed = '22222222-2222-4222-8222-222222222222'
  for (const difficulty of difficultyLabels) {
    const first = await quickNonogram({ seed, difficulty, version: 2 })
    const second = await quickNonogram({ seed, difficulty, version: 2 })
    assert.ok(first)
    assert.ok(second)
    assert.deepEqual(first.content, second.content)
    assert.equal(first.difficulty, difficulty)
    assert.equal(first.generatorVersion, 2)
    assert.equal(isColorPuzzle(first.content), false)
    const report = gradePuzzle(first.content as Puzzle)
    assert.equal(report.difficultyLevel, difficultyLabels.indexOf(difficulty) + 1)
  }
})

test('leaderboard keys separate tier boards from frozen legacy boards', () => {
  const puzzle = fromPicture(['..#..', '..#..', '#####', '..#..', '..#..'])
  assert.deepEqual(nonogramBoardKey({ id: 'x', revision: 1, source: 'Generated', difficulty: 'Medium', content: puzzle }),
    { key: 'quick:medium', kind: 'quick', meta: { difficulty: 'Medium' } })
  assert.deepEqual(nonogramBoardKey({ id: 'x', revision: 1, source: 'Generated', difficulty: 'Medium', content: puzzle, generatorVersion: 1 }),
    { key: 'quick:5:Medium', kind: 'quick', meta: { size: 5, difficulty: 'Medium' } })
  assert.deepEqual(parseNonogramBoard('quick:genius'), { key: 'quick:genius', kind: 'quick', meta: { difficulty: 'Genius' } })
  assert.deepEqual(parseNonogramBoard('quick:10:Hard'), { key: 'quick:10:Hard', kind: 'quick', meta: { size: 10, difficulty: 'Hard' } })
  assert.equal(parseNonogramBoard('quick:7:Hard'), undefined)
  assert.equal(parseNonogramBoard('quick:10:Extreme'), undefined)
})

test('solver metrics expose the research fields', () => {
  const seeded = generatePuzzle({ width: 10, height: 10, target: 3, random: createRandom('metrics') })
  assert.equal(seeded.status, 'generated')
  if (seeded.status !== 'generated') return
  const report = gradePuzzle(seeded.content)
  assert.equal(typeof report.maxTechniqueTier, 'number')
  assert.equal(report.cellsSolvedByTier.length, 6)
  assert.equal(typeof report.productiveWaves, 'number')
  assert.equal(typeof report.horizontalFirstSweeps, 'number')
  assert.equal(typeof report.verticalFirstSweeps, 'number')
  assert.equal(typeof report.initialForcedCells, 'number')
  assert.equal(typeof report.initialSolvability, 'number')
  assert.equal(typeof report.bottleneckWaves, 'number')
  assert.equal(typeof report.advancedCells, 'number')
  assert.equal(typeof report.normalized.techniqueComplexity, 'number')
  assert.equal(typeof report.qualityDiagnostics.fillDensity, 'number')
  assert.equal(report.gradingAlgorithmVersion, 1)
  assert.equal(report.gridArea, report.totalCells)
  assert.ok(report.filledCellCount > 0 && report.filledCellCount <= report.totalCells)
})

test('reproducible Genius and Extreme seeds solve without tier 5', async () => {
  const genius = await quickNonogram({
    seed: '33333333-3333-4333-8333-333333333333', difficulty: 'Genius', version: 2,
  })
  assert.ok(genius)
  assert.equal(genius.content.rows.length, 15)
  assert.equal(isColorPuzzle(genius.content), false)
  const geniusReport = gradePuzzle(genius.content as Puzzle)
  assert.equal(geniusReport.difficultyLevel, 5)
  assert.equal(geniusReport.difficultyLabel, 'Genius')
  assert.equal(geniusReport.maxTechniqueTier, 4)
  assert.ok(geniusReport.advancedCells > 0)
  assert.equal(geniusReport.requiresMultiLineReasoning, false)
  assert.equal(geniusReport.validationStatus, 'unique')
  assert.equal(verifyUniqueness(genius.content as Puzzle).status, 'unique')
  assert.notEqual(geniusReport.horizontalFirstSweeps, null)
  assert.ok(geniusReport.difficultyScore! >= 80)

  const extreme = await quickNonogram({
    seed: '33333333-3333-4333-8333-333333333333', difficulty: 'Extreme', version: 2,
  })
  assert.ok(extreme)
  assert.equal(isColorPuzzle(extreme.content), false)
  const extremeReport = gradePuzzle(extreme.content as Puzzle)
  assert.equal(extremeReport.difficultyLevel, 4)
  assert.ok(extremeReport.difficultyScore! >= 60 && extremeReport.difficultyScore! < 80)
})

test('an exhausted uniqueness budget never produces a difficulty level', () => {
  const ambiguous: Puzzle = { rows: [[1], [1]], columns: [[1], [1]] }
  assert.equal(verifyUniqueness(ambiguous, 1).status, 'unverified')
  const report = gradePuzzle(ambiguous, { uniquenessBudget: 1 })
  assert.equal(report.status, 'stalled')
  assert.equal(report.validationStatus, 'unverified')
  assert.equal(report.difficultyLevel, null)
})


test('technique and grid-size normalization use the corrected ranges', () => {
  const metrics = { productiveWaves: 1, bottleneckWaves: 0, eligibleProductiveWaves: 0,
    advancedCells: 0, initialUnknownCells: 100 }
  const at = (tier: number, area: number) =>
    normalizeComponents({ ...metrics, maxTechniqueTier: tier }, area, 1, defaultDifficultyConfig)
  assert.equal(at(1, 25).techniqueComplexity, 0)
  assert.equal(at(2, 25).techniqueComplexity, 1 / 3)
  assert.equal(at(3, 25).techniqueComplexity, 2 / 3)
  assert.equal(at(4, 25).techniqueComplexity, 1)
  assert.equal(at(1, 25).gridSize, 0)
  assert.equal(at(1, 100).gridSize, 0.375)
  assert.equal(at(1, 225).gridSize, 1)
})

test('the grader accepts rectangular boards independently of the game board sizes', () => {
  const puzzle: Puzzle = {
    rows: [[5], [0], [5]],
    columns: Array.from({ length: 5 }, () => [1, 1]),
  }
  const report = gradePuzzle(puzzle)
  assert.equal(report.status, 'rated')
  assert.equal(report.width, 5)
  assert.equal(report.height, 3)
  assert.equal(report.difficultyLevel, 1)
})


test('an intended solution is validation only, never a deduction source', () => {
  const puzzle = fromPicture(['..#..', '..#..', '#####', '..#..', '..#..'])
  const wrong = Array<Cell>(25).fill(0)
  const report = gradePuzzle(puzzle, { intendedSolution: wrong })
  assert.equal(report.status, 'solution_mismatch')
  assert.equal(report.difficultyLevel, null)
})
