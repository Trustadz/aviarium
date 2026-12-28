import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import { chromium } from 'playwright'
import { validate } from '../dist/packages/sudoku/src/solver.js'
import { generateQuickPuzzle } from '../dist/packages/sudoku/src/quick-play.js'
import { packLevels } from '../dist/packages/sudoku/src/packs.js'
import { verifySudokuPack } from '../dist/packages/sudoku/src/game.js'
import { quickPlayVersion } from '../dist/packages/sudoku/src/contracts.js'
import { formatSeedCode } from '../dist/packages/game-sdk/src/seed-code.js'
import { quickNonogram } from '../dist/packages/nonograms/src/contracts.js'
import { solveByDeduction } from '../dist/packages/nonograms/src/puzzles.js'
import { applyMove, noMoves } from '../dist/packages/game-2048/src/rules.js'
import { createRandom } from '../dist/packages/game-2048/src/random.js'
import { twenty48GoalMoves, twenty48GoalSeed } from './2048-goal-run.mjs'
import { generateZipPuzzle } from '../dist/packages/game-zip/src/generation.js'
import { createZipAttempt, zipGeneratorVersion } from '../dist/packages/game-zip/src/contracts.js'

process.on('unhandledRejection', error => { console.error(error); process.exit(1) })

const origin = process.env.AVIARIUM_TEST_URL || 'http://localhost:4183'
const adminToken = process.env.AVIARIUM_TEST_ADMIN
const playerToken = process.env.AVIARIUM_TEST_PLAYER
const player2Token = process.env.AVIARIUM_TEST_PLAYER2
if (!adminToken || !playerToken || !player2Token)
  throw new Error('Set AVIARIUM_TEST_ADMIN, AVIARIUM_TEST_PLAYER and AVIARIUM_TEST_PLAYER2.')
const adminHeaders = { Cookie: 'aviarium=' + adminToken }
const playerHeaders = { Cookie: 'aviarium=' + playerToken }
const player2Headers = { Cookie: 'aviarium=' + player2Token }

async function request(path, { method = 'GET', body, headers = {}, expected = 200 } = {}) {
  const response = await fetch(origin + path, {
    method, headers: { Origin: origin, ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  const data = text ? JSON.parse(text) : undefined
  assert.equal(response.status, expected, `${method} ${path} returned ${response.status}: ${text}`)
  return data
}

const boardUrl = (game, key) => `/api/leaderboards/games/${game}/boards/${encodeURIComponent(key)}`

async function sudokuCompletion(headers, level, elapsedMs, quickPlay, extra = {}) {
  const solved = validate(Array.from(level.grid, Number))
  assert.equal(solved.kind, 'unique', 'fixture Sudoku is solvable')
  await request('/api/progress', { method: 'POST', headers, body: {
    sessionId: randomUUID(), mutationId: randomUUID(), baseRevision: 0, archived: false,
    data: { game: 'sudoku', level: level.id, levelRevision: level.revision, ruleset: level.ruleset, format: 1,
      board: { entries: solved.solution, notes: Array(81).fill(0) }, undo: [], redo: [],
      elapsedMs, completed: true, completedAt: Date.now(), ...extra },
    ...(typeof extra.hintsUsed === 'number'
      ? { presentation: { version: 1, facts: [{ key: 'hintsUsed', value: extra.hintsUsed, format: 'number' }] } }
      : {}),
    ...(quickPlay ? { quickPlay } : {}),
  } })
}

function twenty48GoalData(level, reached2048At) {
  assert.equal(level.seed, twenty48GoalSeed, 'the fixture belongs to this level seed')
  const random = createRandom(twenty48GoalSeed, level.generatorVersion ?? 1)
  let board = [...level.content.start]
  let score = 0
  const moves = []
  for (const direction of twenty48GoalMoves) {
    const result = applyMove(board, Number(direction), random)
    board = result.board
    score += result.gain
    moves.push(Number(direction))
  }
  return { game: '2048', level: level.id, levelRevision: level.revision, ruleset: level.ruleset, format: 1,
    board, score, moves, elapsedMs: reached2048At, reached2048At, completed: false }
}

async function twenty48Goal(headers, level, reached2048At) {
  await request('/api/progress', { method: 'POST', headers, body: {
    sessionId: randomUUID(), mutationId: randomUUID(), baseRevision: 0, archived: false,
    data: twenty48GoalData(level, reached2048At),
  } })
}

async function twenty48Completion(headers, level, seed) {
  const random = createRandom(seed, 1)
  let board = [...level.content.start]
  let score = 0
  const moves = []
  let direction = 0
  while (!noMoves(board)) {
    let result = applyMove(board, direction, random)
    let tries = 0
    while (!result.moved && tries < 3) {
      direction = (direction + 1) % 4
      result = applyMove(board, direction, random)
      tries += 1
    }
    if (!result.moved) break
    board = result.board
    score += result.gain
    moves.push(direction)
    direction = (direction + 1) % 4
    if (moves.length > 20_000) throw new Error('2048 smoke run did not finish')
  }
  assert.equal(noMoves(board), true, '2048 smoke run reaches game over')
  await request('/api/progress', { method: 'POST', headers, body: {
    sessionId: randomUUID(), mutationId: randomUUID(), baseRevision: 0, archived: false,
    data: { game: '2048', level: level.id, levelRevision: level.revision, ruleset: level.ruleset, format: 1,
      board, score, moves, elapsedMs: 60_000, completed: true, completedAt: Date.now() },
  } })
}

const player = (await request('/api/me', { headers: playerHeaders })).user
const player2 = (await request('/api/me', { headers: player2Headers })).user
assert.equal(player.role, 'user')
assert.equal(player2.role, 'user')
assert.notEqual(player.id, player2.id)
assert.equal((await request('/api/me', { headers: adminHeaders })).user.role, 'admin')
console.log('permission checks passed')

// Use a dedicated pack so the fixed-level board checks do not depend on levels
// completed by other smoke tests or on the 30-day exact-puzzle cooldown.
const db = new pg.Client({ connectionString: process.env.AVIARIUM_TEST_DATABASE_URL })
await db.connect()
const packId = randomUUID()
const levelId = 'pack:' + packId + ':chapter-1:1'
const packData = verifySudokuPack({
  format: 2, game: 'sudoku', title: 'Leaderboard smoke pack', description: '',
  chapters: [{
    id: 'chapter-1', title: 'Leaderboard smoke pack', description: '', theme: 'default',
    rules: { hints: true, autoNotes: true, inOrder: true, lives: null, timeTrial: false },
    puzzles: [{ title: 'Leaderboard smoke level', grid: generateQuickPuzzle('leaderboard-smoke-' + randomUUID(), 'Easy'),
      ruleset: 1, levelId }],
  }],
})
await db.query(`INSERT INTO packs(id,draft,published_revision,game_id,visible) VALUES($1,$2,1,'sudoku',true)`,
  [packId, packData])
await db.query('INSERT INTO pack_revisions(pack_id,revision,data) VALUES($1,1,$2)', [packId, packData])
const seededLevel = packLevels({ id: packId, revision: 1, builtIn: false, data: packData })[0]
await db.query(`INSERT INTO published_levels(id,revision,ruleset,title,grid,difficulty,source,author_id,seed,
    generator_version,validation,catalog_visible,pack,game_id,content)
  VALUES($1,$2,$3,$4,$5,$6,'Creator',NULL,NULL,NULL,'unique',false,$7,'sudoku',NULL)`,
[seededLevel.id, seededLevel.revision, seededLevel.ruleset, seededLevel.title, seededLevel.grid,
  seededLevel.difficulty, seededLevel.pack])
const fixedPack = await request('/api/games/sudoku/packs/' + packId + '/1', { headers: playerHeaders })
const fixedLevel = packLevels(fixedPack)[0]
const fixedKey = 'level:' + fixedLevel.id + ':' + fixedLevel.revision
await sudokuCompletion(playerHeaders, fixedLevel, 300_000)
await sudokuCompletion(player2Headers, fixedLevel, 240_000)
let board = await request(boardUrl('sudoku', fixedKey), { headers: playerHeaders })
assert.equal(board.top.length, 2)
assert.equal(board.top[0].name, 'Test Player Two')
assert.equal(board.top[0].value, 240_000)
let playerRow = board.top.find(row => row.you)
assert.equal(playerRow.value, 300_000)
console.log('fixed level board passed')

// The same exact puzzle inside the cooldown is stored but hidden from the board.
await sudokuCompletion(player2Headers, fixedLevel, 200_000)
board = await request(boardUrl('sudoku', fixedKey), { headers: player2Headers })
playerRow = board.top.find(row => row.you)
assert.equal(playerRow.value, 240_000)
let adminResults = await request('/api/admin/leaderboards/results', { headers: adminHeaders })
assert.ok(adminResults.some(result => result.playerName === 'Test Player Two' &&
  result.board.key === fixedKey && result.status === 'cooldown' && result.value === 200_000))
console.log('per-puzzle cooldown passed')

// Once the exact-puzzle window has passed, a new completion posts again.
await db.query(`UPDATE leaderboard_results SET recorded_at = now() - interval '31 days'
  WHERE owner_id=$1 AND board_key=$2`, [player2.id, fixedKey])
await sudokuCompletion(player2Headers, fixedLevel, 210_000)
board = await request(boardUrl('sudoku', fixedKey), { headers: player2Headers })
playerRow = board.top.find(row => row.you)
assert.equal(playerRow.value, 210_000)
adminResults = await request('/api/admin/leaderboards/results', { headers: adminHeaders })
assert.ok(adminResults.some(result => result.playerName === 'Test Player Two' &&
  result.board.key === fixedKey && result.status === 'active' && result.value === 210_000))
console.log('cooldown expiry passed')

// Quick Play groups different seeds by difficulty; each result keeps its exact grid.
const quickA = await request('/api/games/sudoku/quick-play', { method: 'POST', headers: playerHeaders,
  body: { difficulty: 'Hard', seed: 'leaderboard-hard-a' } })
const quickB = await request('/api/games/sudoku/quick-play', { method: 'POST', headers: player2Headers,
  body: { difficulty: 'Hard', seed: 'leaderboard-hard-b' } })
await sudokuCompletion(playerHeaders, quickA, 120_000,
  { seed: 'leaderboard-hard-a', difficulty: 'Hard', version: quickPlayVersion },
  { hintsUsed: 2, aids: { hints: true, autoNotes: true, mistakes: true } })
await sudokuCompletion(player2Headers, quickB, 180_000,
  { seed: 'leaderboard-hard-b', difficulty: 'Hard', version: quickPlayVersion })
board = await request(boardUrl('sudoku', 'quick:Hard'), { headers: playerHeaders })
playerRow = board.top.find(row => row.you)
assert.equal(playerRow.value, 120_000)
assert.equal(playerRow.seedCode, formatSeedCode({ game: 'sudoku', version: quickPlayVersion, seed: 'leaderboard-hard-a', board: { difficulty: 'Hard' }, options: {} }))
assert.equal(playerRow.aids.hintsUsed, 2)
assert.equal(playerRow.level.id, quickA.id)
assert.ok(board.top.some(row => !row.you && row.value === 180_000))
console.log('Quick Play difficulty board passed')

// Nonograms Classic random boards group by measured difficulty tier.
let nonogram
let nonogramSolved
for (let attempt = 0; attempt < 20 && !nonogram; attempt++) {
  const descriptor = { seed: randomUUID(), difficulty: 'Easy', version: 2 }
  nonogram = await quickNonogram(descriptor)
  if (nonogram) nonogramSolved = solveByDeduction(nonogram.content)
}
assert.ok(nonogram && nonogramSolved)
await request('/api/progress', { method: 'POST', headers: playerHeaders, body: {
  sessionId: randomUUID(), mutationId: randomUUID(), baseRevision: 0, archived: false,
  data: { game: 'nonograms', level: nonogram.id, levelRevision: 1, ruleset: 1, format: 1,
    board: nonogramSolved.cells, undo: [], elapsedMs: 90_000, completed: true, completedAt: Date.now() },
  quickPlay: { seed: nonogram.seed, difficulty: 'Easy', version: 2 },
} })
board = await request(boardUrl('nonograms', 'quick:easy'), { headers: playerHeaders })
playerRow = board.top.find(row => row.you)
assert.equal(playerRow.value, 90_000)
assert.equal(board.board.size, undefined)
assert.equal(board.board.difficulty, 'Easy')
console.log('Nonograms board passed')

// 2048 opts out of the per-puzzle cooldown: replaying the same seed posts again.
const seed2048 = 'leaderboard-2048-' + randomUUID()
const level2048 = await request('/api/games/2048/quick-play', { method: 'POST', headers: playerHeaders,
  body: { seed: seed2048, version: 1 } })
await twenty48Completion(playerHeaders, level2048, seed2048)
await twenty48Completion(playerHeaders, level2048, seed2048)
board = await request(boardUrl('2048', 'quick:classic'), { headers: playerHeaders })
assert.equal(board.board.key, 'quick:classic')
assert.equal(board.cooldown, null, '2048 has no cooldown row')
const records2048 = await request(boardUrl('2048', 'quick:classic') + '/records?offset=0&limit=50',
  { headers: playerHeaders })
const own2048 = records2048.rows.filter(row => row.you)
assert.equal(records2048.total, 2)
assert.equal(own2048.length, 2)
assert.ok(own2048.every(row => row.seedCode === undefined))
assert.ok(own2048.every(row => row.level === undefined))
console.log('2048 leaderboard rows expose no seed code or exact-board replay')
const results2048 = await request('/api/admin/leaderboards/results?game=2048', { headers: adminHeaders })
assert.equal(results2048.filter(result => result.board.key === 'quick:classic' && result.status === 'active').length, 2)
console.log('2048 same-seed replay passed')
// The migration promotes results hidden by the old cooldown, and only for 2048.
const hidden2048 = results2048.find(result => result.status === 'active')
assert.ok(hidden2048)
await db.query("UPDATE leaderboard_results SET status='cooldown' WHERE id=$1", [hidden2048.id])
await db.query(readFileSync('apps/server/migrations/029-activate-2048-cooldown-results.sql', 'utf8'))
assert.equal((await db.query('SELECT status FROM leaderboard_results WHERE id=$1', [hidden2048.id])).rows[0].status,
  'active')
assert.equal((await db.query("SELECT status FROM leaderboard_results WHERE game_id='sudoku' AND status='cooldown' LIMIT 1"))
  .rows[0]?.status, 'cooldown')
console.log('2048 suppressed result migration passed')
// Leaving beta clears every Zip leaderboard submission but keeps completions.
const zipSeed = 'leaderboard-zip-' + randomUUID()
const zipLevel = await request('/api/games/zip/quick-play', { method: 'POST', headers: playerHeaders,
  body: { seed: zipSeed, version: zipGeneratorVersion } })
const zipPuzzle = generateZipPuzzle(zipSeed)
const preGraduationBody = {
  sessionId: randomUUID(), mutationId: randomUUID(), baseRevision: 0, archived: false,
  data: { ...createZipAttempt(zipLevel), path: zipPuzzle.solution, elapsedMs: 45_000,
    completed: true, completedAt: Date.now() },
  quickPlay: { seed: zipSeed, version: zipGeneratorVersion },
}
await request('/api/progress', { method: 'POST', headers: playerHeaders, body: preGraduationBody })
assert.ok((await db.query("SELECT 1 FROM leaderboard_results WHERE game_id='zip'")).rowCount > 0)
await db.query(readFileSync('apps/server/migrations/035-reset-zip-leaderboards-on-stable.sql', 'utf8'))
assert.equal((await db.query("SELECT count(*)::int AS count FROM leaderboard_results WHERE game_id='zip'"))
  .rows[0].count, 0)
assert.equal((await db.query(`SELECT count(*)::int AS count FROM completions WHERE owner_id=$1 AND level_id=$2`,
  [player.id, zipLevel.id])).rows[0].count, 1, 'the Zip completion is kept')
console.log('Zip stable leaderboard reset migration passed')
// Graduation wipes all of this game's progress (including Challenge attempts)
// and records the stable release boundary. Offline beta progress cannot restore
// its saves, completions or leaderboard rows after the wipe.
await db.query("SELECT graduate_game_to_stable('zip', 3)")
assert.equal((await db.query("SELECT count(*)::int AS count FROM saves WHERE data->>'game'='zip'"))
  .rows[0].count, 0, 'the graduation wipe removes the game saves')
assert.equal((await db.query(`SELECT count(*)::int AS count FROM completions c
  JOIN published_levels l ON l.id=c.level_id AND l.revision=c.level_revision WHERE l.game_id='zip'`))
  .rows[0].count, 0, 'the graduation wipe removes the game completions')
await request('/api/progress', { method: 'POST', headers: playerHeaders, expected: 410, body: preGraduationBody })
assert.equal((await db.query('SELECT count(*)::int AS count FROM saves WHERE data->>\'game\'=$1 AND data->>\'level\'=$2',
  ['zip', zipLevel.id])).rows[0].count, 0, 'a replayed offline beta mutation cannot restore its save')
console.log('Graduation cannot restore saves from replayed sync receipts')
async function zipCompletion(seed, cartridgeVersion, completedAt, expected = 200) {
  const level = await request('/api/games/zip/quick-play', { method: 'POST', headers: playerHeaders,
    body: { seed, version: zipGeneratorVersion } })
  const puzzle = generateZipPuzzle(seed)
  const response = await request('/api/progress', { method: 'POST', headers: playerHeaders, expected, body: {
    sessionId: randomUUID(), mutationId: randomUUID(), baseRevision: 0, archived: false,
    cartridgeVersion,
    data: { ...createZipAttempt(level), path: puzzle.solution, elapsedMs: 45_000,
      completed: true, completedAt },
    quickPlay: { seed, version: zipGeneratorVersion },
  } })
  if (expected === 200) assert.ok(response)
  return level
}
const betaCartridgeLevel = await zipCompletion('leaderboard-zip-beta-' + randomUUID(), 2, Date.now(), 410)
assert.equal((await db.query("SELECT count(*)::int AS count FROM saves WHERE data->>'game'=$1 AND data->>'level'=$2",
  ['zip', betaCartridgeLevel.id])).rows[0].count, 0, 'an older beta cartridge cannot restore a save')
assert.equal((await db.query('SELECT count(*)::int AS count FROM leaderboard_results WHERE game_id=$1 AND level_id=$2',
  ['zip', betaCartridgeLevel.id])).rows[0].count, 0, 'an older beta cartridge cannot post after graduation')
const betaCompletionLevel = await zipCompletion('leaderboard-zip-old-' + randomUUID(), 3, Date.now() - 60_000, 410)
assert.equal((await db.query("SELECT count(*)::int AS count FROM saves WHERE data->>'game'=$1 AND data->>'level'=$2",
  ['zip', betaCompletionLevel.id])).rows[0].count, 0, 'a beta-era completion cannot restore a save')
assert.equal((await db.query('SELECT count(*)::int AS count FROM leaderboard_results WHERE game_id=$1 AND level_id=$2',
  ['zip', betaCompletionLevel.id])).rows[0].count, 0, 'a beta-era completion cannot post after graduation')
const stableLevel = await zipCompletion('leaderboard-zip-stable-' + randomUUID(), 3, Date.now())
assert.equal((await db.query('SELECT count(*)::int AS count FROM leaderboard_results WHERE game_id=$1 AND level_id=$2',
  ['zip', stableLevel.id])).rows[0].count, 1, 'a stable-era completion posts normally')
assert.equal((await db.query(`SELECT count(*)::int AS count FROM completions WHERE owner_id=$1 AND level_id=$2`,
  [player.id, stableLevel.id])).rows[0].count, 1, 'a stable-era completion is kept')
console.log('Beta graduation progress/leaderboard guard passed')

// 2048 posts the time to its first 2048 while the run is still open. The score
// board keeps waiting for the completed run.
const goalLevel = await request('/api/games/2048/quick-play', { method: 'POST', headers: playerHeaders,
  body: { seed: twenty48GoalSeed, version: 1 } })
const scoreBeforeGoal = results2048.filter(result => result.board.key === 'quick:classic' &&
  result.status === 'active').length
await twenty48Goal(playerHeaders, goalLevel, 120_000)
let goalResults = await request('/api/admin/leaderboards/results?game=2048', { headers: adminHeaders })
let timeRows = goalResults.filter(result => result.board.key === 'quick:classic:time')
assert.equal(timeRows.length, 1)
assert.equal(timeRows[0].status, 'active')
assert.equal(timeRows[0].value, 120_000)
assert.equal(timeRows[0].unit, 'ms')
assert.equal(timeRows[0].board.label, 'Time to 2048')
assert.equal(goalResults.filter(result => result.board.key === 'quick:classic' &&
  result.status === 'active').length, scoreBeforeGoal, 'the score board waits for completion')

const goalLevel2 = await request('/api/games/2048/quick-play', { method: 'POST', headers: player2Headers,
  body: { seed: twenty48GoalSeed, version: 1 } })
await twenty48Goal(player2Headers, goalLevel2, 90_000)
board = await request(boardUrl('2048', 'quick:classic:time'), { headers: player2Headers })
assert.equal(board.board.key, 'quick:classic:time')
assert.equal(board.board.label, 'Time to 2048')
assert.equal(board.top[0].name, 'Test Player Two')
assert.equal(board.top[0].value, 90_000)
assert.equal(board.top[0].unit, 'ms')
assert.equal(board.cooldown, null)
const goalHub = await request('/api/leaderboards/games/2048', { headers: playerHeaders })
assert.deepEqual(goalHub.quick.map(entry => entry.board.label), ['Score', 'Time to 2048'])

// Existing runs with a recorded milestone join the new board.
const backfillSave = randomUUID()
await db.query('INSERT INTO saves(id,owner_id,data,revision,updated_at) VALUES($1,$2,$3,1,now())',
  [backfillSave, player.id, twenty48GoalData(goalLevel, 100_000)])
await db.query(readFileSync('apps/server/migrations/034-2048-time-leaderboard.sql', 'utf8'))
const backfilled = (await db.query(`SELECT board_key,board_meta,score_value,value_unit,lower_is_better,status
  FROM leaderboard_results WHERE save_id=$1`, [backfillSave])).rows[0]
assert.ok(backfilled)
assert.equal(backfilled.board_key, 'quick:classic:time')
assert.equal(backfilled.board_meta.label, 'Time to 2048')
assert.equal(Number(backfilled.score_value), 100_000)
assert.equal(backfilled.value_unit, 'ms')
assert.equal(backfilled.lower_is_better, true)
assert.equal(backfilled.status, 'active')
console.log('2048 time board and backfill passed')

// Admin removal drops the best result, reveals the remaining time, and creates one notice for its owner.
const victim = adminResults.find(result => result.playerName === 'Test Player' &&
  result.board.key === fixedKey && result.status === 'active')
assert.ok(victim)
await request(`/api/admin/leaderboards/results/${victim.id}/remove`, { method: 'POST', headers: adminHeaders,
  body: { reason: 'Automated moderation reason' } })
board = await request(boardUrl('sudoku', fixedKey), { headers: player2Headers })
assert.equal(board.top.find(row => row.you).value, 210_000)
const notices = await request('/api/leaderboards/notices', { headers: playerHeaders })
assert.equal(notices.notices.length, 1)
assert.equal(notices.notices[0].reason, 'Automated moderation reason')
assert.equal(notices.notices[0].adminName, 'Test Admin')
assert.equal((await request('/api/leaderboards/notices', { headers: player2Headers })).notices.length, 0)
const removals = await request('/api/admin/leaderboards/removals', { headers: adminHeaders })
assert.ok(removals.some(removal => removal.playerName === 'Test Player' &&
  removal.reason === 'Automated moderation reason'))
console.log('moderation and notice record passed')

let browser
try {
  browser = await chromium.launch({ executablePath: process.env.AVIARIUM_CHROMIUM, args: ['--no-sandbox'] })
  const pageErrors = []
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await context.addCookies([{ name: 'aviarium', value: playerToken, url: origin }])
  const page = await context.newPage()
  page.on('pageerror', error => pageErrors.push(error.message))

  await page.goto(origin + '/leaderboards')
  await page.locator('.leaderboard-card').first().waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Leaderboards', exact: true }).count(), 1)
  const dialog = page.getByRole('dialog', { name: 'Result removed' })
  await dialog.waitFor()
  assert.match(await dialog.innerText(), /Automated moderation reason/)
  await dialog.getByRole('button', { name: 'Understood' }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.reload()
  await page.locator('.leaderboard-card').first().waitFor()
  assert.equal(await page.getByRole('dialog', { name: 'Leaderboard result removed' }).count(), 0)
  assert.equal((await request('/api/leaderboards/notices', { headers: playerHeaders })).notices.length, 0)

  await page.goto(origin + '/games/sudoku/leaderboards')
  await page.locator('.leaderboard-hub .leaderboard-card').first().waitFor()
  await page.goto(origin + '/games/sudoku/leaderboards/board/' + encodeURIComponent('quick:Hard'))
  await page.locator('.leaderboard-table').waitFor()
  const quickRow = page.locator('.leaderboard-table tbody tr[data-you="true"]')
  assert.equal(await quickRow.locator('.leaderboard-tag').innerText(), 'Hints used: 2')
  await quickRow.getByRole('button', { name: 'Play this board' }).click()
  const runtimeHandle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
    { state: 'attached', timeout: 20000 })
  const runtime = await runtimeHandle.contentFrame()
  if (!runtime) throw new Error('The Sudoku runtime frame is unavailable.')
  await runtime.locator('.sudoku-play').waitFor({ timeout: 20000 })
  assert.equal(await runtime.locator('.board button').count(), 81)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.waitForURL('**/leaderboards/board/**')
  await page.locator('.leaderboard-table').waitFor()

  await page.goto(origin + '/games/2048/leaderboards')
  await page.locator('.leaderboard-hub .leaderboard-quick-card').first().waitFor()
  assert.deepEqual((await page.locator('.leaderboard-hub .leaderboard-quick-card h3').allTextContents()).sort(),
    ['Score', 'Time to 2048'])
  await page.locator('.leaderboard-hub .leaderboard-quick-card').filter({ hasText: 'Time to 2048' }).click()
  await page.locator('.leaderboard-table').waitFor()
  assert.match(await page.locator('.leaderboard-board-heading h1').innerText(), /Time to 2048/)
  assert.deepEqual(await page.locator('.leaderboard-table thead th').allTextContents(),
    ['Rank', 'Player', 'Time', 'Board'])

  await page.goto(origin + '/games/2048/leaderboards/board/' + encodeURIComponent('quick:classic'))
  await page.locator('.leaderboard-table').waitFor()
  assert.equal(await page.getByText('Repeat saved', { exact: true }).count(), 0)
  await page.getByRole('button', { name: 'All records' }).click()
  await page.locator('.leaderboard-table tbody tr[data-you="true"]').nth(1).waitFor()
  assert.equal(await page.locator('.leaderboard-table tbody tr[data-you="true"]').count(), 2)
  assert.equal(await page.locator('.leaderboard-seed').count(), 0, '2048 rows show no seed chip')
  assert.equal(await page.locator('.leaderboard-play').count(), 0, '2048 rows offer no exact-board replay')
  console.log('2048 browser board passed')

  const adminContext = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await adminContext.addCookies([{ name: 'aviarium', value: adminToken, url: origin }])
  const adminPage = await adminContext.newPage()
  await adminPage.goto(origin + '/admin')
  await adminPage.getByRole('tab', { name: 'Leaderboards', exact: true }).click()
  await adminPage.locator('.admin-leaderboards').waitFor()
  assert.equal(await adminPage.getByRole('heading', { name: 'Leaderboards', exact: true }).count(), 1)
  assert.equal(pageErrors.length, 0, pageErrors.join('\n'))
  console.log('leaderboard browser checks passed')
  // More than twenty players ensures the three-player window is computed
  // from real positions, including viewers outside the full board's top list.
  const neighbors = []
  for (let index = 0; index < 26; index++) {
    const token = randomUUID()
    const { rows: [user] } = await db.query(
      "INSERT INTO users(issuer,subject,name,role) VALUES('window-fixture',$1,$2,'user') RETURNING id",
      [token, 'Window player ' + index])
    await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",
      [createHash('sha256').update(token).digest('hex'), user.id])
    const headers = { Cookie: 'aviarium=' + token }
    await sudokuCompletion(headers, fixedLevel, index === 25 ? 400_000 : (index + 1) * 1000)
    neighbors.push(headers)
  }
  const windows = '/api/leaderboards/games/sudoku/board-windows?' + new URLSearchParams({ boards: fixedKey })
  const first = (await request(windows, { headers: neighbors[0] }))[fixedKey]
  assert.deepEqual(first.map(row => row.rank), [1, 2, 3])
  assert.equal(first[0].you, true)
  const middle = (await request(windows, { headers: neighbors[22] }))[fixedKey]
  assert.deepEqual(middle.map(row => row.rank), [22, 23, 24])
  assert.equal(middle[1].you, true)
  const last = (await request(windows, { headers: neighbors[25] }))[fixedKey]
  assert.equal(last.length, 3)
  assert.equal(last[2].you, true)
  assert.equal(last[2].value, 400_000)

  // The result sheet compares the current run with the best result of every
  // other player while keeping the viewer's real best as a separate row.
  const comparison = await request('/api/leaderboards/games/sudoku/result-context?' + new URLSearchParams({
    board: fixedKey, value: '300000', unit: 'ms', direction: 'lower',
  }), { headers: neighbors[22] })
  assert.equal(comparison.best.rank, 23, 'the pinned row is the viewer’s real best')
  assert.equal(comparison.best.value, 23_000)
  assert.equal(comparison.current.rank, 26, 'the current run is placed as if it were that best')
  assert.equal(comparison.current.value, 300_000)
  assert.deepEqual(comparison.around.map(row => row.name),
    ['Test Player Two', 'Window player 22', 'Window player 25'],
    'the context shows the run with its immediate neighbours')
  assert.equal(comparison.around[1].you, true)
  console.log('result-context comparison passed')

  const legacySaveIds = [randomUUID(), randomUUID()]
  await db.query(`INSERT INTO saves(id,owner_id,data,archived) VALUES
    ($1,$3,$4::jsonb,false),($2,$3,$5::jsonb,false)`,
  [legacySaveIds[0], legacySaveIds[1], player.id,
    JSON.stringify({ game: 'migration-fixture', level: 'old', levelRevision: 1, ruleset: 1, format: 1,
      elapsedMs: 0, completed: false, lives: 0 }),
    JSON.stringify({ game: 'migration-fixture', level: 'old', levelRevision: 1, ruleset: 1, format: 1,
      elapsedMs: 0, completed: true })])
  await db.query(readFileSync('apps/server/migrations/042-attempt-termination.sql', 'utf8'))
  const migratedSaves = (await db.query(`SELECT data FROM saves WHERE id=ANY($1::uuid[])`, [legacySaveIds])).rows
  assert.equal(migratedSaves.find(row => row.data.completed === false)?.data.ended, true,
    'the attempt migration marks historical losses ended')
  assert.equal(migratedSaves.find(row => row.data.completed === false)?.data.resumable, false,
    'the attempt migration marks historical losses non-resumable')
  assert.equal(migratedSaves.find(row => row.data.completed === true)?.data.ended, true,
    'the attempt migration marks historical completions ended')

  const favoriteUser = randomUUID()
  await db.query("INSERT INTO users(id,issuer,subject,name,role) VALUES($1,'migration-fixture',$2,'Favorite migration','user')",
    [favoriteUser, randomUUID()])
  await db.query(`INSERT INTO preferences(owner_id,revision,data) VALUES($1,1,$2::jsonb)`,
    [favoriteUser, JSON.stringify({ favorite: true, favoriteZip: true, hints: false })])
  await db.query(readFileSync('apps/server/migrations/044-platform-favorites.sql', 'utf8'))
  const migratedPreferences = (await db.query('SELECT data FROM preferences WHERE owner_id=$1',
    [favoriteUser])).rows[0].data
  assert.deepEqual(migratedPreferences.favoriteGames, ['sudoku', 'zip'])
  assert.equal(Object.hasOwn(migratedPreferences, 'favorite'), false)
  assert.equal(Object.hasOwn(migratedPreferences, 'favoriteZip'), false)
  console.log('attempt/favorite migrations passed')
} finally {
  if (browser) await browser.close()
  await db.end()
}
console.log('Leaderboard checks passed: boards, cooldown, 2048 score/time boards without seed replay, moderation, notices and exact puzzle play')
