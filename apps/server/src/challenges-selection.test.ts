import assert from 'node:assert/strict'
import test from 'node:test'
import type { ChallengeGameSelection } from '../../../packages/game-sdk/src/challenges.js'
import { challengeGames } from './challenges/registry.js'
import { validChallengeSelection } from './challenges/options.js'
import { selectSlate, type OccurrenceRow, type SeriesRow } from './challenges/store.js'

const gameSelections: ChallengeGameSelection[] = [
  { game: 'sudoku', options: { difficulty: ['Medium'], autoNotes: ['off'], hints: ['on'] } },
  { game: 'nonograms', options: { difficulty: ['Easy', 'Medium', 'Hard'] } },
  { game: 'nonograms', options: { difficulty: ['Extreme'] } },
]

const series: SeriesRow = {
  id: 'daily', kind: 'daily', enabled: true, game_limit: 2, eligible_games: null,
  game_options: {}, game_selections: gameSelections, timezone: 'UTC', reset_minute: 0,
  generation_version: 1, label: null, metadata: {}, updated_at: new Date(),
}

const occurrence: OccurrenceRow = {
  id: '00000000-0000-4000-8000-000000000000', series_id: 'daily', period_key: '2026-11-24',
  starts_at: '2026-11-24T00:00:00.000Z', ends_at: '2026-11-25T00:00:00.000Z',
  timezone: 'UTC', reset_minute: 0, generation_version: 1,
  settings: { gameLimit: 2, gameSelections }, seed: 'selection-test-seed',
  preparing_at: null, prepared_at: null, failure_code: null,
}

test('game selections choose distinct games and one profile per game', () => {
  const slate = selectSlate(series, occurrence, challengeGames)
  assert.equal(slate.length, 2)
  assert.equal(new Set(slate.map(item => item.game.id)).size, 2)
  const sudoku = slate.find(item => item.game.id === 'sudoku')
  assert.ok(sudoku)
  assert.equal(sudoku.rules.autoNotes, false)
  assert.equal(sudoku.rules.hints, true)
  const nonogram = slate.find(item => item.game.id === 'nonograms')
  assert.ok(nonogram)
  assert.ok(['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'].includes(String(nonogram.options.difficulty)))
  assert.deepEqual(nonogram.groups.difficulty, String(nonogram.options.difficulty))
  assert.equal(nonogram.options.size, undefined)
  assert.equal(nonogram.rules.nonogramHints, true)
  assert.equal(nonogram.groups.nonogramHints, 'on')
  assert.deepEqual(selectSlate(series, occurrence, challengeGames).map(item => ({
    game: item.game.id, groups: item.groups,
  })), slate.map(item => ({ game: item.game.id, groups: item.groups })))
})

test('a duplicated game still occupies only one daily slot', () => {
  const onlyNonograms: ChallengeGameSelection[] = [
    { game: 'nonograms', options: { difficulty: ['Easy'] } },
    { game: 'nonograms', options: { difficulty: ['Medium'] } },
  ]
  const slate = selectSlate({ ...series, game_selections: onlyNonograms },
    { ...occurrence, settings: { gameLimit: 2, gameSelections: onlyNonograms } }, challengeGames)
  assert.equal(slate.length, 1)
  assert.equal(slate[0]!.game.id, 'nonograms')
})

test('Nonogram daily challenges can disable hints', () => {
  const noHints: ChallengeGameSelection[] = [{
    game: 'nonograms', options: { difficulty: ['Medium'], nonogramHints: ['off'] },
  }]
  const slate = selectSlate({ ...series, game_selections: noHints },
    { ...occurrence, settings: { gameLimit: 1, gameSelections: noHints } }, challengeGames)
  assert.equal(slate.length, 1)
  assert.equal(slate[0]!.game.id, 'nonograms')
  assert.equal(slate[0]!.groups.nonogramHints, 'off')
  assert.equal(slate[0]!.rules.nonogramHints, false)
})

test('Zip daily challenges can combine a difficulty with hints and timer options', () => {
  const selection: ChallengeGameSelection[] = [{
    game: 'zip', options: { tier: ['Medium'], zipHints: ['off'], zipTimer: ['off'] },
  }]
  const slate = selectSlate({ ...series, game_limit: 1, game_selections: selection },
    { ...occurrence, settings: { gameLimit: 1, gameSelections: selection } }, challengeGames)
  assert.equal(slate.length, 1)
  assert.equal(slate[0]!.game.id, 'zip')
  assert.equal(slate[0]!.groups.tier, 'Medium')
  assert.equal(slate[0]!.options.tier, 'Medium')
  assert.equal(slate[0]!.rules.zipHints, false)
  assert.equal(slate[0]!.rules.zipTimer, false)
})

test('a Mini Sudoku selection generates a 6 × 6 slot', () => {
  const mini: ChallengeGameSelection[] = [
    { game: 'sudoku', options: { size: ['6'], difficulty: ['Easy', 'Medium'], autoNotes: ['off'] } },
  ]
  const slate = selectSlate({ ...series, game_selections: mini },
    { ...occurrence, settings: { gameLimit: 1, gameSelections: mini } }, challengeGames)
  assert.equal(slate.length, 1)
  const sudoku = slate[0]!
  assert.equal(sudoku.game.id, 'sudoku')
  assert.equal(sudoku.groups.size, '6')
  assert.equal(sudoku.options.size, 6)
  assert.ok(sudoku.options.difficulty === 'Easy' || sudoku.options.difficulty === 'Medium')
  assert.equal(sudoku.rules.autoNotes, false)
})

test('dependent choices only combine with compatible options', () => {
  const sudoku = challengeGames.find(game => game.id === 'sudoku')!
  const mini: ChallengeGameSelection = {
    game: 'sudoku', options: { size: ['6'], difficulty: ['Easy', 'Hard'] },
  }
  const valid = validChallengeSelection(sudoku, mini)
  assert.ok(valid.combinations.length > 0)
  assert.ok(valid.combinations.every(combination =>
    combination.size === '6' && combination.difficulty === 'Easy'))

  // Variation is single-select: the first enabled id wins if old settings
  // contain more than one.
  const single = validChallengeSelection(sudoku, {
    game: 'sudoku', options: { size: ['6', '9'], difficulty: ['Medium'] },
  })
  assert.ok(single.combinations.every(combination => combination.size === '6'))

  const impossible: ChallengeGameSelection = {
    game: 'sudoku', options: { size: ['6'], difficulty: ['Hard'] },
  }
  assert.equal(validChallengeSelection(sudoku, impossible).combinations.length, 0)
  const slate = selectSlate({ ...series, game_selections: [impossible] },
    { ...occurrence, settings: { gameLimit: 1, gameSelections: [impossible] } }, challengeGames)
  assert.deepEqual(slate, [])
})
