/**
 * Reproducible calibration run for the Nonogram difficulty engine.
 *
 * Usage: node --import tsx scripts/calibrate-nonograms.ts
 * Writes docs/nonogram-difficulty-calibration.md and prints a summary.
 */
import { writeFileSync } from 'node:fs'
import { quickNonogram } from '../packages/nonograms/src/contracts.js'
import { randomPuzzle } from '../packages/nonograms/src/puzzles.js'
import { createRandom, generatePuzzle } from '../packages/nonograms/src/difficulty/generate.js'
import { gradePuzzle, type DifficultyReport } from '../packages/nonograms/src/difficulty/grade.js'
import { solvePuzzle } from '../packages/nonograms/src/difficulty/solve.js'
import { difficultyLabels, type DifficultyLabel } from '../packages/nonograms/src/difficulty/config.js'

const sampleSize = 100
const legacySample = 60
const directSample = 60

function uuid(index: number) {
  return '00000000-0000-4000-8000-' + String(index).padStart(12, '0')
}
function p(values: number[], q: number) {
  if (!values.length) return 0
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!
}
function avg(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
}
function histogram(values: (string | number)[]) {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(String(value), (counts.get(String(value)) ?? 0) + 1)
  return Object.fromEntries([...counts.entries()].sort(([left], [right]) => left.localeCompare(right)))
}
// 1. The actual game path per difficulty.
const tierRuns: {
  tier: DifficultyLabel; ok: number; failures: number; sizes: Record<string, number>
  ms: number[]; scores: number[]; levels: Record<string, number>; tier4: number
  advanced: number; stalledSweeps: number
}[] = []
for (const tier of difficultyLabels) {
  const runs = { tier, ok: 0, failures: 0, sizes: {} as Record<string, number>, ms: [] as number[],
    scores: [] as number[], levels: {} as Record<string, number>, tier4: 0, advanced: 0, stalledSweeps: 0,
    metrics: { waves: [] as number[], advanced: [] as number[], bottleneck: [] as number[],
      initial: [] as number[], T: [] as number[], R: [] as number[], B: [] as number[],
      I: [] as number[], A: [] as number[], S: [] as number[] } }
  for (let index = 0; index < sampleSize; index++) {
    const started = Date.now()
    const level = await quickNonogram({ seed: uuid(1_000_000 + difficultyLabels.indexOf(tier) * 10_000 + index),
      difficulty: tier, version: 2 })
    runs.ms.push(Date.now() - started)
    if (!level) { runs.failures++; continue }
    runs.ok++
    const report = gradePuzzle(level.content)
    if (report.status !== 'rated' || report.difficultyLevel !== difficultyLabels.indexOf(tier) + 1)
      runs.failures++
    const size = level.content.rows.length
    runs.sizes[size] = (runs.sizes[size] ?? 0) + 1
    runs.scores.push(report.difficultyScore ?? 0)
    runs.levels[report.difficultyLevel ?? 'none'] = (runs.levels[report.difficultyLevel ?? 'none'] ?? 0) + 1
    if (report.maxTechniqueTier === 4) runs.tier4++
    if (report.advancedCells > 0) runs.advanced++
    if (report.horizontalFirstSweeps === null || report.verticalFirstSweeps === null) runs.stalledSweeps++
    runs.metrics.waves.push(report.productiveWaves)
    runs.metrics.advanced.push(report.advancedCells)
    runs.metrics.bottleneck.push(report.bottleneckWaves)
    runs.metrics.initial.push(report.initialSolvability)
    runs.metrics.T.push(report.normalized.techniqueComplexity)
    runs.metrics.R.push(report.normalized.dependencyDepth)
    runs.metrics.B.push(report.normalized.bottlenecks)
    runs.metrics.I.push(report.normalized.initialScarcity)
    runs.metrics.A.push(report.normalized.advancedFrequency)
    runs.metrics.S.push(report.normalized.gridSize)
  }
  tierRuns.push(runs)
}

// 2. Direct generation by size and target, including success within budget.
const profileSizes: Record<DifficultyLabel, number[]> = {
  Easy: [5], Medium: [10], Hard: [10, 15], Extreme: [15], Genius: [15],
}
const direct: { tier: DifficultyLabel; size: number; ok: number; failed: number; evals: number[]; ms: number[];
  scores: number[]; tier4: number; advanced: number }[] = []
for (const tier of difficultyLabels) {
  for (const size of profileSizes[tier]) {
    const row = { tier, size, ok: 0, failed: 0, evals: [] as number[], ms: [] as number[],
      scores: [] as number[], tier4: 0, advanced: 0 }
    for (let index = 0; index < directSample; index++) {
      const started = Date.now()
      const result = generatePuzzle({
        width: size, height: size, target: difficultyLabels.indexOf(tier) + 1 as 1 | 2 | 3 | 4 | 5,
        random: createRandom('calibration|' + tier + '|' + size + '|' + index),
      })
      row.ms.push(Date.now() - started)
      if (result.status === 'failed') { row.failed++; continue }
      row.ok++
      row.evals.push(result.evaluations)
      row.scores.push(result.report.difficultyScore ?? 0)
      if (result.report.maxTechniqueTier === 4) row.tier4++
      if (result.report.advancedCells > 0) row.advanced++
    }
    direct.push(row)
  }
}

// 3. Legacy v1 library, re-graded.
const legacyMatrix: Record<string, Record<string, number>> = {}
const legacyTotals: Record<string, number> = {}
for (const size of [5, 10, 15]) {
  for (const difficulty of ['Easy', 'Medium', 'Hard']) {
    const old = size + ' ' + difficulty
    legacyMatrix[old] = {}
    for (let index = 0; index < legacySample; index++) {
      const puzzle = randomPuzzle({ size: size as 5 | 10 | 15, difficulty },
        createRandom('legacy|' + size + '|' + difficulty + '|' + index))
      if (!puzzle) continue
      const report = gradePuzzle(puzzle)
      const key = report.difficultyLabel ?? report.status
      legacyMatrix[old]![key] = (legacyMatrix[old]![key] ?? 0) + 1
      legacyTotals[key] = (legacyTotals[key] ?? 0) + 1
    }
  }
}

// 4. Reproducible Genius samples.
const geniusSeeds: { seed: string; size: number; report: DifficultyReport }[] = []
for (let index = 0; index < sampleSize && geniusSeeds.length < 3; index++) {
  const seed = uuid(1_000_000 + 4 * 10_000 + index)
  const level = await quickNonogram({ seed, difficulty: 'Genius', version: 2 })
  if (!level) continue
  const report = gradePuzzle(level.content)
  if (report.difficultyLevel === 5) geniusSeeds.push({ seed, size: level.content.rows.length, report })
}
const fixture = await quickNonogram({
  seed: '33333333-3333-4333-8333-333333333333', difficulty: 'Genius', version: 2,
})
if (fixture) geniusSeeds.unshift({ seed: '33333333-3333-4333-8333-333333333333', size: 15, report: gradePuzzle(fixture.content) })

// 5. Grading benchmark.
const benchmarks = [5, 10, 15].map(size => {
  const times: number[] = []
  for (let index = 0; index < 40; index++) {
    const generated = generatePuzzle({ width: size, height: size, target: 3, random: createRandom('bench|' + size + '|' + index) })
    if (generated.status !== 'generated') continue
    const started = Date.now()
    gradePuzzle(generated.content)
    times.push(Date.now() - started)
  }
  return { size, avg: avg(times), p90: p(times, 0.9) }
})

const format = (value: number, digits = 1) => value.toFixed(digits)
const lines: string[] = []
lines.push('# Nonogram difficulty calibration', '')
lines.push('Generated by `node --import tsx scripts/calibrate-nonograms.ts`.')
lines.push('Difficulty levels: Easy, Medium, Hard, Extreme, Genius (1-5).')
lines.push('Scope: Classic monochrome Nonograms. Color Quick Play uses the separate Color generator and is not rated by this engine.', '')
lines.push('## Difficulty generation through the game path', '')
lines.push('| Difficulty | Success | Sizes chosen | Avg ms | p50 score | p90 score | Level spread | Tier-4 | Advanced cells | Stalled sweeps |')
lines.push('|---|---:|---|---:|---:|---:|---|---:|---:|---:|')
for (const run of tierRuns) {
  lines.push('| ' + run.tier + ' | ' + run.ok + '/' + sampleSize + ' | ' +
    Object.entries(run.sizes).map(([size, count]) => size + '×' + size + ' (' + count + ')').join(', ') + ' | ' +
    format(avg(run.ms)) + ' | ' + format(p(run.scores, 0.5)) + ' | ' + format(p(run.scores, 0.9)) + ' | ' +
    JSON.stringify(run.levels) + ' | ' + run.tier4 + ' | ' + run.advanced + ' | ' + run.stalledSweeps + ' |')
}
lines.push('', '## Metric medians by difficulty (game path)', '')
lines.push('| Difficulty | Waves | Advanced cells | Bottleneck waves | Initial solvability | T | R | B | I | A | S |')
lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|')
for (const run of tierRuns) {
  lines.push('| ' + run.tier + ' | ' + format(p(run.metrics.waves, 0.5), 0) + ' | ' +
    format(p(run.metrics.advanced, 0.5), 0) + ' | ' + format(p(run.metrics.bottleneck, 0.5), 0) + ' | ' +
    format(p(run.metrics.initial, 0.5), 2) + ' | ' + format(p(run.metrics.T, 0.5), 2) + ' | ' +
    format(p(run.metrics.R, 0.5), 2) + ' | ' + format(p(run.metrics.B, 0.5), 2) + ' | ' +
    format(p(run.metrics.I, 0.5), 2) + ' | ' + format(p(run.metrics.A, 0.5), 2) + ' | ' +
    format(p(run.metrics.S, 0.5), 2) + ' |')
}
lines.push('', '## Direct generation by grid size and target', '')
lines.push('| Target | Size | Success | Avg evaluations | Avg ms | Tier-4 share | Advanced-cell share | p50 score | p90 score |')
lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|')
for (const row of direct) {
  lines.push('| ' + row.tier + ' | ' + row.size + '×' + row.size + ' | ' + row.ok + '/' + directSample + ' | ' +
    format(avg(row.evals)) + ' | ' + format(avg(row.ms)) + ' | ' + row.tier4 + '/' + row.ok + ' | ' +
    row.advanced + '/' + row.ok + ' | ' + format(p(row.scores, 0.5)) + ' | ' + format(p(row.scores, 0.9)) + ' |')
}
lines.push('', '## Re-classification of the legacy v1 library', '')
lines.push('| Legacy size / difficulty | New levels |')
lines.push('|---|---|')
for (const [old, counts] of Object.entries(legacyMatrix)) lines.push('| ' + old + ' | ' + JSON.stringify(counts) + ' |')
lines.push('', 'Totals: ' + JSON.stringify(legacyTotals), '')
lines.push('## Reproducible Genius samples', '')
lines.push('| Seed | Size | Score | Tier | Waves | Advanced cells | Bottlenecks | Initial solvability | Sweeps |')
lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|')
for (const sample of geniusSeeds) {
  const report = sample.report
  lines.push('| `' + sample.seed + '` | ' + sample.size + '×' + sample.size + ' | ' +
    format(report.difficultyScore ?? 0) + ' | ' + report.maxTechniqueTier + ' | ' + report.productiveWaves + ' | ' +
    report.advancedCells + ' | ' + report.bottleneckWaves + ' | ' + format(report.initialSolvability, 2) + ' | ' +
    report.horizontalFirstSweeps + ' |')
}
const first = geniusSeeds[0]?.report
if (first) {
  lines.push('', 'Full first Genius grading report (components and statuses):', '')
  lines.push('```json', JSON.stringify(first, null, 2), '```')
  lines.push('', 'First Genius picture:', '')
  const firstSeed = geniusSeeds[0]!.seed
  const firstLevel = await quickNonogram({ seed: firstSeed, difficulty: 'Genius', version: 2 })
  if (firstLevel) {
    const solution = solvePuzzle(firstLevel.content).solution
    const width = firstLevel.content.columns.length
    const height = firstLevel.content.rows.length
    lines.push('```')
    for (let row = 0; row < height; row++)
      lines.push(Array.from({ length: width }, (_, column) => solution[row * width + column] === 1 ? '#' : '.').join(''))
    lines.push('```')
  }
}
lines.push('', '## Grading benchmark', '')
lines.push('| Grid | Avg grade ms | p90 grade ms |')
lines.push('|---|---:|---:|')
for (const row of benchmarks) lines.push('| ' + row.size + '×' + row.size + ' | ' + format(row.avg) + ' | ' + format(row.p90) + ' |')
lines.push('', '## Notes', '')
lines.push('- Scores are not rounded before classification.')
lines.push('- `difficultyLevel = max(baseDifficulty, maxTechniqueTier)` when the technique floor is enabled.')
lines.push('- Tier 5 (bounded contradiction) is disabled; `requiresMultiLineReasoning` is false in every accepted puzzle.')
lines.push('- Legacy v1 Classic levels keep their seed/save labels, but the server startup migration re-grades completed results onto the measured tier boards. This table shows what the new grader measures.')
lines.push('- Generation uses deterministic operation budgets. No wall-clock value influences acceptance.')
const markdown = lines.join('\n') + '\n'
writeFileSync('docs/nonogram-difficulty-calibration.md', markdown)
console.log(markdown)
