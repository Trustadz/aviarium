import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import { chromium } from 'playwright'

process.on('unhandledRejection', error => { console.error(error); process.exit(1) })

const database = process.env.AVIARIUM_ZIP_TEST_DATABASE_URL
if (!database) throw new Error('Set AVIARIUM_ZIP_TEST_DATABASE_URL.')
const port = process.env.AVIARIUM_ZIP_TEST_PORT || '4403'
const origin = 'http://127.0.0.1:' + port
const app = spawn(process.execPath, ['dist/apps/server/src/app.js'], {
  env: { ...process.env, DATABASE_URL: database, HOST: '127.0.0.1', PORT: port, PUBLIC_ORIGIN: origin,
    TEST_ENVIRONMENT: 'true', LOGIN_ENABLED: 'false', CHALLENGES_ENABLED: 'false', TZ: 'UTC' },
  stdio: 'inherit',
})
const digest = value => createHash('sha256').update(value).digest('hex')
const playerToken = randomUUID()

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

let browser
let db
try {
  for (let attempt = 0; ; attempt++) {
    if ((await fetch(origin + '/health/ready').catch(() => undefined))?.ok) break
    if (app.exitCode !== null || app.signalCode !== null || attempt >= 60)
      throw new Error('The Zip test server did not start.')
    await delay(200)
  }
  db = new pg.Client({ connectionString: database })
  await db.connect()
  for (let attempt = 0; ; attempt += 1) {
    try {
      const { rows: [user] } = await db.query(
        "INSERT INTO users(issuer,subject,name,role) VALUES ('aviarium:test',$1,$2,'user') RETURNING id",
        ['Zip Player', 'Zip Player'])
      await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
        [digest(playerToken), user.id])
      break
    } catch (error) {
      if (error?.code !== '42P01' || attempt >= 40) throw error
      await delay(200)
    }
  }

  console.log('Zip smoke: setup complete')
  browser = await chromium.launch({ executablePath: process.env.AVIARIUM_CHROMIUM, args: ['--no-sandbox'] })
  const context = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 393, height: 852 },
    isMobile: true, hasTouch: true, colorScheme: 'light' })
  await context.addCookies([{ name: 'aviarium-test', value: playerToken, url: origin }])
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))

  async function runtimeFrame() {
    const handle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
      { state: 'attached', timeout: 20_000 })
    const frame = await handle.contentFrame()
    if (!frame) throw new Error('The Zip runtime frame is unavailable.')
    await frame.locator('.zip-play').waitFor({ timeout: 20_000 })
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
    return rows.filter(row => row.data?.game === 'zip' && row.data?.level === levelId &&
      (completed === undefined || Boolean(row.data?.completed) === completed))
      .sort((left, right) => (right.updated ?? 0) - (left.updated ?? 0))[0]
  }

  await page.goto(origin + '/games/zip', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Zip', level: 1 }).waitFor()
  const zipMenu = page.getByRole('navigation', { name: 'Zip menu' })
  await zipMenu.getByRole('link', { name: 'Play a seed', exact: true }).waitFor()
  await zipMenu.getByRole('link', { name: 'Leaderboards', exact: true }).waitFor()
  await zipMenu.getByRole('link', { name: 'Game settings', exact: true }).waitFor()
  await zipMenu.getByRole('link', { name: 'How to play', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Start puzzle', exact: true }).click()
  let frame = await runtimeFrame()
  const board = frame.getByRole('group', { name: 'Zip board', exact: true })
  await board.waitFor()
  assert.equal(await frame.locator('.cds-gameplay-header h1').innerText(), 'Zip')
  assert.equal(await frame.locator('.cds-gameplay-header-subtitle').innerText(), 'Quick Play · Medium')
  assert.deepEqual((await page.locator('.cartridge-topbar-actions button').allTextContents()).map(label => label.trim()),
    ['Auto solve', 'Reset', 'Share', 'Pause'])
  assert.equal(await frame.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(242, 239, 250)',
    'the Zip runtime keeps the current-release light background')
  assert.equal(await page.locator('main').evaluate(element => getComputedStyle(element).backgroundColor),
    'rgb(242, 239, 250)', 'the Zip platform game page keeps the current-release light background')

  const hintButton = frame.getByRole('button', { name: 'Hint', exact: true })
  await hintButton.click()
  const hinted = await until(async () => {
    const sessions = await localSessions()
    return sessions.find(row => row.data?.game === 'zip' && row.data?.hints === 1)
  }, 'the first Zip hint save')
  const levelId = hinted.data.level
  assert.equal(hinted.data.path.length, 2, 'a hint advances exactly one cell')
  assert.equal(await hintButton.isDisabled(), true, 'a used hint cools down before another hint')
  assert.equal(await hintButton.locator('.zip-hint-fill').count(), 1,
    'the cooldown is shown as a fill inside the hint button')
  assert.equal(await hintButton.evaluate(element => element.classList.contains('is-charging')), true)

  const pauseRequestedAt = await page.evaluate(() => Date.now())
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.getByRole('dialog', { name: 'Game paused' }).waitFor()
  const paused = await until(async () => {
    const row = await localSaveFor(levelId, false)
    return row && row.updated > pauseRequestedAt && row.data.hintCooldownPausedAt !== undefined ? row : undefined
  }, 'the paused Zip cooldown save')
  const pausedElapsed = paused.data.elapsedMs
  const frozenRemaining = paused.data.hintCooldownUntil - paused.data.hintCooldownPausedAt
  assert.ok(frozenRemaining > 0 && frozenRemaining <= 7_000, 'Pause freezes the hint cooldown')
  await delay(1_000)
  const stillPaused = await localSaveFor(levelId, false)
  assert.equal(stillPaused.data.elapsedMs, pausedElapsed, 'paused Zip time does not advance')
  assert.equal(stillPaused.data.hintCooldownPausedAt, paused.data.hintCooldownPausedAt,
    'paused Zip cooldown stays frozen')
  await page.getByRole('button', { name: 'Resume game' }).click()
  await page.getByRole('dialog', { name: 'Game paused' }).waitFor({ state: 'hidden' })
  const resumed = await until(async () => {
    const row = await localSaveFor(levelId, false)
    return row && row.data.hintCooldownPausedAt === undefined && row.updated > paused.updated ? row : undefined
  }, 'the resumed Zip cooldown save')
  const resumedRemaining = resumed.data.hintCooldownUntil - Date.now()
  assert.ok(Math.abs(resumedRemaining - frozenRemaining) < 1_000,
    'Resume continues the hint cooldown from the same remaining time')

  // Reset keeps the attempt, elapsed time and hint accounting.
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await page.locator('.platform-modal').getByRole('button', { name: 'Reset', exact: true }).click()
  const reset = await until(async () => {
    const row = await localSaveFor(levelId, false)
    return row && row.data.path.length === 1 && row.data.undos > hinted.data.undos ? row : undefined
  }, 'the platform Zip reset')
  assert.equal(reset.id, hinted.id, 'Reset keeps the same attempt')
  assert.equal(reset.data.hints, 1, 'Reset keeps hint accounting')
  assert.ok(reset.data.elapsedMs > pausedElapsed, 'active time resumes after Pause')

  // Test completion solves the run through the shared result lifecycle and
  // leaves the board and controls rendered but inactive.
  await page.getByRole('button', { name: 'Auto solve', exact: true }).click()
  await page.locator('.result-sheet-overlay').waitFor({ timeout: 20_000 })
  await page.getByRole('heading', { name: 'Path complete!', exact: true }).waitFor({ timeout: 20_000 })
  const completed = await until(() => localSaveFor(levelId, true), 'the completed Zip save')
  assert.equal(completed.data.hints, 1)
  assert.ok(completed.presentation?.facts?.some(fact => fact.key === 'hintsUsed' && fact.value === 1),
    'completion presentation carries the hints used')
  assert.equal(await board.getAttribute('aria-disabled'), 'true')
  assert.equal(await frame.getByRole('button', { name: 'Undo', exact: true }).isDisabled(), true)
  assert.equal(await frame.getByRole('button', { name: 'Hint', exact: true }).isDisabled(), true)
  assert.match(await page.locator('.result-sheet-overlay').innerText(), /HINTS/i)

  await page.getByRole('button', { name: 'New game', exact: true }).click()
  await page.locator('.result-sheet-overlay').waitFor({ state: 'detached', timeout: 20_000 })
  frame = await runtimeFrame()
  const newBoard = frame.getByRole('group', { name: 'Zip board', exact: true })
  await newBoard.waitFor()
  await frame.getByRole('button', { name: 'Hint', exact: true }).click()
  const newSave = await until(async () => {
    const rows = await localSessions()
    return rows.find(row => row.data?.game === 'zip' && row.data?.level !== levelId && row.data?.hints === 1)
  }, 'the new Zip attempt')
  assert.notEqual(newSave.data.level, levelId, 'New game starts a new attempt')
  assert.equal(newSave.data.completed, false)
  assert.equal(newSave.data.hints, 1)

  // Offline package restore reopens the installed cartridge and its save.
  await page.goto(origin + '/games/zip', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Zip', level: 1 }).waitFor()
  await until(async () => page.evaluate(() => Boolean(navigator.serviceWorker?.controller)),
    'service worker control for Zip', 20_000)
  await until(async () => page.evaluate(async () => {
    const keys = await caches.keys()
    return keys.some(key => key.startsWith('aviarium-game-zip-'))
  }), 'the packaged Zip download', 20_000)
  await context.setOffline(true)
  await page.goto(origin + '/games/zip', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Zip', level: 1 }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Resume', exact: true }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  const offlineFrame = await runtimeFrame()
  await offlineFrame.locator('.zip-play').waitFor({ timeout: 20_000 })
  await context.setOffline(false)

  assert.deepEqual(errors, [], 'no Zip browser page errors')
  console.log('Zip migration passed: runtime, Quick Play pool, next-step hint, pause-aware cooldown, Reset, Auto Solve completion, New game and offline restore.')
} finally {
  await browser?.close().catch(() => undefined)
  if (app.exitCode === null && app.signalCode === null) {
    const exited = once(app, 'exit')
    app.kill('SIGTERM')
    await exited
  }
  await db?.end().catch(() => undefined)
}
