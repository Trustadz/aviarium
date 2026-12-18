import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  createSokobanAttempt, quickSokoban, sokobanGame, sokobanLevelId, validateSokobanAttempt,
  type SokobanSave,
} from './index.js'
import {
  parseSokobanContent, sokobanBoard, sokobanContentIssue, sokobanDirections, sokobanInitialState,
  sokobanIsSolved, sokobanMove, sokobanReplay, sokobanTiers, sokobanTrackBoxes,
  type SokobanDirection,
} from './index.js'
import { generateSokobanPuzzle } from './generator.js'
import { rateSokobanDirections, rateSokobanSolution } from './rating.js'
import { solveSokoban } from './solver.js'
import { sokobanBoardKey, sokobanPuzzleKey, sokobanSeedCode } from './leaderboards.js'
import { parseSeedCode } from '../../game-sdk/src/seed-code.js'

test('same seed, tier and generator version reproduce the same board and rating', () => {
  for (const tier of sokobanTiers) {
    const first = generateSokobanPuzzle('determinism-seed', tier)
    const second = generateSokobanPuzzle('determinism-seed', tier)
    assert.deepEqual(first.content, second.content)
    assert.deepEqual(first.solution, second.solution)
    assert.deepEqual(first.rating, second.rating)
  }
})

test('different generator settings produce different boards', () => {
  const easy = generateSokobanPuzzle('settings-seed', 'Easy').content
  const genius = generateSokobanPuzzle('settings-seed', 'Genius').content
  assert.notDeepEqual(easy, genius)
  assert.notEqual(sokobanLevelId('settings-seed', 'Easy'), sokobanLevelId('settings-seed', 'Genius'))
})

test('every generated board has equal boxes and targets, is not solved, and has a legal forward proof', () => {
  for (const tier of sokobanTiers) {
    for (const seed of ['proof-a', 'proof-b', 'proof-c']) {
      const puzzle = generateSokobanPuzzle(seed, tier)
      const content = parseSokobanContent(puzzle.content)
      const board = sokobanBoard(content)
      assert.equal(board.boxes.length, board.targets.size)
      assert.equal(sokobanIsSolved(board, sokobanInitialState(board)), false)
      const replay = sokobanReplay(board, puzzle.solution)
      assert.equal(replay.solved, true)
      // Replaying the full history proves every push found the player behind
      // the box and a free square beyond it.
      assert.ok(replay.pushes > 0)
      assert.equal(replay.pushes, puzzle.rating.metrics.pushes)
      assert.ok(replay.pushes >= puzzle.rating.metrics.assignmentLowerBound)
    }
  }
})

test('the five tiers are offered and calibrated to increasing challenge', () => {
  assert.deepEqual([...sokobanTiers], ['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'])
  const ratings = sokobanTiers.map(tier => generateSokobanPuzzle('tier-evidence', tier).rating)
  for (let index = 0; index < sokobanTiers.length; index += 1)
    assert.equal(ratings[index]!.tier, sokobanTiers[index])
  for (let index = 1; index < ratings.length; index += 1) {
    assert.ok(ratings[index]!.complexity > ratings[index - 1]!.complexity)
    assert.ok(ratings[index]!.metrics.boxes >= ratings[index - 1]!.metrics.boxes)
  }
})

test('the published tier ignores which legal solution path was used', () => {
  const puzzle = generateSokobanPuzzle('path-independent', 'Medium')
  const board = sokobanBoard(parseSokobanContent(puzzle.content))
  const initial = sokobanInitialState(board)
  const fromGenerator = rateSokobanDirections(board, initial, puzzle.solution)
  const optimal = solveSokoban(board, { maxNodes: 600_000, maxMs: 10_000 })
  assert.equal(optimal.status, 'solved')
  const fromOptimal = rateSokobanSolution(board, initial, optimal)
  assert.equal(fromGenerator.tier, fromOptimal.tier)
  assert.equal(fromGenerator.score, fromOptimal.score)
  assert.equal(fromGenerator.complexity, fromOptimal.complexity)
  assert.equal(fromGenerator.tier, 'Medium')
})

test('a legal save validates and a forged move is rejected', () => {
  const level = quickSokoban('save-seed', 'Easy')
  const board = sokobanBoard(parseSokobanContent(level.content))
  const initial = createSokobanAttempt(level)
  const legal = findLegalMove(board, initial)
  assert.ok(legal)
  const partial: SokobanSave = { ...initial, history: [legal!] }
  validateSokobanAttempt(partial, level)

  const forged: SokobanSave = { ...initial, history: [opposite(legal!)] }
  assert.throws(() => validateSokobanAttempt(forged, level), /sokoban_move_invalid/)
})

test('a completed flag must match the replayed board', () => {
  const level = quickSokoban('completed-seed', 'Easy')
  const board = sokobanBoard(parseSokobanContent(level.content))
  const initial = createSokobanAttempt(level)
  const legal = findLegalMove(board, initial)!
  assert.throws(() => validateSokobanAttempt({ ...initial, history: [legal], completed: true }, level),
    /sokoban_save_incomplete/)
  const puzzle = generateSokobanPuzzle('completed-seed', 'Easy')
  const completed: SokobanSave = { ...initial, history: puzzle.solution, completed: true, elapsedMs: 5000 }
  validateSokobanAttempt(completed, level)
  assert.throws(() => validateSokobanAttempt({ ...completed, completed: false }, level),
    /sokoban_save_not_completed/)
})

test('the result records time, movements, pushes and undos on a tier board', () => {
  const level = quickSokoban('result-seed', 'Hard')
  const puzzle = generateSokobanPuzzle('result-seed', 'Hard')
  const attempt: SokobanSave = {
    game: 'sokoban', level: level.id, levelRevision: level.revision, ruleset: 1,
    format: 1, history: puzzle.solution, elapsedMs: 12_345, completed: true, undos: 2,
  }
  const result = sokobanGame.leaderboard!.result(level, attempt, {})
  assert.equal(result.value, 12_345)
  assert.equal(result.unit, 'ms')
  assert.equal(result.lowerIsBetter, true)
  const aids = result.aids as { moves: number; pushes: number; walking: number; undos: number; difficulty: string }
  assert.equal(aids.pushes, puzzle.rating.metrics.pushes)
  assert.equal(aids.moves, puzzle.solution.length)
  assert.equal(aids.walking, puzzle.solution.length - puzzle.rating.metrics.pushes)
  assert.equal(aids.undos, 2)
  assert.equal(aids.difficulty, 'Hard')
  assert.equal(sokobanBoardKey(level).key, 'quick:hard')
  assert.ok(sokobanPuzzleKey(level).includes('sokoban|v'))
  const code = sokobanSeedCode(level)!
  const parsed = parseSeedCode(code, 'sokoban')
  assert.equal(parsed.ok, true)
  if (parsed.ok) assert.deepEqual(parsed.value.board, { difficulty: 'Hard' })
})

test('the challenge capability generates the requested daily board', async () => {
  const generation = sokobanGame.generation!
  const first = (await generation.generate('daily-seed', { difficulty: 'Medium' }))!
  const second = (await generation.generate('daily-seed', { difficulty: 'Medium' }))!
  assert.deepEqual(first.content, second.content)
  assert.equal(first.difficulty, 'Medium')
  assert.ok(sokobanGame.challenge?.optionGroups?.length)
  assert.equal(sokobanGame.challenge?.options?.difficulty, 'Medium')
})

test('a board may be at most eight playable squares wide', () => {
  const issue = sokobanContentIssue({
    width: 10, height: 5,
    rows: [
      '##########',
      '#        #',
      '         #',
      '#        #',
      '##########',
    ],
  })
  assert.equal(issue, 'sokoban_level_width')
  const generated = generateSokobanPuzzle('width-limit', 'Genius')
  assert.equal(sokobanContentIssue(generated.content), undefined)
  for (const row of generated.content.rows)
    assert.ok([...row].filter(character => character !== '#').length <= 8)
})

test('box identities survive pushes for sliding animation', () => {
  const puzzle = generateSokobanPuzzle('box-identity', 'Medium')
  const board = sokobanBoard(parseSokobanContent(puzzle.content))
  const sprites = sokobanTrackBoxes(board, puzzle.solution)
  assert.equal(sprites.length, board.boxes.length)
  assert.equal(new Set(sprites.map(sprite => sprite.id)).size, board.boxes.length)
  assert.deepEqual(sprites.map(sprite => sprite.id), sprites.map((_, index) => index))
  assert.deepEqual(sprites.map(sprite => sprite.cell).sort((left, right) => left - right),
    [...board.targets].sort((left, right) => left - right))
})


function findLegalMove(board: ReturnType<typeof sokobanBoard>, attempt: SokobanSave) {
  const state = sokobanInitialState(board)
  return sokobanDirections.find(direction => Boolean(sokobanMove(board, state, direction)))
}

function opposite(direction: SokobanDirection): SokobanDirection {
  return direction === 'up' ? 'down' : direction === 'down' ? 'up' : direction === 'left' ? 'right' : 'left'
}


test('generated level presentation facts use declared keys and the board dimensions', () => {
  const manifest = JSON.parse(readFileSync(new URL('../cartridge.manifest.json', import.meta.url), 'utf8')) as {
    presentationFacts?: { key: string }[]
  }
  const level = quickSokoban('presentation-facts', 'Medium')
  const facts = sokobanGame.presentation?.level?.(level)
  assert.ok(facts)
  const declared = new Set((manifest.presentationFacts ?? []).map(fact => fact.key))
  for (const fact of facts.facts) assert.ok(declared.has(fact.key), 'undeclared presentation fact ' + fact.key)
  assert.equal(facts.facts.find(fact => fact.key === 'width')?.value, level.content.width)
  assert.equal(facts.facts.find(fact => fact.key === 'height')?.value, level.content.height)
})
