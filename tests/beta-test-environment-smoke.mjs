import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import { chromium } from 'playwright'
import { createMinesweeperAttempt, quickMinesweeper } from '../dist/packages/game-minesweeper/src/contracts.js'
import { applyMinesweeperMove, areaOf, encodeMove, initialMinesweeperState, sortedCells } from '../dist/packages/game-minesweeper/src/rules.js'
import { formatSeedCode } from '../dist/packages/game-sdk/src/seed-code.js'

const database = process.env.AVIARIUM_BETA_TEST_DATABASE_URL
if (!database) throw new Error('Set AVIARIUM_BETA_TEST_DATABASE_URL.')
const port = process.env.AVIARIUM_BETA_TEST_PORT || '4195'
const origin = 'http://127.0.0.1:' + port
const app = spawn(process.execPath, ['dist/apps/server/src/app.js'], {
  env: { ...process.env, DATABASE_URL: database, HOST: '127.0.0.1', PORT: port, PUBLIC_ORIGIN: origin,
    TEST_ENVIRONMENT: 'true', LOGIN_ENABLED: 'false', TZ: 'UTC' },
  stdio: 'inherit',
})
const digest = value => createHash('sha256').update(value).digest('hex')

let browser
let db
try {
  for (let attempt = 0; ; attempt++) {
    if ((await fetch(origin + '/health/ready').catch(() => undefined))?.ok) break
    if (app.exitCode !== null || app.signalCode !== null || attempt >= 60)
      throw new Error('The beta test server did not start.')
    await delay(200)
  }

  db = new pg.Client({ connectionString: database })
  await db.connect()
  const token = randomUUID()
  const { rows: [user] } = await db.query(
    "INSERT INTO users(issuer,subject,name,role) VALUES ('aviarium:test',$1,'Beta Tester','user') RETURNING id",
    [token])
  await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
    [digest(token), user.id])

  browser = await chromium.launch({ executablePath: process.env.AVIARIUM_CHROMIUM })
  const context = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 } })
  await context.addCookies([{ name: 'aviarium-test', value: token, url: origin }])
  const level = quickMinesweeper('beta-leaderboard-fixture', 'easy')
  const { content, seed, generatorVersion: version } = level
  const area = areaOf(content)
  let state = initialMinesweeperState()
  const moves = []
  for (let cell = 0; cell < area && !state.won; cell++) {
    if (state.mines.has(cell) || state.revealed.has(cell)) continue
    state = applyMinesweeperMove(content, seed, version, 'easy', state, { kind: 'reveal', cell })
    moves.push(encodeMove('reveal', cell, area))
  }
  assert.ok(state.won)
  const completion = await context.request.post(origin + '/api/progress', { headers: { Origin: origin }, data: {
    sessionId: randomUUID(), mutationId: randomUUID(), baseRevision: 0, archived: false,
    data: { ...createMinesweeperAttempt(level), moves, firstClick: state.firstClick,
      mines: sortedCells(state.mines), revealed: sortedCells(state.revealed),
      elapsedMs: 42_000, completed: true, completedAt: Date.now(), won: true },
    quickPlay: { seed, version, difficulty: 'easy' },
  } })
  assert.ok(completion.ok(), await completion.text())
  const page = await context.newPage()
  await page.goto(origin, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'Game library' }).waitFor()
  const testIndex = await (await fetch(origin + '/')).text()
  assert.match(testIndex, /href="\/manifest-test\.webmanifest"/, 'test mode links the test manifest')
  assert.match(testIndex, /href="\/aviarium-test\.svg"/, 'test mode serves a test favicon')
  assert.match(testIndex, /href="\/icon-192-test\.png"/, 'test mode serves a test Apple touch icon')
  assert.match(testIndex, /name="apple-mobile-web-app-title" content="Aviarium Test"/)
  const testManifest = await (await fetch(origin + '/manifest-test.webmanifest')).json()
  assert.equal(testManifest.name, 'Aviarium Test')
  assert.equal(testManifest.short_name, 'Aviarium Test')
  assert.deepEqual(testManifest.icons.map(icon => icon.src), ['/icon-192-test.png', '/icon-512-test.png'])
  assert.ok(await page.locator('img[src="/aviarium-test.svg"]').count() >= 1, 'the test app shows the test icon')
  // The four-column icon layout names each tile, making the beta game easy to
  // assert without matching card copy. Zip is stable now; Minesweeper remains
  // the beta game this test toggles.
  const layoutToggle = page.getByRole('button', { name: /^Library layout:/ })
  await layoutToggle.click()
  await layoutToggle.click()
  assert.equal(await page.locator('.library').getAttribute('data-library-layout'), 'icons')
  const titles = page.locator('.game-list .game-app-tile-title')
  await page.locator('.game-list .game-app-tile-title', { hasText: 'Minesweeper' }).waitFor()
  assert.ok((await titles.allTextContents()).includes('Minesweeper'), 'test mode shows the beta Minesweeper tile by default')
  assert.ok((await titles.allTextContents()).includes('Zip'), 'the promoted Zip tile is always visible')

  const betaSwitch = page.getByRole('switch', { name: 'Show beta games' })
  const openAccountSettings = async () => {
    await page.getByRole('button', { name: 'Account menu' }).click()
    await page.getByRole('button', { name: 'Account settings', exact: true }).click()
  }
  await openAccountSettings()
  assert.equal(await betaSwitch.isChecked(), true, 'test mode defaults the beta preference on')
  await page.getByRole('button', { name: 'Close' }).click()
  await page.goto(origin + '/leaderboards')
  const betaCard = page.locator('.leaderboard-game-card').filter({ has: page.getByRole('heading', { name: 'Minesweeper' }) })
  const stableCard = page.locator('.leaderboard-game-card').filter({ has: page.getByRole('heading', { name: 'Zip' }) })
  const betaStats = page.locator('.leaderboard-stat[href*="/games/minesweeper/"]')
  await betaCard.waitFor()
  await betaStats.first().waitFor()
  await openAccountSettings()

  const disabledPreference = page.waitForResponse(response =>
    response.url().endsWith('/api/preferences') && response.request().method() === 'PATCH')
  await betaSwitch.uncheck()
  await disabledPreference
  await page.getByRole('button', { name: 'Close' }).click()
  await betaCard.waitFor({ state: 'detached' })
  await stableCard.waitFor()
  await page.locator('.leaderboard-player').getByText('No posted results').waitFor()
  assert.equal(await betaStats.count(), 0, 'previous beta results are excluded from Your play')

  const betaLeaderboard = '/games/minesweeper/leaderboards'
  for (const path of [betaLeaderboard, betaLeaderboard + '/board/quick%3Aeasy']) {
    await page.goto(origin + path, { waitUntil: 'networkidle' })
    await page.getByRole('heading', { name: 'Standings unavailable.' }).waitFor()
  }
  await page.goto(origin + '/games/minesweeper', { waitUntil: 'networkidle' })
  assert.equal(await page.locator('a[href="' + betaLeaderboard + '"]').count(), 0, 'the beta game menu hides its leaderboard link')
  await page.goto(origin, { waitUntil: 'networkidle' })
  await page.locator('.game-list .game-app-tile-title', { hasText: 'Minesweeper' }).waitFor({ state: 'detached' })
  assert.ok((await titles.allTextContents()).includes('Zip'),
    'the promoted Zip tile stays visible after opting out of beta games')

  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'Game library' }).waitFor()
  await titles.first().waitFor()
  assert.equal((await titles.allTextContents()).includes('Minesweeper'), false,
    'an explicit opt-out is restored after reload')
  assert.ok((await titles.allTextContents()).includes('Zip'),
    'the promoted Zip tile is still visible after reload')
  await openAccountSettings()
  assert.equal(await betaSwitch.isChecked(), false, 'the opt-out is persisted')

  const enabledPreference = page.waitForResponse(response =>
    response.url().endsWith('/api/preferences') && response.request().method() === 'PATCH')
  await betaSwitch.check()
  await enabledPreference
  await page.getByRole('button', { name: 'Close' }).click()
  await page.locator('.game-list .game-app-tile-title', { hasText: 'Minesweeper' }).waitFor()
  await page.goto(origin + '/leaderboards')
  await betaCard.waitFor()
  await betaStats.first().waitFor()

  // Play Seed prepares the code in the runtime; Auto Solve then completes the
  // run through the normal result and leaderboard paths in test mode.
  const seedCode = formatSeedCode({
    game: 'minesweeper', version: 3, seed: 'e.auto-smoke', board: { difficulty: 'easy' }, options: {},
  })
  await page.goto(origin + '/games/minesweeper/seed?code=' + encodeURIComponent(seedCode), { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Start puzzle', exact: true }).click()
  const runtimeHandle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
    { state: 'attached', timeout: 20000 })
  const gameFrame = await runtimeHandle.contentFrame()
  if (!gameFrame) throw new Error('The Minesweeper runtime frame is unavailable.')
  await gameFrame.locator('.minesweeper-play').waitFor({ timeout: 20000 })
  assert.match(await gameFrame.locator('.cds-gameplay-header').innerText(), /Minesweeper/)
  assert.match(await gameFrame.locator('.cds-gameplay-header-subtitle').innerText(), /Easy/)
  await page.getByRole('button', { name: 'Auto solve', exact: true }).click()
  await page.locator('.result-sheet-overlay').waitFor()
  await page.getByRole('heading', { name: 'Board cleared!' }).waitFor()
  await page.goto(origin + '/games/minesweeper/leaderboards/board/quick%3Aeasy', { waitUntil: 'networkidle' })
  await page.locator('.leaderboard-tag').filter({ hasText: 'Flags: 0' }).first().waitFor({ timeout: 20000 })
  console.log('Passed test-mode beta defaults, opt-out, persistence, leaderboard visibility, Play Seed, Auto Solve and the Flags fact.')
} finally {
  await browser?.close()
  if (app.exitCode === null && app.signalCode === null) {
    const exited = once(app, 'exit')
    app.kill('SIGTERM')
    await exited
  }
  await db?.end()
}
