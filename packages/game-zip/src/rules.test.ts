import assert from 'node:assert/strict'
import test from 'node:test'
import {
  generateZipContent, generateZipPuzzle, normalizeZipCheckpoints, parseZipContent, rateZipContent,
  zipBruteForceRating, zipCheckpointsTouch,
  zipCellCount, zipContentIssue, zipPathComplete, zipPathIssue, zipPlayableCells, zipSolve, zipStep,
  zipMobileMaxHeight, zipMobileMaxWidth, zipTemplates, zipTierForScore, zipTiers, type ZipContent,
} from './rules.js'
import { createZipAttempt, quickZip, validateZipAttempt, zipSaveSchema } from './contracts.js'

function generated(seed = 'seed') {
  return generateZipPuzzle(seed)
}

test('every shape template is a connected board with a full Hamiltonian route', () => {
  for (const template of zipTemplates) {
    assert.ok(template.width <= zipMobileMaxWidth, template.id + ' width')
    assert.ok(template.height <= zipMobileMaxHeight, template.id + ' height')
    assert.equal(new Set(template.cells).size, template.cells.length, template.id)
    assert.equal(new Set(template.path).size, template.path.length, template.id)
    assert.equal(template.path.length, template.cells.length, template.id)
    const content: ZipContent = {
      width: template.width, height: template.height, cells: template.cells, shape: template.shape,
      checkpoints: [template.path[0]!, template.path.at(-1)!], walls: [],
    }
    assert.equal(zipContentIssue(content), undefined, template.id)
    assert.equal(zipPathIssue(content, template.path, true), undefined, template.id)
  }
})

test('the templates include squares, rectangles, diamonds, octagons and L shapes', () => {
  const shapes = new Set(zipTemplates.map(template => template.shape))
  assert.deepEqual([...shapes].sort(), ['diamond', 'ell', 'holes', 'octagon', 'rectangle', 'square'])
  assert.ok(zipTemplates.some(template => template.width === 8 && template.height === 4))
  assert.ok(zipTemplates.some(template => template.shape === 'octagon' && template.width === 8 && template.height === 10 && template.cells.length === 76))
  assert.ok(zipTemplates.some(template => template.shape === 'ell'))
  assert.ok(zipTemplates.some(template => template.shape === 'holes' && template.width === 8 && template.height === 10))
})

test('adjacent interior checkpoints are removed unless a wall separates them', () => {
  const content: ZipContent = {
    width: 4, height: 4, checkpoints: [0, 1, 6, 15], walls: [], shape: 'square',
  }
  assert.deepEqual(normalizeZipCheckpoints(content).checkpoints, [0, 6, 15])
  assert.deepEqual(normalizeZipCheckpoints({ ...content, walls: ['0-1'] }).checkpoints, [0, 1, 6, 15])
  assert.equal(zipCheckpointsTouch(content, 0, 1), true)
  assert.equal(zipCheckpointsTouch({ ...content, walls: ['0-1'] }, 0, 1), false)
})

test('generated interior checkpoints never touch without a wall', () => {
  for (let index = 0; index < 80; index += 1) {
    const content = generateZipContent('spaced-checkpoints-' + index)
    for (let first = 1; first + 1 < content.checkpoints.length; first += 1) {
      for (let second = first + 1; second < content.checkpoints.length; second += 1) {
        assert.equal(zipCheckpointsTouch(content, content.checkpoints[first]!, content.checkpoints[second]!),
          false, `${content.checkpoints[first]}-${content.checkpoints[second]}`)
      }
    }
  }
})

test('fewer checkpoints make the same road rate harder', () => {
  const puzzle = generateZipPuzzle('hint-scarcity')
  const route = puzzle.solution
  const sparse: ZipContent = { ...puzzle.content, checkpoints: [route[0]!, route.at(-1)!] }
  const many: ZipContent = {
    ...puzzle.content,
    checkpoints: [0, .2, .4, .6, .8, 1].map(fraction => route[Math.floor((route.length - 1) * fraction)]!),
  }
  assert.ok(rateZipContent(sparse, route).score > rateZipContent(many, route).score)
})

test('generation is deterministic and different seeds vary the board', () => {
  const first = generateZipContent('reproduce')
  const second = generateZipContent('reproduce')
  assert.deepEqual(first, second)
  assert.notDeepEqual(first, generateZipContent('different'))
})

test('every generated board has a verified proof, a valid rating and a varied shape', () => {
  const shapes = new Set<string>()
  const tiers = new Set<string>()
  for (let index = 0; index < 60; index += 1) {
    const puzzle = generated('generated-' + index)
    const expected = zipCellCount(puzzle.content)
    assert.ok(puzzle.content.width <= zipMobileMaxWidth)
    assert.ok(puzzle.content.height <= zipMobileMaxHeight)
    assert.ok(expected <= zipMobileMaxWidth * zipMobileMaxHeight)
    assert.equal(zipPathIssue(puzzle.content, puzzle.solution, true), undefined)
    assert.equal(zipPathComplete(puzzle.content, puzzle.solution), true)
    assert.equal(new Set(puzzle.solution).size, expected)
    assert.equal(puzzle.solution.length, expected)
    assert.equal(puzzle.solution[0], puzzle.content.checkpoints[0])
    assert.equal(puzzle.solution.at(-1), puzzle.content.checkpoints.at(-1))
    assert.equal(zipPlayableCells(puzzle.content).length, expected)
    assert.ok(zipTiers.includes(puzzle.rating.tier))
    assert.equal(puzzle.rating.metrics.cells, expected)
    shapes.add(puzzle.content.shape!)
    tiers.add(puzzle.rating.tier)
  }
  assert.ok(shapes.size >= 3, 'generated boards should vary shape: ' + [...shapes].join(','))
  assert.ok(tiers.size >= 3, 'generated boards should span measured tiers: ' + [...tiers].join(','))
})

test('the rating bands cover the five reported tiers', () => {
  assert.equal(zipTierForScore(0), 'Easy')
  assert.equal(zipTierForScore(39), 'Easy')
  assert.equal(zipTierForScore(40), 'Medium')
  assert.equal(zipTierForScore(59), 'Medium')
  assert.equal(zipTierForScore(60), 'Hard')
  assert.equal(zipTierForScore(84), 'Hard')
  assert.equal(zipTierForScore(85), 'Extreme')
  assert.equal(zipTierForScore(109), 'Extreme')
  assert.equal(zipTierForScore(110), 'Genius')
})

test('the fast rating agrees with brute force on a small board', () => {
  const content: ZipContent = {
    width: 4, height: 4, checkpoints: [0, 14], walls: [],
  }
  const brute = zipBruteForceRating(content)
  assert.ok(brute)
  const fast = rateZipContent(content)
  assert.ok(fast.score <= brute.score + 1, `fast ${fast.score} vs brute ${brute.score}`)
})

test('the proof path can be used as a completed save, and invalid paths are rejected', () => {
  const puzzle = generated('save-check')
  const level = quickZip('save-check', puzzle.rating.tier)
  const save = {
    ...createZipAttempt(level),
    path: puzzle.solution,
    elapsedMs: 90_000,
    completed: true,
    completedAt: 90_000,
  }
  assert.equal(save.path.length, zipCellCount(puzzle.content))
  assert.doesNotThrow(() => validateZipAttempt(save, level))
  assert.throws(() => validateZipAttempt({ ...save, path: puzzle.solution.slice(0, -1) }, level), /zip_path_incomplete/)
  assert.throws(() => validateZipAttempt({ ...save, path: [puzzle.solution[0], puzzle.solution[0]] }, level), /zip_path_repeat/)
})

test('a path cannot enter a void cell or skip playable cells', () => {
  const puzzle = generated('void-check')
  const content = puzzle.content
  if (!content.cells || content.cells.length === content.width * content.height) return
  const voidCell = Array.from({ length: content.width * content.height }, (_, index) => index)
    .find(cell => !new Set(content.cells).has(cell))!
  assert.equal(zipPathIssue(content, [content.checkpoints[0]!, voidCell], false), 'zip_path_cell')
  assert.equal(zipPathIssue(content, puzzle.solution.slice(0, -1), true), 'zip_path_incomplete')
})

test('a prefix is valid and one shared step handles extend and truncate', () => {
  const puzzle = generated('step-check')
  const prefix = puzzle.solution.slice(0, 12)
  assert.equal(zipPathIssue(puzzle.content, prefix, false), undefined)
  const next = puzzle.solution[12]!
  assert.deepEqual(zipStep(puzzle.content, prefix, next).path, puzzle.solution.slice(0, 13))
  assert.equal(zipStep(puzzle.content, puzzle.solution, puzzle.solution[4]!).truncated, true)
  assert.equal(zipStep(puzzle.content, [], puzzle.content.checkpoints[0]!).path.length, 1)
})

test('one shared step rejects walls, gaps, checkpoints and early finishes', () => {
  const puzzle = generated('step-errors')
  const content = puzzle.content
  const start = content.checkpoints[0]!
  const wall = content.walls[0]
  if (wall) {
    const [wallLeft, wallRight] = wall.split('-').map(Number)
    const wallFrom = content.checkpoints.includes(wallLeft!) ? wallLeft! : wallRight!
    const wallTo = wallFrom === wallLeft ? wallRight! : wallLeft!
    assert.equal(zipStep(content, [wallFrom], wallTo).issue, 'zip_move_wall')
  }
  assert.equal(zipStep(content, [start], start).path.length, 1)
  assert.equal(zipStep(content, [start], start).issue, undefined)
  const laterCheckpoint = content.checkpoints[2]
  if (laterCheckpoint !== undefined)
    assert.equal(zipStep(content, [start], laterCheckpoint).issue !== undefined, true)
  assert.equal(zipStep(content, [], content.checkpoints[0]!).path.length, 1)
})

test('content validation rejects disconnected cells and invalid walls', () => {
  assert.equal(zipContentIssue({ width: 5, height: 5, cells: [0, 1, 20, 21], checkpoints: [0, 21], walls: [] }),
    'zip_level_cells')
  assert.equal(zipContentIssue({ width: 5, height: 5, cells: [0, 1, 2, 3], checkpoints: [0, 0], walls: [] }),
    'zip_level_checkpoints')
  assert.equal(zipContentIssue({ width: 5, height: 5, checkpoints: [0, 1], walls: ['0-2'] }), 'zip_level_walls')
  assert.throws(() => parseZipContent({ width: 5, height: 5, checkpoints: [0], walls: [] }), /zip_level_invalid/)
})

test('the save schema uses the largest playable board', () => {
  const level = quickZip('schema')
  const save = createZipAttempt(level)
  assert.doesNotThrow(() => zipSaveSchema.parse(save))
  assert.throws(() => zipSaveSchema.parse({ ...save, path: Array(226).fill(0) }))
  assert.throws(() => zipSaveSchema.parse({ ...save, undos: -1 }))
})

test('the fallback solver finds a solution for generated content and can report none', () => {
  const content = generated('solver').content
  const solved = zipSolve(content, 1, 400_000)
  assert.equal(solved.solutions.length, 1)
  const blocked: ZipContent = {
    width: 6, height: 6, checkpoints: [0, 35], walls: ['0-1', '0-6'],
  }
  assert.equal(zipSolve(blocked, 1, 100_000).solutions.length, 0)
  assert.equal(zipContentIssue(blocked), undefined)
})
