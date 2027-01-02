import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import { chromium } from 'playwright'
import { validate } from '../dist/packages/sudoku/src/solver.js'
import { solveByDeduction } from '../dist/packages/nonograms/src/puzzles.js'

process.on('unhandledRejection', error => { console.error(error); process.exit(1) })

const database = process.env.AVIARIUM_CHALLENGE_TEST_DATABASE_URL
if (!database) throw new Error('Set AVIARIUM_CHALLENGE_TEST_DATABASE_URL.')
const port = process.env.AVIARIUM_CHALLENGE_TEST_PORT || '4184'
const origin = 'http://127.0.0.1:' + port
const app = spawn(process.execPath, ['dist/apps/server/src/app.js'], {
  env: { ...process.env, DATABASE_URL: database, HOST: '127.0.0.1', PORT: port, PUBLIC_ORIGIN: origin,
    TEST_ENVIRONMENT: 'true', LOGIN_ENABLED: 'false', CHALLENGES_ENABLED: 'true', TZ: 'UTC' },
  stdio: 'inherit',
})
const digest = value => createHash('sha256').update(value).digest('hex')
const token1 = randomUUID()
const token2 = randomUUID()
const token3 = randomUUID()
const token4 = randomUUID()
const headers1 = { Cookie: 'aviarium-test=' + token1 }
const headers2 = { Cookie: 'aviarium-test=' + token2 }
const headers3 = { Cookie: 'aviarium-test=' + token3 }
const headers4 = { Cookie: 'aviarium-test=' + token4 }
const clock = { day: '2026-11-24T12:00:00.000Z', done: '2026-11-24T12:00:10.000Z',
  awayCheckpoint: '2026-11-24T12:03:40.000Z', awayDone: '2026-11-24T12:09:49.000Z',
  late: '2026-11-24T23:59:00.000Z', after: '2026-11-25T00:01:00.000Z' }

async function request(path, { method = 'GET', body, headers = {}, expected = 200, now } = {}) {
  const response = await fetch(origin + path, {
    method, headers: { Origin: origin, ...headers, ...(now ? { 'X-Aviarium-Test-Now': now } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  const data = text ? JSON.parse(text) : undefined
  assert.equal(response.status, expected, `${method} ${path} returned ${response.status}: ${text}`)
  return data
}

async function createTestUser(role = 'user') {
  const response = await fetch(origin + '/api/auth/test-role', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  })
  assert.equal(response.status, 204, 'a test player can be created')
  const setCookie = response.headers.getSetCookie?.()[0] ?? response.headers.get('set-cookie')
  assert.ok(setCookie, 'the test player response sets a session cookie')
  return { Cookie: setCookie.split(';')[0] }
}

async function sudokuRuntimeFrame(page) {
  const handle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
    { state: 'attached', timeout: 20000 })
  const frame = await handle.contentFrame()
  if (!frame) throw new Error('The Sudoku runtime frame is unavailable.')
  await frame.locator('.sudoku-play').waitFor({ timeout: 20000 })
  return frame
}

async function nonogramRuntimeFrame(page) {
  const handle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
    { state: 'attached', timeout: 20000 })
  const frame = await handle.contentFrame()
  if (!frame) throw new Error('The Nonograms runtime frame is unavailable.')
  await frame.locator('.nonogram-play').waitFor({ timeout: 20000 })
  return frame
}

function solve(level) {
  const result = validate(Array.from(level.grid, Number))
  assert.equal(result.kind, 'unique', 'challenge Sudoku has a unique solution')
  return result.solution
}

function completion(start, solution, elapsedMs, now) {
  return {
    sessionId: start.sessionId, mutationId: randomUUID(), baseRevision: 0, archived: false,
    updatedAt: Date.parse(now),
    data: {
      game: 'sudoku', level: start.slot.level.id, levelRevision: start.slot.level.revision,
      ruleset: start.slot.level.ruleset, format: 1,
      board: { entries: solution, notes: Array(81).fill(0) }, undo: [], redo: [],
      elapsedMs, completed: true, completedAt: Date.parse(now),
    },
    challenge: { attemptId: start.attemptId },
  }
}

function checkpoint(start, elapsedMs, now) {
  return {
    sessionId: start.sessionId, mutationId: randomUUID(), baseRevision: 0, archived: false,
    updatedAt: Date.parse(now),
    data: {
      game: 'sudoku', level: start.slot.level.id, levelRevision: start.slot.level.revision,
      ruleset: start.slot.level.ruleset, format: 1,
      board: { entries: Array(81).fill(0), notes: Array(81).fill(0) }, undo: [], redo: [],
      elapsedMs, completed: false,
    },
    challenge: { attemptId: start.attemptId },
  }
}

function nonogramCompletion(start, cells, elapsedMs, now) {
  return {
    sessionId: start.sessionId, mutationId: randomUUID(), baseRevision: 0, archived: false,
    updatedAt: Date.parse(now),
    data: {
      game: 'nonograms', level: start.slot.level.id, levelRevision: start.slot.level.revision,
      ruleset: 1, format: 1,
      board: cells, undo: [], elapsedMs, completed: true, completedAt: Date.parse(now),
    },
    challenge: { attemptId: start.attemptId },
  }
}

let browser
try {
  for (let attempt = 0; ; attempt++) {
    if ((await fetch(origin + '/health/ready').catch(() => undefined))?.ok) break
    if (app.exitCode !== null || app.signalCode !== null || attempt >= 60)
      throw new Error('The challenge test server did not start.')
    await delay(200)
  }
  const db = new pg.Client({ connectionString: database })
  await db.connect()
  try {
    await db.query(`UPDATE challenge_series SET enabled=true, game_limit=2, reset_minute=0, timezone='UTC',
      game_options=$1::jsonb,
      game_selections='[{"game":"sudoku","options":{"difficulty":["Medium"],"autoNotes":["off"]}},{"game":"nonograms","options":{"difficulty":["Easy","Medium","Hard"]}}]'::jsonb
      WHERE id='daily'`, [JSON.stringify({
        sudoku: { difficulty: ['Medium'], autoNotes: ['off'] },
        nonograms: { difficulty: ['Easy', 'Medium', 'Hard'] },
      })])
    for (const [role, name, token] of [['admin', 'Challenge Admin', token1], ['user', 'Challenge Player', token2],
      ['user', 'Challenge Finisher', token3], ['user', 'Challenge Returner', token4]]) {
      const { rows: [user] } = await db.query(
        "INSERT INTO users(issuer,subject,name,role) VALUES ('aviarium:test',$1,$2,$3) RETURNING id", [token, name, role])
      await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
        [digest(token), user.id])
    }

    const settings = await request('/api/admin/challenges/settings', { headers: headers1, now: clock.day })
    assert.equal(settings.enabled, true)
    assert.equal(settings.gameLimit, 2)
    const zipRegistration = settings.registeredGames.find(game => game.id === 'zip')
    assert.ok(zipRegistration)
    assert.deepEqual(zipRegistration.optionGroups.map(group => group.key), ['tier', 'zipHints', 'zipTimer'])

    const saved = await request('/api/admin/challenges/settings', { method: 'PATCH', headers: headers1,
      now: clock.day, body: {
        enabled: true,
        gameLimit: 2,
        gameSelections: [
          { game: 'sudoku', options: { difficulty: ['Medium'], autoNotes: ['off'] } },
          { game: 'nonograms', options: { difficulty: ['Easy', 'Medium', 'Hard'] } },
        ],
      } })
    assert.equal(saved.gameLimit, 2)
    assert.equal(saved.gameSelections.length, 2)
    assert.deepEqual(saved.gameSelections[0].options.difficulty, ['Medium'])

    const generated = await request('/api/admin/challenges/generate', { method: 'POST', headers: headers1,
      now: clock.day, body: {} })
    assert.equal(generated.prepared, true)
    assert.equal(generated.slots.length, 2)

    const day = await request('/api/challenges', { headers: headers1, now: clock.day })
    assert.ok(day.occurrence, 'today has an occurrence')
    assert.equal(day.slots.length, 2)
    assert.deepEqual(day.slots.map(slot => slot.game).sort(), ['nonograms', 'sudoku'])
    const sudoku = day.slots.find(slot => slot.game === 'sudoku')
    const nonograms = day.slots.find(slot => slot.game === 'nonograms')
    assert.ok(sudoku && nonograms)
    assert.equal(sudoku.player.status, 'available')
    assert.deepEqual(sudoku.standings.top, [])
    assert.deepEqual(sudoku.standings.around, [])
    assert.equal(sudoku.standings.completed, 0)
    assert.equal(sudoku.standings.entered, 0)

    const start = await request('/api/challenges/slots/' + sudoku.id + '/start',
      { method: 'POST', headers: headers1, body: {}, now: clock.day })
    assert.equal(start.resumed, false)
    const solution = solve(start.slot.level)
    const done = await request('/api/progress', {
      method: 'POST', headers: headers1, now: clock.done, body: completion(start, solution, 1000, clock.done),
    })
    assert.equal(done.challenge.status, 'completed')
    assert.equal(done.challenge.ranked, true)
    await request('/api/challenges/slots/' + sudoku.id + '/start',
      { method: 'POST', headers: headers1, body: {}, now: clock.day, expected: 409 })

    const board = await request('/api/challenges/' + day.occurrence.id + '/slots/sudoku/board',
      { headers: headers1, now: clock.day })
    assert.equal(board.board.kind, 'challenge')
    assert.equal(board.total, 1)
    assert.equal(board.you.rank, 1)
    assert.equal(board.you.value, 1000, 'the active time is used, not the wall clock')

    const general = await request('/api/leaderboards/games/sudoku/boards/' + encodeURIComponent('quick:Medium'),
      { headers: headers1, now: clock.day })
    assert.equal(general.board.kind, 'quick')
    assert.equal(general.board.difficulty, 'Medium')
    assert.equal(general.total, 1, 'the challenge also posts to the game board')
    assert.equal(general.you.rank, 1)
    assert.equal(general.you.value, 1000, 'the game result uses the same active time')

    const lateStart = await request('/api/challenges/slots/' + sudoku.id + '/start',
      { method: 'POST', headers: headers2, body: {}, now: clock.late })
    const lateSolution = solve(lateStart.slot.level)
    const late = await request('/api/progress', {
      method: 'POST', headers: headers2, now: clock.after,
      body: completion(lateStart, lateSolution, 1000, clock.after),
    })
    assert.equal(late.challenge.status, 'closed')
    assert.equal(late.challenge.ranked, false)
    const lateBoard = await request('/api/challenges/' + day.occurrence.id + '/slots/sudoku/board',
      { headers: headers1, now: clock.after })
    assert.equal(lateBoard.total, 1, 'a late completion is saved but not posted')
    const lateGeneral = await request('/api/leaderboards/games/sudoku/boards/' + encodeURIComponent('quick:Medium'),
      { headers: headers1, now: clock.after })
    assert.equal(lateGeneral.total, 1, 'a late completion does not post to the game board either')

    // Solving in 3:40 and returning to finish later must keep 3:40. The server
    // start time is nine minutes earlier, but time away is not play time.
    const awayStart = await request('/api/challenges/slots/' + sudoku.id + '/start',
      { method: 'POST', headers: headers4, body: {}, now: clock.day })
    const awaySolution = solve(awayStart.slot.level)
    await request('/api/progress', { method: 'POST', headers: headers4, now: clock.awayCheckpoint,
      body: checkpoint(awayStart, 220000, clock.awayCheckpoint) })
    const awayDone = await request('/api/progress', {
      method: 'POST', headers: headers4, now: clock.awayDone,
      body: completion(awayStart, awaySolution, 220000, clock.awayDone),
    })
    assert.equal(awayDone.challenge.status, 'completed')
    const awayBoard = await request('/api/challenges/' + day.occurrence.id + '/slots/sudoku/board',
      { headers: headers4, now: clock.awayDone })
    assert.equal(awayBoard.you.value, 220000, 'time away from the game does not count')
    const awayGeneral = await request('/api/leaderboards/games/sudoku/boards/' + encodeURIComponent('quick:Medium'),
      { headers: headers4, now: clock.awayDone })
    assert.equal(awayGeneral.you.value, 220000, 'the game result also keeps the active time')

    const awayDay = await request('/api/challenges', { headers: headers4, now: clock.awayDone })
    const awaySudoku = awayDay.slots.find(slot => slot.game === 'sudoku')
    assert.equal(awaySudoku.standings.completed, 2, 'two players have results')
    assert.equal(awaySudoku.standings.entered, 3, 'the closed late run still counts as entered')
    assert.equal(awaySudoku.standings.you.rank, 2)
    assert.equal(awaySudoku.standings.you.position, 2)
    assert.ok(awaySudoku.standings.around.some(row => row.you), 'the viewer row is in the neighbourhood')
    assert.equal(awaySudoku.standings.around.length, 2, 'one neighbour on each side where available')

    const history = await request('/api/challenges/history', { headers: headers1, now: clock.after })
    const closed = history.occurrences.find(item => item.occurrence.id === day.occurrence.id)
    assert.ok(closed, 'closed day appears in history')
    const closedSudoku = closed.slots.find(slot => slot.game === 'sudoku')
    assert.equal(closedSudoku.player.status, 'completed')
    assert.equal(closedSudoku.replay.game, 'sudoku')
    const replay = await request('/api/games/sudoku/quick-play', { method: 'POST', headers: headers1, now: clock.after,
      body: { ...closedSudoku.replay.options, seed: closedSudoku.replay.seed, version: closedSudoku.replay.generatorVersion } })
    assert.equal(replay.source, 'Generated')
    assert.ok(replay.grid)

    const archive = await request('/api/challenges/archive', { headers: headers1, now: clock.after })
    assert.equal(archive.timezone, 'UTC')
    assert.equal(archive.today, '2026-11-25')
    assert.equal(archive.first, '2026-11-24')
    assert.equal(archive.days.find(day => day.periodKey === '2026-11-24')?.played, true)
    const october = await request('/api/challenges/archive?month=2026-10', { headers: headers1, now: clock.after })
    assert.deepEqual(october.days, [])

    const replayContext = await chromium.launch({ executablePath: process.env.AVIARIUM_CHROMIUM }).then(async launched => {
      const context = await launched.newContext({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 },
        extraHTTPHeaders: { 'X-Aviarium-Test-Now': clock.after } })
      await context.addCookies([{ name: 'aviarium-test', value: token1, url: origin }])
      return { launched, context }
    })
    const replayPage = await replayContext.context.newPage()
    await replayPage.goto(origin + '/challenges/' + day.occurrence.id, { waitUntil: 'networkidle' })
    const sudokuSlot = replayPage.locator('.challenge-slot').filter({ hasText: 'Sudoku' })
    // A completed slot's preview reopens the saved attempt read-only. This
    // account finished through the API, so the board also proves that a save
    // synced from another device can back the review.
    await sudokuSlot.getByRole('button', { name: /View your finished Sudoku puzzle/ }).click()
    await replayPage.waitForURL(/\/challenges\/[^/]+\/sudoku\/finished$/, { timeout: 10000 })
    const reviewFrame = await sudokuRuntimeFrame(replayPage)
    assert.equal(await replayPage.locator('.result-sheet-overlay').count(), 0,
      'a reviewed finish is the final board, not a new end screen')
    assert.equal(await reviewFrame.locator('.number-pad').count(), 0, 'the finished puzzle is read-only')
    await replayPage.getByRole('button', { name: 'Back', exact: true }).click()
    await replayPage.waitForURL(new RegExp('/challenges/' + day.occurrence.id + '$'), { timeout: 10000 })
    await sudokuSlot.getByRole('button', { name: /Replay Sudoku challenge/ }).click()
    await replayPage.waitForURL(/\/games\/sudoku/, { timeout: 10000 })
    await replayPage.locator('.replay-notice').waitFor()
    assert.match(await replayPage.locator('.replay-notice').innerText(), /Replay/)
    assert.match(await replayPage.getByRole('button', { name: 'Back', exact: true }).innerText(), /Back/)
    await replayContext.context.close()
    await replayContext.launched.close()
    const next = await request('/api/challenges', { headers: headers1, now: clock.after })
    assert.notEqual(next.occurrence?.id, day.occurrence.id)
    assert.equal(next.slots.length, 2)

    browser = await chromium.launch({ executablePath: process.env.AVIARIUM_CHROMIUM })
    const context = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { 'X-Aviarium-Test-Now': clock.day } })
    await context.addCookies([{ name: 'aviarium-test', value: token1, url: origin }])
    const page = await context.newPage()
    await page.goto(origin + '/challenges', { waitUntil: 'networkidle' })
    await page.locator('.challenge-slot').first().waitFor()
    assert.equal(await page.locator('.challenge-slot').count(), 2)
    assert.equal(await page.locator('.challenge-row .challenge-art-image').count(), 2)
    assert.equal(await page.getByRole('button', { name: 'Sudoku full leaderboard' }).count(), 1)
    assert.equal(await page.getByRole('button', { name: 'View your finished Sudoku puzzle' }).count(), 1)
    assert.equal(await page.locator('.challenge-art-action-label').filter({ hasText: /^Leaderboard$/ }).count(), 2)
    assert.equal(await page.locator('.challenge-art-action-label').filter({ hasText: /^view game$/ }).count(), 1)
    assert.equal(await page.locator('.challenge-art-action .lucide-trophy').count(), 2)
    assert.equal(await page.locator('.challenge-art-action .lucide-eye').count(), 1)
    assert.match(await page.locator('.challenge-completion').first().getAttribute('aria-label'), /players completed/)
    await page.locator('.nav-badge').first().waitFor()
    assert.equal((await page.locator('.nav-badge').first().innerText()).trim(), '1')

    await page.getByRole('button', { name: 'Account menu' }).click()
    await page.getByRole('button', { name: 'Device settings', exact: true }).click()
    const deviceSettings = page.getByRole('dialog', { name: 'Device settings' })
    const previewButton = deviceSettings.getByRole('button', { name: 'Cockatiel Landing' })
    const preview = page.getByRole('dialog', { name: 'Celebration preview' })
    const cockatiel = preview.locator('.celebration-cockatiel')
    const card = preview.locator('.result-sheet-card')
    await previewButton.click()
    const motion = await cockatiel.evaluate(async bird => {
      const wing = bird.querySelector('.cockatiel-near-wing')
      const crest = bird.querySelector('.cockatiel-crest')
      const eye = bird.querySelector('.cockatiel-eye')
      const feet = bird.querySelector('.cockatiel-feet')
      const wingStyle = getComputedStyle(wing)
      const art = new Image()
      art.src = wingStyle.backgroundImage.slice(5, -2)
      await art.decode()
      const animations = bird.getAnimations({ subtree: true })
      animations.forEach(animation => animation.pause())
      const seek = time => animations.forEach(animation => { animation.currentTime = time })
      const angleAt = (style, time) => {
        seek(time)
        const { a, b } = new DOMMatrix(style.transform)
        return Math.atan2(b, a)
      }
      const angles = [224, 480, 736].map(time => angleAt(wingStyle, time))
      const crestStyle = getComputedStyle(crest)
      const crestAngles = [1450, 1952, 2240].map(time => angleAt(crestStyle, time))
      const eyeStyle = getComputedStyle(eye)
      const eyeOpenness = [1280, 1360, 1440].map(time => {
        seek(time)
        const { c, d } = new DOMMatrix(eyeStyle.transform)
        return Math.hypot(c, d)
      })
      const grips = [1400, 1952, 2240].map(time => {
        seek(time)
        const { x, y, width, height } = feet.getBoundingClientRect()
        return { x, y, width, height }
      })
      return { angles, crestAngles, eyeOpenness, grips, width: parseFloat(wingStyle.width) }
    })
    const [upstroke, downstroke, recovery] = motion.angles
    assert.ok(downstroke > upstroke && downstroke > recovery, 'the cockatiel flaps before landing')
    const [lowered, lifted, settled] = motion.crestAngles
    assert.ok(lifted < lowered && lifted < settled, 'the crest perks up and settles after landing')
    const [open, blink, reopened] = motion.eyeOpenness
    assert.ok(open > .9 && blink < .2 && reopened > .9, 'the cockatiel blinks on touchdown')
    assert.deepEqual(motion.grips, Array(3).fill(motion.grips[0]), 'the toes stay planted through the crest lift')
    assert.equal(await preview.locator('.celebration-flash').isVisible(), false, 'the cockatiel lands without a flash')
    assert.ok(motion.width >= 200, 'the cockatiel has a prominent silhouette on a phone')
    const stage = preview.locator('.result-sheet-stage')
    assert.equal(await stage.evaluate(element => getComputedStyle(element).overflowX), 'hidden',
      'the cockatiel cannot turn the result into a horizontal pan surface')
    const stageBox = await stage.boundingBox()
    assert.ok(stageBox)
    await page.mouse.move(stageBox.x + stageBox.width / 2, stageBox.y + stageBox.height / 2)
    await page.mouse.wheel(500, 0)
    await page.waitForTimeout(150)
    assert.equal(await stage.evaluate(element => element.scrollLeft), 0)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    for (const viewport of [{ width: 390, height: 844 }, { width: 812, height: 375 }]) {
      await page.setViewportSize(viewport)
      const birdBox = await cockatiel.boundingBox()
      const cardBox = await card.boundingBox()
      assert.ok(birdBox && cardBox && birdBox.y >= 0
        && Math.abs(birdBox.y + birdBox.height - cardBox.y) <= 1.5
        && Math.abs(birdBox.x + birdBox.width / 2 - cardBox.x - cardBox.width / 2) <= 1,
      'the cockatiel is perched on the results card after a layout change')
    }
    await preview.getByRole('button', { name: 'Close' }).click()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await previewButton.click()
    assert.equal(await preview.getAttribute('data-phase'), 'results')
    assert.equal(await cockatiel.count(), 0, 'reduced motion skips the cockatiel')
    await preview.getByRole('button', { name: 'Close' }).click()
    await deviceSettings.getByRole('button', { name: 'Close' }).click()

    // Completing a challenge used to navigate to the leaderboard before the
    // completion had been posted, so the board opened without the player's
    // time. Delay the progress POST and check that Leaderboard still
    // waits for the result and shows the viewer's row.
    const finishContext = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { 'X-Aviarium-Test-Now': clock.day } })
    await finishContext.addCookies([{ name: 'aviarium-test', value: token3, url: origin }])
    const finishPage = await finishContext.newPage()
    await finishPage.route('**/api/progress', async route => {
      if (route.request().method() === 'POST') await delay(3000)
      await route.continue()
    })
    await finishPage.goto(origin + '/challenges', { waitUntil: 'networkidle' })
    const finishSlot = finishPage.locator('.challenge-slot').filter({ hasText: 'Sudoku' })
    await finishSlot.getByRole('button', { name: /Start Sudoku challenge/ }).click()
    await finishPage.waitForURL(/\/challenges\/[^/]+\/sudoku\/play$/, { timeout: 10000 })
    const finishFrame = await sudokuRuntimeFrame(finishPage)
    assert.equal(await finishFrame.getByRole('button', { name: 'Auto notes', exact: true }).count(), 0,
      'a mandatory challenge restriction overrides the captured Auto notes preference')
    await finishPage.getByRole('button', { name: /Auto solve/ }).click()
    await finishPage.getByRole('button', { name: 'Show Challenges', exact: true }).waitFor({ state: 'visible', timeout: 10000 })
    const leaderboardButton = finishPage.getByRole('button', { name: 'Leaderboard', exact: true })
    await leaderboardButton.waitFor({ state: 'visible', timeout: 10000 })
    await leaderboardButton.click()
    await finishPage.waitForURL(/\/challenges\/[^/]+\/sudoku$/, { timeout: 10000 })
    const youRow = finishPage.locator('.challenge-board .leaderboard-table tr[data-you="true"]')
    await youRow.waitFor({ timeout: 5000 })
    assert.match(await youRow.innerText(), /\d+:\d{2}/, 'the completed challenge time appears on its leaderboard')

    // Opening the finished puzzle from the Challenges screen itself returns
    // there, not to a synthetic day page.
    await finishPage.goto(origin + '/challenges', { waitUntil: 'networkidle' })
    const completedSlot = finishPage.locator('.challenge-completed .challenge-slot').filter({ hasText: 'Sudoku' })
    await completedSlot.getByRole('button', { name: /View your finished Sudoku puzzle/ }).click()
    await finishPage.waitForURL(/\/challenges\/[^/]+\/sudoku\/finished$/, { timeout: 10000 })
    await sudokuRuntimeFrame(finishPage)
    assert.equal(await finishPage.locator('.result-sheet-overlay').count(), 0,
      'a reviewed finish is the final board, not a new end screen')
    await finishPage.getByRole('button', { name: 'Back', exact: true }).click()
    await finishPage.waitForURL(url => new URL(url).pathname === '/challenges', { timeout: 10000 })
    await finishContext.close()

    // The completed daily-challenge result sheet must show the actual daily
    // board: the top three, then the viewer's own place with one neighbour on
    // each side. Token 2 posts 0:10 and eight more players post 0:01–0:08 to
    // the same Nonograms challenge. Token 4 then finishes in 0:09, placing
    // ninth, so the sheet must show ranks 1, 2, 3 and then 8, 9, 10.
    const rankingStart = await request('/api/challenges/slots/' + nonograms.id + '/start',
      { method: 'POST', headers: headers2, body: {}, now: clock.day })
    const rankingSolution = solveByDeduction(rankingStart.slot.level.content)
    assert.ok(rankingSolution, 'the ranked Nonograms challenge has a deduction solution')
    const rankingDone = await request('/api/progress', {
      method: 'POST', headers: headers2, now: clock.day,
      body: nonogramCompletion(rankingStart, rankingSolution.cells, 10_000, clock.day),
    })
    assert.equal(rankingDone.challenge.status, 'completed')
    assert.equal(rankingDone.challenge.ranked, true)
    for (let index = 1; index <= 8; index++) {
      const headers = await createTestUser()
      const fasterStart = await request('/api/challenges/slots/' + nonograms.id + '/start',
        { method: 'POST', headers, body: {}, now: clock.day })
      const fasterDone = await request('/api/progress', {
        method: 'POST', headers, now: clock.day,
        body: nonogramCompletion(fasterStart, rankingSolution.cells, index * 1000, clock.day),
      })
      assert.equal(fasterDone.challenge.status, 'completed')
      assert.equal(fasterDone.challenge.ranked, true)
    }
    const rankingContext = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { 'X-Aviarium-Test-Now': clock.day } })
    await rankingContext.addCookies([{ name: 'aviarium-test', value: token4, url: origin }])
    const rankingPage = await rankingContext.newPage()
    await rankingPage.goto(origin + '/challenges', { waitUntil: 'networkidle' })
    const rankingSlot = rankingPage.locator('.challenge-slot').filter({ hasText: 'Nonograms' })
    await rankingSlot.getByRole('button', { name: /Start Nonograms challenge/ }).click()
    await rankingPage.waitForURL(/\/challenges\/[^/]+\/nonograms\/play$/, { timeout: 10000 })
    // Let the in-game clock reach 0:09, then complete immediately so the
    // recorded active time places the viewer ninth, between 0:08 and 0:10.
    const rankingFrame = await nonogramRuntimeFrame(rankingPage)
    await rankingFrame.locator('.cds-gameplay-header-time').filter({ hasText: '0:09' }).waitFor({ timeout: 20000 })
    await rankingPage.getByRole('button', { name: /Auto solve/ }).click()
    const rankedSheet = rankingPage.locator('.result-sheet-overlay')
    await rankedSheet.locator('.result-leaderboard-row').nth(5).waitFor({ timeout: 15000 })
    assert.equal((await rankedSheet.locator('.result-primary strong').innerText()).trim(), '0:09',
      'the completed run is 0:09')
    const rankedRows = await rankedSheet.locator('.result-leaderboard-row').evaluateAll(rows => rows.map(row => ({
      rank: row.querySelector('.result-leaderboard-rank')?.textContent?.trim(),
      value: row.querySelector('.result-leaderboard-value')?.textContent?.trim(),
      you: row.getAttribute('data-you') === 'true',
    })))
    assert.deepEqual(rankedRows, [
      { rank: '1', value: '0:01', you: false },
      { rank: '2', value: '0:02', you: false },
      { rank: '3', value: '0:03', you: false },
      { rank: '8', value: '0:08', you: false },
      { rank: '9', value: '0:09', you: true },
      { rank: '10', value: '0:10', you: false },
    ], 'the result sheet shows the top three and the ninth-place viewer neighbourhood')
    assert.equal(await rankedSheet.locator('.result-leaderboard-gap').count(), 1,
      'a divider separates the top three from the viewer neighbourhood')
    assert.match(await rankedSheet.locator('.result-leaderboard-head').innerText(), /daily challenge leaderboard/i,
      'the result sheet identifies the daily challenge board, not the general game board')
    assert.equal(await rankedSheet.locator('.result-leaderboard').getByText('This run', { exact: true }).count(), 0,
      'the result sheet does not label the current run')
    await rankingContext.close()

    // Continue only offers a daily challenge that is still open. Token 3 has
    // finished Sudoku, so the library shows the remaining Nonograms challenge;
    // finishing that too must leave no completed daily card behind.
    const continueContext = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { 'X-Aviarium-Test-Now': clock.day } })
    await continueContext.addCookies([{ name: 'aviarium-test', value: token3, url: origin }])
    const continuePage = await continueContext.newPage()
    await continuePage.goto(origin + '/', { waitUntil: 'networkidle' })
    const dailyCard = continuePage.locator('.continue-item-daily')
    await dailyCard.waitFor({ timeout: 10000 })
    assert.match(await dailyCard.innerText(), /Nonograms/, 'the open challenge is offered first')
    await dailyCard.getByRole('button', { name: 'View challenges', exact: true }).click()
    await continuePage.waitForURL(url => url.pathname === '/challenges', { timeout: 10000 })
    await continuePage.getByRole('heading', { name: 'Challenges', exact: true }).waitFor()
    await continuePage.getByRole('button', { name: 'Start Nonograms challenge', exact: true }).waitFor()
    await continuePage.goto(origin + '/', { waitUntil: 'networkidle' })
    const nonogramStart = await request('/api/challenges/slots/' + nonograms.id + '/start',
      { method: 'POST', headers: headers3, body: {}, now: clock.day })
    const nonogramSolution = solveByDeduction(nonogramStart.slot.level.content)
    assert.ok(nonogramSolution, 'the Nonograms challenge has a deduction solution')
    const nonogramDone = await request('/api/progress', {
      method: 'POST', headers: headers3, now: clock.day,
      body: nonogramCompletion(nonogramStart, nonogramSolution.cells, 3000, clock.day),
    })
    assert.equal(nonogramDone.challenge.status, 'completed')
    await continuePage.reload({ waitUntil: 'networkidle' })
    assert.equal(await continuePage.locator('.continue-item-daily').count(), 0,
      'a completed daily challenge leaves the Continue row')
    assert.equal(await continuePage.locator('.continue-games').count(), 0,
      'the Continue row disappears when it has no cards')
    await continueContext.close()

    if (process.env.AVIARIUM_SCREENSHOTS)
      await page.screenshot({ path: process.env.AVIARIUM_SCREENSHOTS + '/challenges-smoke.png', fullPage: true })
  } finally {
    await db.end()
  }
} finally {
  if (browser) await browser.close()
  if (app.exitCode === null && app.signalCode === null) {
    const exited = once(app, 'exit')
    app.kill('SIGTERM')
    await exited
  }
}
console.log('Challenge lifecycle checks passed: two slots, one attempt, active time, late close, history, replay, finished review and badge.')
