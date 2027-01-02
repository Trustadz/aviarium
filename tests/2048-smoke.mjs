import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import { chromium } from 'playwright'
import { autoSolveTwenty48 } from '../dist/packages/game-2048/src/auto-solve.js'
import { createTwenty48Attempt, quickTwenty48 } from '../dist/packages/game-2048/src/contracts.js'
import { createRandom } from '../dist/packages/game-2048/src/random.js'
import { applyMove } from '../dist/packages/game-2048/src/rules.js'
import { twenty48GoalMoves, twenty48GoalSeed } from './2048-goal-run.mjs'

process.on('unhandledRejection', error => { console.error(error); process.exit(1) })

const database = process.env.AVIARIUM_2048_TEST_DATABASE_URL
if (!database) throw new Error('Set AVIARIUM_2048_TEST_DATABASE_URL.')
const port = process.env.AVIARIUM_2048_TEST_PORT || '4402'
const origin = 'http://127.0.0.1:' + port
const app = spawn(process.execPath, ['dist/apps/server/src/app.js'], {
  env: { ...process.env, DATABASE_URL: database, HOST: '127.0.0.1', PORT: port, PUBLIC_ORIGIN: origin,
    TEST_ENVIRONMENT: 'true', LOGIN_ENABLED: 'false', CHALLENGES_ENABLED: 'true', TZ: 'UTC' },
  stdio: 'inherit',
})
const digest = value => createHash('sha256').update(value).digest('hex')

const playerToken = randomUUID()
const goalToken = randomUUID()
const adminToken = randomUUID()
const challengeToken = randomUUID()
const personalBestToken = randomUUID()
const playerHeaders = { Cookie: 'aviarium-test=' + playerToken }
const goalHeaders = { Cookie: 'aviarium-test=' + goalToken }
const adminHeaders = { Cookie: 'aviarium-test=' + adminToken }
const challengeHeaders = { Cookie: 'aviarium-test=' + challengeToken }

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

async function until(check, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = await check().catch(() => undefined)
    if (value) return value
    await delay(100)
  }
  throw new Error('Timed out waiting for ' + label)
}

async function offlineGoto(page, url) {
  // A service worker can legitimately abort a navigation while its registration
  // settles. Retry only that transient transport failure; a missing cached shell
  // still fails the page-heading assertion that follows.
  await until(async () => {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 8_000 })
    return true
  }, 'the offline app shell to load', 20_000)
}

const goalLevel = quickTwenty48(twenty48GoalSeed, 1)
const goalPrefixMoves = []
{
  const random = createRandom(twenty48GoalSeed, 1)
  let board = [...goalLevel.content.start]
  for (const letter of twenty48GoalMoves.slice(0, 987)) {
    const direction = Number(letter)
    const result = applyMove(board, direction, random)
    board = result.board
    goalPrefixMoves.push(direction)
  }
  const save = { ...createTwenty48Attempt(goalLevel), board, moves: goalPrefixMoves,
    score: (() => {
      const replay = createRandom(twenty48GoalSeed, 1)
      let state = [...goalLevel.content.start]
      let score = 0
      for (const direction of goalPrefixMoves) {
        const result = applyMove(state, direction, replay)
        state = result.board
        score += result.gain
      }
      return score
    })(), elapsedMs: 900_000 }
  var goalSaveData = save
}

let browser
let db
try {
  for (let attempt = 0; ; attempt++) {
    if ((await fetch(origin + '/health/ready').catch(() => undefined))?.ok) break
    if (app.exitCode !== null || app.signalCode !== null || attempt >= 60)
      throw new Error('The 2048 test server did not start.')
    await delay(200)
  }
  db = new pg.Client({ connectionString: database })
  await db.connect()
  for (const [subject, name, role, token] of [
    ['2048 Player', '2048 Player', 'user', playerToken],
    ['2048 Goal', '2048 Goal', 'user', goalToken],
    ['2048 Admin', '2048 Admin', 'admin', adminToken],
    ['2048 Challenger', '2048 Challenger', 'user', challengeToken],
    ['2048 Personal Best', '2048 Personal Best', 'user', personalBestToken],
  ]) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        const { rows: [user] } = await db.query(
          "INSERT INTO users(issuer,subject,name,role) VALUES ('aviarium:test',$1,$2,$3) RETURNING id",
          [subject, name, role])
        await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
          [digest(token), user.id])
        break
      } catch (error) {
        if (error?.code !== '42P01' || attempt >= 40) throw error
        await delay(200)
      }
    }
  }

  // A deterministic unfinished run one move before reaching 2048.
  await request('/api/progress', { method: 'POST', headers: goalHeaders, body: {
    sessionId: randomUUID(), mutationId: randomUUID(), baseRevision: 0, archived: false,
    data: { ...goalSaveData, game: '2048', level: goalLevel.id, levelRevision: 1, ruleset: 1, format: 1 },
    quickPlay: { seed: twenty48GoalSeed, version: 1 },
  } })

  console.log('2048 smoke: setup complete')
  browser = await chromium.launch({ executablePath: process.env.AVIARIUM_CHROMIUM, args: ['--no-sandbox'] })
  const context = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 393, height: 852 },
    isMobile: true, hasTouch: true, colorScheme: 'light' })
  await context.addCookies([{ name: 'aviarium-test', value: playerToken, url: origin }])
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))

  async function runtimeFrame(target = page) {
    const handle = await target.waitForSelector('.cartridge-stage iframe.cartridge-frame',
      { state: 'attached', timeout: 20_000 })
    const frame = await handle.contentFrame()
    if (!frame) throw new Error('The 2048 runtime frame is unavailable.')
    await frame.locator('.twenty48-play').waitFor({ timeout: 20_000 })
    return frame
  }

  async function boardOf(frame) {
    return frame.getByRole('group', { name: '2048 board', exact: true })
  }

  async function startQuickPlay() {
    await page.goto(origin + '/games/2048', { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: '2048', level: 1 }).waitFor()
    await page.getByRole('button', { name: 'Start puzzle', exact: true }).click()
    const frame = await runtimeFrame()
    await page.waitForTimeout(300)
    return frame
  }

  async function localSessions() {
    return page.evaluate(async () => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('aviarium')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        return await new Promise((resolve, reject) => {
          const read = database.transaction('sessions', 'readonly').objectStore('sessions').getAll()
          read.onsuccess = () => resolve(read.result.map(row => ({
            id: row.id, data: row.data, presentation: row.presentation ?? null, updated: row.updated,
          })))
          read.onerror = () => reject(read.error)
        })
      } finally { database.close() }
    })
  }

  async function localSaveFor(levelId, completed) {
    const rows = await localSessions()
    return rows.filter(row => row.data?.game === '2048' && row.data?.level === levelId &&
      (completed === undefined || Boolean(row.data?.completed) === completed))
      .sort((left, right) => (right.updated ?? 0) - (left.updated ?? 0))[0]
  }

  async function moveUntil(board, levelId, beforeMoves, keys) {
    for (const key of keys) {
      await board.focus()
      await board.press(key)
      await delay(250)
      const found = await until(async () => {
        const row = await localSaveFor(levelId, false)
        return row && row.data.moves.length > beforeMoves ? row : undefined
      }, '2048 move', 5000)
      if (found) return found
    }
    throw new Error('No 2048 direction changed the board.')
  }

  async function swipeMove(board, levelId, beforeMoves) {
    const box = await board.boundingBox()
    if (!box) throw new Error('The 2048 board has no bounds for a swipe.')
    for (const [fx, fy] of [[0.78, 0.5], [0.5, 0.78], [0.22, 0.5], [0.5, 0.22]]) {
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy, { steps: 5 })
      await page.mouse.up()
      await delay(250)
      const row = await until(async () => {
        const current = await localSaveFor(levelId, false)
        return current && current.data.moves.length > beforeMoves ? current : undefined
      }, 'the 2048 swipe', 4000).catch(() => undefined)
      if (row) return row
    }
    throw new Error('No 2048 swipe direction changed the board.')
  }

  async function firstNewSave(board, keys, label) {
    const before = new Set((await localSessions()).map(row => row.data?.level))
    for (const key of keys) {
      await board.focus()
      await board.press(key)
      await delay(300)
      const found = await until(async () => {
        const rows = await localSessions()
        return rows.find(row => row.data?.game === '2048' && !row.data?.completed &&
          !before.has(row.data?.level) && row.data?.moves.length > 0)
      }, label, 5000).catch(() => undefined)
      if (found) return found
    }
    throw new Error('No 2048 move created a new save.')
  }

  function boardUrl(key) {
    return '/api/leaderboards/games/2048/boards/' + encodeURIComponent(key)
  }

  // Menu, shared surfaces and absence of 2048-removed controls.
  await page.goto(origin + '/games/2048', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '2048', level: 1 }).waitFor()
  assert.equal(await page.getByRole('link', { name: 'Play a seed', exact: true }).count(), 0)
  assert.equal(await page.getByRole('link', { name: 'Packs', exact: true }).count(), 0)
  assert.equal(await page.getByRole('link', { name: 'History', exact: true }).count(), 0)
  await page.getByRole('link', { name: 'How to play', exact: true }).waitFor()

  let frame = await startQuickPlay()
  let board = await boardOf(frame)
  assert.deepEqual((await page.locator('.cartridge-topbar-actions button').allTextContents()).map(label => label.trim()),
    ['Auto solve', 'Pause'])
  assert.equal(await page.getByRole('button', { name: 'Reset', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Share', exact: true }).count(), 0)
  assert.equal(await frame.locator('.cds-hint-trigger').count(), 0)
  assert.equal(await frame.locator('.cds-gameplay-header h1').innerText(), '2048')
  assert.equal(await frame.locator('.cds-gameplay-header-subtitle').innerText(), 'Quick Play · Classic')
  assert.match(await frame.locator('.cds-gameplay-header').innerText(), /Score: 0/)
  assert.equal(await frame.locator('.cds-gameplay-header-best').innerText(), 'Best: —',
    '2048 reserves the previous-best stat before a completed run')
  assert.equal(await frame.evaluate(() => getComputedStyle(document.body).backgroundColor),
    'rgb(243, 231, 200)', 'the 2048 runtime keeps the current-release light background')
  assert.equal(await page.locator('main').evaluate(element => getComputedStyle(element).backgroundColor),
    'rgb(243, 231, 200)', 'the 2048 platform game page keeps the current-release light background')
  const layout = await frame.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight,
    innerWidth, innerHeight,
  }))
  assert.ok(layout.scrollWidth <= layout.innerWidth && layout.scrollHeight <= layout.innerHeight,
    'the 2048 play surface fits the cartridge viewport')
  let boardRect = await frame.evaluate(() => {
    const rect = document.querySelector('.twenty48-board')?.getBoundingClientRect()
    return rect && { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      right: rect.right, bottom: rect.bottom }
  })
  assert.ok(boardRect && boardRect.x >= 0 && boardRect.y >= 0 &&
    boardRect.right <= layout.innerWidth + 1 && boardRect.bottom <= layout.innerHeight + 1,
    'the 2048 board fits the play surface: ' + JSON.stringify({ layout, boardRect }))
  await page.setViewportSize({ width: 812, height: 375 })
  await page.waitForTimeout(500)
  const landscape = await frame.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight,
    innerWidth, innerHeight,
  }))
  assert.ok(landscape.scrollWidth <= landscape.innerWidth && landscape.scrollHeight <= landscape.innerHeight,
    'the 2048 landscape play surface fits the cartridge viewport')
  boardRect = await frame.evaluate(() => {
    const rect = document.querySelector('.twenty48-board')?.getBoundingClientRect()
    return rect && { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      right: rect.right, bottom: rect.bottom }
  })
  assert.ok(boardRect && boardRect.x >= 0 && boardRect.y >= 0 &&
    boardRect.right <= landscape.innerWidth + 1 && boardRect.bottom <= landscape.innerHeight + 1,
    'the 2048 landscape board fits the play surface: ' + JSON.stringify({ landscape, boardRect }))
  await page.setViewportSize({ width: 393, height: 852 })
  await page.waitForTimeout(500)

  console.log('2048 smoke: menu and layout passed')
  // Keyboard play creates a save; pausing stops active time and resuming continues it.
  let quickSave = await firstNewSave(board, ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'],
    'the first 2048 save')
  const quickLevelId = quickSave.data.level
  quickSave = await swipeMove(board, quickLevelId, quickSave.data.moves.length)
  const pauseRequestedAt = await page.evaluate(() => Date.now())
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.getByRole('dialog', { name: 'Game paused' }).waitFor()
  // Wait for a checkpoint written after the pause request, not the pre-pause
  // save that already has the same move count. Let any already-queued
  // active-time checkpoint settle before freezing the paused value.
  await until(async () => {
    const row = await localSaveFor(quickLevelId, false)
    return row && row.updated > pauseRequestedAt
  }, 'paused 2048 save')
  await delay(500)
  const paused = await localSaveFor(quickLevelId, false)
  const pausedElapsed = paused.data.elapsedMs
  await delay(1000)
  assert.equal((await localSaveFor(quickLevelId, false)).data.elapsedMs, pausedElapsed,
    'paused 2048 time does not advance')
  await page.getByRole('button', { name: 'Resume game' }).click()
  await page.getByRole('dialog', { name: 'Game paused' }).waitFor({ state: 'hidden' })
  await delay(700)
  quickSave = await moveUntil(board, quickLevelId, paused.data.moves.length,
    ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'])
  assert.ok(quickSave.data.elapsedMs > pausedElapsed, 'resumed 2048 time advances')

  console.log('2048 smoke: pause/resume passed')
  // Auto Solve completes the attempt through the shared result lifecycle, the
  // completed board stays rendered but inactive, and New game starts a new run.
  await page.getByRole('button', { name: 'Auto solve', exact: true }).click()
  await page.locator('.result-sheet-overlay').waitFor({ timeout: 20_000 })
  await page.getByRole('heading', { name: 'Game over', exact: true }).waitFor({ timeout: 20_000 })
  await page.locator('.result-leaderboard').waitFor({ timeout: 20_000 })
  assert.equal(await board.getAttribute('aria-disabled'), 'true')
  const completed = await until(() => localSaveFor(quickLevelId, true), 'the completed 2048 save')
  assert.equal(completed.data.completed, true)
  assert.ok(completed.presentation?.facts?.some(fact => fact.key === 'moves'))
  const movesAfterDone = completed.data.moves.length
  await board.focus()
  await board.press('ArrowLeft')
  await page.waitForTimeout(300)
  assert.equal((await localSaveFor(quickLevelId, true)).data.moves.length, movesAfterDone,
    'the completed board does not accept moves')
  await page.getByRole('button', { name: 'New game', exact: true }).click()
  await page.locator('.result-sheet-overlay').waitFor({ state: 'detached', timeout: 20_000 })
  const newFrame = await runtimeFrame()
  const newBoard = await boardOf(newFrame)
  const newSave = await firstNewSave(newBoard, ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'],
    'the new 2048 save')
  assert.equal(Number((await newFrame.locator('.cds-gameplay-header-best').innerText()).replace(/[^0-9]/g, '')),
    completed.data.score, 'the new 2048 run shows the previous completed best score')
  assert.ok(newSave.data.level !== quickLevelId)
  assert.equal(newSave.data.completed, false)
  await page.goto(origin + '/games/2048/history', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(500)
  assert.equal(await page.getByRole('heading', { name: 'History', exact: true }).count(), 0,
    '2048 does not offer a History destination')

  console.log('2048 smoke: quick play, Auto Solve, New game and removed History passed')
  // Reaching the target is a milestone, not completion. The celebration pauses
  // play, the result sheet stays closed, and the run continues afterwards.
  const goalContext = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 393, height: 852 },
    isMobile: true, hasTouch: true })
  await goalContext.addCookies([{ name: 'aviarium-test', value: goalToken, url: origin }])
  const goalPage = await goalContext.newPage()
  goalPage.on('pageerror', error => errors.push(error.message))
  await goalPage.goto(origin + '/games/2048', { waitUntil: 'domcontentloaded' })
  await goalPage.getByRole('heading', { name: '2048', level: 1 }).waitFor()
  await goalPage.getByRole('button', { name: 'Resume', exact: true }).waitFor({ timeout: 20_000 })
  await goalPage.getByRole('button', { name: 'Resume', exact: true }).click()
  const goalFrame = await runtimeFrame(goalPage)
  const goalBoard = await boardOf(goalFrame)
  await goalBoard.evaluate(node => {
    node.addEventListener('transitionrun', event => {
      if (event.propertyName === 'left') node.dataset.slid = 'true'
    })
    node.addEventListener('animationstart', event => {
      if (event.animationName === 'twenty48-spawn') node.dataset.spawned = 'true'
      if (event.animationName === 'twenty48-pop') node.dataset.merged = 'true'
    })
  })
  await goalBoard.focus()
  await goalBoard.press('ArrowLeft')
  await goalPage.locator('.milestone-celebration').waitFor({ timeout: 10_000 })
  assert.match(await goalPage.locator('.milestone-celebration').innerText(), /You reached 2048!/)
  assert.equal(await goalPage.locator('.result-sheet-overlay:not(.milestone-celebration)').count(), 0,
    'reaching 2048 does not open the result sheet')
  assert.equal(await goalFrame.locator('.twenty48-goal-badge').count(), 1)
  const animated = await goalBoard.evaluate(node => ({ slid: node.dataset.slid, spawned: node.dataset.spawned,
    merged: node.dataset.merged }))
  assert.deepEqual(animated, { slid: 'true', spawned: 'true', merged: 'true' })
  const goalLocal = await until(async () => {
    const pageSessions = await goalPage.evaluate(async () => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('aviarium')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        return await new Promise((resolve, reject) => {
          const read = database.transaction('sessions', 'readonly').objectStore('sessions').getAll()
          read.onsuccess = () => resolve(read.result.map(row => ({ data: row.data, presentation: row.presentation })))
          read.onerror = () => reject(read.error)
        })
      } finally { database.close() }
    })
    return pageSessions.find(row => row.data?.game === '2048' && row.data?.level === goalLevel.id &&
      row.data?.reached2048At !== undefined)
  }, 'the 2048 milestone save')
  assert.equal(goalLocal.data.completed, false)
  await goalPage.locator('.milestone-celebration').waitFor({ state: 'detached', timeout: 15_000 })
  assert.equal(await goalPage.locator('.result-sheet-overlay:not(.milestone-celebration)').count(), 0)
  await goalPage.getByRole('button', { name: 'Back', exact: true }).click()
  await goalPage.getByRole('heading', { name: '2048', level: 1 }).waitFor()

  console.log('2048 smoke: goal milestone passed')
  // The time result posts before completion; the score board waits for game over.
  await until(async () => {
    const records = await request(boardUrl('quick:classic:time') + '/records?offset=0&limit=50',
      { headers: goalHeaders })
    return records.rows.some(row => row.you)
  }, 'the early Time to 2048 result')
  const scoreBeforeDone = await request(boardUrl('quick:classic') + '/records?offset=0&limit=50',
    { headers: goalHeaders })
  assert.equal(scoreBeforeDone.rows.some(row => row.you), false,
    'the 2048 score board waits for completion')

  console.log('2048 smoke: early time result passed')
  // Resume restores the milestone save without replaying the celebration.
  await goalPage.getByRole('button', { name: 'Resume', exact: true }).waitFor({ timeout: 20_000 })
  await goalPage.getByRole('button', { name: 'Resume', exact: true }).click()
  console.log('2048 smoke: goal resume clicked')
  const resumedGoalFrame = await runtimeFrame(goalPage)
  console.log('2048 smoke: goal runtime resumed')
  assert.equal(await resumedGoalFrame.locator('.twenty48-goal-badge').count(), 1)
  await goalPage.waitForTimeout(800)
  assert.equal(await goalPage.locator('.milestone-celebration').count(), 0,
    'restoring a reached-2048 save does not repeat the milestone')
  const resumedGoalBoard = await boardOf(resumedGoalFrame)
  const beforeContinue = await resumedGoalFrame.locator('.twenty48-tile > span').allTextContents()
  let continued = false
  for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp']) {
    await resumedGoalBoard.focus()
    await resumedGoalBoard.press(key)
    await goalPage.waitForTimeout(300)
    const after = await resumedGoalFrame.locator('.twenty48-tile > span').allTextContents()
    if (JSON.stringify(after) !== JSON.stringify(beforeContinue)) { continued = true; break }
  }
  assert.equal(continued, true, 'play continues after the 2048 milestone')
  await goalPage.getByRole('button', { name: 'Back', exact: true }).click()
  await goalPage.getByRole('heading', { name: '2048', level: 1 }).waitFor()
  await until(async () => {
    const progress = await request('/api/progress', { headers: goalHeaders })
    const save = progress.sessions.find(item => item.data?.game === '2048' && item.data?.level === goalLevel.id)
    return save && save.data.moves.length > goalPrefixMoves.length + 1
  }, 'the post-milestone 2048 save')
  await goalPage.getByRole('button', { name: 'Resume', exact: true }).waitFor({ timeout: 20_000 })
  await goalPage.getByRole('button', { name: 'Resume', exact: true }).click()
  const autoFrame = await runtimeFrame(goalPage)
  const autoBoard = await boardOf(autoFrame)

  console.log('2048 smoke: milestone restore passed')
  // Auto Solve completes the attempt and posts the score result.
  await goalPage.getByRole('button', { name: 'Auto solve', exact: true }).click()
  await goalPage.locator('.result-sheet-overlay').waitFor({ timeout: 20_000 })
  await goalPage.getByRole('heading', { name: 'Game over', exact: true }).waitFor({ timeout: 20_000 })
  assert.match(await goalPage.locator('.result-sheet-details').innerText(), /TIME/i)
  assert.match(await goalPage.locator('.result-sheet-details').innerText(), /HIGHEST TILE/i)
  assert.match(await goalPage.locator('.result-sheet-details').innerText(), /MOVES/i)
  assert.equal(await autoBoard.getAttribute('aria-disabled'), 'true',
    'the completed 2048 board stays rendered with disabled semantics')
  assert.equal(await autoBoard.getAttribute('tabindex'), '-1')
  await goalPage.getByRole('button', { name: 'Back to menu', exact: true }).click()
  await goalPage.getByRole('heading', { name: '2048', level: 1 }).waitFor()
  await until(async () => {
    const records = await request(boardUrl('quick:classic') + '/records?offset=0&limit=50', { headers: goalHeaders })
    const own = records.rows.find(row => row.you)
    assert.ok(own, 'the completed 2048 run posts a score')
    assert.equal(own.seedCode, undefined)
    assert.equal(own.level, undefined)
    const time = await request(boardUrl('quick:classic:time') + '/records?offset=0&limit=50', { headers: goalHeaders })
    assert.ok(time.rows.some(row => row.you), 'the early time result remains')
    return true
  }, 'the completed 2048 score result')

  console.log('2048 smoke: completed goal result passed')
  await goalPage.goto(origin + '/games/2048/leaderboards/board/quick%3Aclassic', { waitUntil: 'domcontentloaded' })
  await goalPage.locator('.leaderboard-table').waitFor({ timeout: 20_000 })
  assert.equal(await goalPage.locator('.leaderboard-seed').count(), 0)
  assert.equal(await goalPage.locator('.leaderboard-play').count(), 0)
  await goalPage.goto(origin + '/games/2048/seed?code=AVS1.invalid', { waitUntil: 'domcontentloaded' })
  await goalPage.waitForTimeout(500)
  assert.equal(await goalPage.getByRole('heading', { name: 'Play a seed', exact: true }).count(), 0)

  console.log('2048 smoke: leaderboard seed removal passed')
  // 2048 remains a Daily Challenge game: start and complete one through the
  // generic challenge endpoints and verify both challenge and score results.
  const challengeNow = new Date().toISOString().slice(0, 10) + 'T12:00:00.000Z'
  const challengeClock = { 'X-Aviarium-Test-Now': challengeNow }
  await request('/api/admin/challenges/settings', { method: 'PATCH', headers: adminHeaders, body: {
    enabled: true, gameLimit: 1, gameSelections: [{ game: '2048', options: {} }],
  } })
  await request('/api/admin/challenges/generate', { method: 'POST', headers: { ...adminHeaders, ...challengeClock }, body: {} })
  const day = await request('/api/challenges', { headers: { ...challengeHeaders, ...challengeClock } })
  const slot = day.slots.find(item => item.game === '2048')
  assert.ok(slot, 'test mode offers a 2048 daily challenge')
  const start = await request('/api/challenges/slots/' + slot.id + '/start', {
    method: 'POST', headers: { ...challengeHeaders, ...challengeClock }, body: {},
  })
  const challengeLevel = start.slot.level
  const challengeAttempt = createTwenty48Attempt(challengeLevel)
  const challengeCompletion = autoSolveTwenty48(challengeLevel, challengeAttempt)
  assert.ok(challengeCompletion, 'the 2048 challenge board completes under Auto Solve')
  const challengeDone = await request('/api/progress', { method: 'POST', headers: { ...challengeHeaders, ...challengeClock }, body: {
    sessionId: start.sessionId, mutationId: randomUUID(), baseRevision: 0, archived: false,
    updatedAt: Date.now(),
    data: { ...challengeAttempt, board: challengeCompletion.board, score: challengeCompletion.score,
      moves: challengeCompletion.moves, elapsedMs: 30_000, completed: true, completedAt: Date.now(),
      ...(challengeCompletion.newlyReached2048 ? { reached2048At: 30_000 } : {}) },
    challenge: { attemptId: start.attemptId },
  } })
  assert.equal(challengeDone.challenge.status, 'completed')
  const challengeBoard = await request('/api/challenges/' + day.occurrence.id + '/slots/2048/board',
    { headers: { ...challengeHeaders, ...challengeClock } })
  assert.ok(challengeBoard.total >= 1)
  const challengeGeneral = await request(boardUrl('quick:classic') + '/records?offset=0&limit=50',
    { headers: challengeHeaders })
  const challengeRow = challengeGeneral.rows.find(row => row.you)
  assert.ok(challengeRow)
  assert.equal(challengeRow.seedCode, undefined)
  assert.equal(challengeRow.level, undefined)

  console.log('2048 smoke: Daily Challenge passed')

  // The runtime receives the viewer's active best on the primary score board.
  // A first completion celebrates; a deliberately raised server best prevents
  // celebration on the next run, both online and after an offline resume.
  const bestContext = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 393, height: 852 },
    isMobile: true, hasTouch: true, colorScheme: 'light', reducedMotion: 'no-preference' })
  await bestContext.addCookies([{ name: 'aviarium-test', value: personalBestToken, url: origin }])
  const bestPage = await bestContext.newPage()
  bestPage.on('pageerror', error => errors.push('personal best: ' + error.message))
  await bestPage.goto(origin + '/games/2048', { waitUntil: 'domcontentloaded' })
  await bestPage.getByRole('heading', { name: '2048', level: 1 }).waitFor()
  await bestPage.getByRole('button', { name: 'Start puzzle', exact: true }).click()
  let bestFrame = await runtimeFrame(bestPage)
  await bestPage.getByRole('button', { name: 'Auto solve', exact: true }).click()
  await bestPage.locator('.result-sheet-overlay').waitFor({ timeout: 20_000 })
  assert.ok(await bestPage.locator('.result-sheet-overlay').getAttribute('data-variant'),
    'a first 2048 completion celebrates without a previous leaderboard best')

  const { rows: [{ id: personalBestUser }] } = await db.query(
    "SELECT id FROM users WHERE subject='2048 Personal Best'")
  const bestResult = await until(async () => {
    const { rows: [row] } = await db.query(`SELECT id, score_value FROM leaderboard_results
      WHERE owner_id=$1 AND game_id='2048' AND board_key='quick:classic' AND status='active'
      ORDER BY recorded_at DESC LIMIT 1`, [personalBestUser])
    return row
  }, 'the first personal-best leaderboard result')
  const readBoardCache = () => bestPage.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('aviarium')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await new Promise((resolve, reject) => {
        const read = database.transaction('leaderboardCache').objectStore('leaderboardCache').getAll()
        read.onsuccess = () => resolve(read.result.filter(row => row.kind === 'board' && row.boardKey === 'quick:classic')
          .map(row => row.value))
        read.onerror = () => reject(read.error)
      })
    } finally { database.close() }
  })
  await until(async () => (await readBoardCache()).includes(Number(bestResult.score_value)),
    'the result sheet to refresh the cached board best')
  await db.query('UPDATE leaderboard_results SET score_value=$2 WHERE id=$1', [bestResult.id, 1_000_000_000])

  await bestPage.getByRole('button', { name: 'New game', exact: true }).click()
  await bestPage.locator('.result-sheet-overlay').waitFor({ state: 'detached', timeout: 20_000 })
  bestFrame = await runtimeFrame(bestPage)
  assert.equal((await bestFrame.locator('.cds-gameplay-header-best').innerText()).replace(/[^0-9]/g, ''),
    '1000000000', 'the gameplay header shows the active leaderboard Best score')
  await bestPage.getByRole('button', { name: 'Auto solve', exact: true }).click()
  await bestPage.locator('.result-sheet-overlay').waitFor({ timeout: 20_000 })
  assert.equal(await bestPage.locator('.result-sheet-overlay').getAttribute('data-variant'), null,
    '2048 compares against the active leaderboard best, not a locally derived best')

  // Start one more run online, make a move, then resume it after going offline.
  await bestPage.getByRole('button', { name: 'New game', exact: true }).click()
  await bestPage.locator('.result-sheet-overlay').waitFor({ state: 'detached', timeout: 20_000 })
  bestFrame = await runtimeFrame(bestPage)
  const bestBoard = await boardOf(bestFrame)
  for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp']) {
    await bestBoard.focus()
    await bestBoard.press(key)
    await delay(200)
  }
  await bestPage.getByRole('button', { name: 'Back', exact: true }).click()
  await bestPage.waitForURL(origin + '/games/2048', { timeout: 20_000 })
  await until(async () => bestPage.evaluate(() => Boolean(navigator.serviceWorker?.controller)),
    'service worker control for personal-best offline resume', 20_000)
  await until(async () => bestPage.evaluate(async () => {
    const keys = await caches.keys()
    return keys.some(key => key.startsWith('aviarium-game-2048-'))
  }), 'the 2048 package for personal-best offline resume', 20_000)
  await until(async () => bestPage.evaluate(async () => {
    const keys = await caches.keys()
    for (const name of keys.filter(key => /^aviarium-[a-f0-9]{12}$/.test(key))) {
      const cache = await caches.open(name)
      if (await cache.match('/index.html')) return true
    }
    return false
  }), 'the app shell for personal-best offline resume', 20_000)
  await bestContext.setOffline(true)
  await offlineGoto(bestPage, origin + '/games/2048')
  await bestPage.getByRole('heading', { name: '2048', level: 1 }).waitFor({ timeout: 20_000 })
  await bestPage.getByRole('button', { name: 'Resume', exact: true }).click()
  const offlineBestFrame = await runtimeFrame(bestPage)
  await boardOf(offlineBestFrame)
  assert.equal((await offlineBestFrame.locator('.cds-gameplay-header-best').innerText()).replace(/[^0-9]/g, ''),
    '1000000000', 'the offline resume shows the cached Best score')
  await bestPage.getByRole('button', { name: 'Auto solve', exact: true }).click()
  await bestPage.locator('.result-sheet-overlay').waitFor({ timeout: 20_000 })
  assert.equal(await bestPage.locator('.result-sheet-overlay').getAttribute('data-variant'), null,
    'an offline resume uses the cached previous personal best')
  await bestContext.setOffline(false)
  await bestContext.close()
  console.log('2048 smoke: personal best passed')

  // Offline playback of the packaged 2048 runtime and a restored save.
  await page.goto(origin + '/games/2048', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '2048', level: 1 }).waitFor()
  await until(async () => page.evaluate(() => Boolean(navigator.serviceWorker?.controller)),
    'service worker control for 2048', 20_000)
  await until(async () => page.evaluate(async () => {
    const keys = await caches.keys()
    return keys.some(key => key.startsWith('aviarium-game-2048-'))
  }), 'the packaged 2048 download', 20_000)
  await context.setOffline(true)
  await offlineGoto(page, origin + '/games/2048')
  await page.getByRole('heading', { name: '2048', level: 1 }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Resume', exact: true }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  const offlineFrame = await runtimeFrame()
  await offlineFrame.locator('.twenty48-board').waitFor({ timeout: 20_000 })
  await context.setOffline(false)

  assert.deepEqual(errors, [], 'no 2048 browser page errors')
  console.log('2048 migration passed: runtime, keyboard/touch, pause, milestone, time/score boards, Auto Solve, New game, removed History, no seed replay, Daily Challenge and offline restore.')
} finally {
  await browser?.close().catch(() => undefined)
  if (app.exitCode === null && app.signalCode === null) {
    const exited = once(app, 'exit')
    app.kill('SIGTERM')
    await exited
  }
  await db?.end().catch(() => undefined)
}
