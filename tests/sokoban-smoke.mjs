import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import { chromium } from 'playwright'

const database = process.env.AVIARIUM_SOKOBAN_TEST_DATABASE_URL
if (!database) throw new Error('Set AVIARIUM_SOKOBAN_TEST_DATABASE_URL.')
const port = process.env.AVIARIUM_SOKOBAN_TEST_PORT || '4399'
const origin = 'http://127.0.0.1:' + port
const app = spawn(process.execPath, ['dist/apps/server/src/app.js'], {
  env: { ...process.env, DATABASE_URL: database, HOST: '127.0.0.1', PORT: port, PUBLIC_ORIGIN: origin,
    TEST_ENVIRONMENT: 'true', LOGIN_ENABLED: 'false', TZ: 'UTC' },
  stdio: 'inherit',
})
const digest = value => createHash('sha256').update(value).digest('hex')

// Deterministic Easy boards from the current generator (beta; update with the
// generator version).
const solveCode = 'AVS1.eyJnYW1lIjoic29rb2JhbiIsInZlcnNpb24iOjEsInNlZWQiOiJzbW9rZS1zb2x2ZS0yIiwiYm9hcmQiOnsiZGlmZmljdWx0eSI6IkVhc3kifSwib3B0aW9ucyI6e319'
const solveMoves = ['left', 'right', 'right', 'right', 'down', 'left', 'up', 'up', 'right', 'up', 'left', 'down',
  'down', 'left', 'left', 'down', 'left', 'up']

let browser
let db
try {
  for (let attempt = 0; ; attempt++) {
    if ((await fetch(origin + '/health/ready').catch(() => undefined))?.ok) break
    if (app.exitCode !== null || app.signalCode !== null || attempt >= 60)
      throw new Error('The Sokoban test server did not start.')
    await delay(200)
  }

  db = new pg.Client({ connectionString: database })
  await db.connect()
  const token = randomUUID()
  let user
  for (let attempt = 0; ; attempt += 1) {
    try {
      ({ rows: [user] } = await db.query(
        "INSERT INTO users(issuer,subject,name,role) VALUES ('aviarium:test',$1,'Sokoban Tester','user') RETURNING id",
        [token]))
      break
    } catch (error) {
      if (error?.code !== '42P01' || attempt >= 40) throw error
      await delay(200)
    }
  }
  await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
    [digest(token), user.id])

  browser = await chromium.launch({ executablePath: process.env.AVIARIUM_CHROMIUM })
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } })
  await context.addCookies([{ name: 'aviarium-test', value: token, url: origin }])
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))

  async function openMenu() {
    await page.goto(origin + '/games/sokoban', { waitUntil: 'networkidle' })
    await page.getByRole('heading', { name: 'Sokoban', level: 1 }).waitFor()
  }

  async function startSeed(code) {
    await page.goto(origin + '/games/sokoban/seed', { waitUntil: 'networkidle' })
    await page.getByLabel('Seed code').fill(code)
    await page.getByRole('button', { name: 'Load seed' }).click()
    await page.getByRole('button', { name: 'Start puzzle' }).click()
    await page.locator('.sokoban-board').waitFor()
  }

  async function press(moves) {
    await page.locator('.sokoban-board').focus()
    for (const direction of moves) {
      await page.keyboard.press(direction === 'up' ? 'ArrowUp' : direction === 'down' ? 'ArrowDown'
        : direction === 'left' ? 'ArrowLeft' : 'ArrowRight')
    }
  }

  await openMenu()
  await page.getByRole('combobox', { name: 'Difficulty' }).click()
  await page.getByRole('option', { name: 'Genius' }).click()
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  await page.locator('.sokoban-board').waitFor()
  assert.match(await page.locator('.sokoban-heading').innerText(), /Genius/)
  assert.equal(await page.locator('.sk-entity-egg').count(), 6)
  assert.equal(await page.locator('.sk-entity-galah').count(), 1)
  const fit = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, innerWidth }))
  assert.equal(fit.width, fit.innerWidth, 'Sokoban play does not scroll horizontally on a phone')
  const centered = await page.evaluate(() => {
    const center = selector => {
      const element = document.querySelector(selector)
      const rect = element?.getBoundingClientRect()
      return rect ? rect.left + rect.width / 2 : NaN
    }
    return { play: center('.sokoban-play'), dpad: center('.sokoban-dpad'), actions: center('.sokoban-actions') }
  })
  assert.ok(Math.abs(centered.dpad - centered.play) < 2, 'the D-pad is centered on a phone')
  assert.ok(Math.abs(centered.actions - centered.play) < 2, 'the undo/reset row is centered on a phone')

  await press(['left', 'down'])
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await page.getByRole('button', { name: 'Reset', exact: true }).click()

  // Seed replay and a complete result card. First check that a swipe beginning
  // on the Reset button still moves the player instead of resetting.
  await startSeed(solveCode)
  const resetButton = page.getByRole('button', { name: 'Reset', exact: true })
  const resetBox = await resetButton.boundingBox()
  // A real touch swipe that starts over a button must move, not reset.
  const touch = await context.newCDPSession(page)
  const startX = resetBox.x + resetBox.width / 2
  const startY = resetBox.y + resetBox.height / 2
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y: startY }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: startX - 90, y: startY }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(500)
  assert.match(await page.locator('.sokoban-play .visually-hidden[aria-live="polite"]').innerText(), /1 move/)
  await touch.detach()
  await resetButton.click()
  await page.waitForTimeout(400)
  await page.mouse.move(resetBox.x + resetBox.width / 2, resetBox.y + resetBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(resetBox.x + resetBox.width / 2 - 90, resetBox.y + resetBox.height / 2, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(500)
  assert.match(await page.locator('.sokoban-play .visually-hidden[aria-live="polite"]').innerText(), /1 move/)
  assert.equal(await page.locator('.sk-entity-galah .sk-galah').first().getAttribute('data-galah'), 'left')
  await resetButton.click()
  await press(solveMoves)
  await page.waitForTimeout(1200)
  assert.equal(await page.getByRole('heading', { name: 'Puzzle solved!' }).count(), 0,
    'the result waits for the final egg animation and a two-second beat')
  await page.getByRole('heading', { name: 'Puzzle solved!' }).waitFor({ timeout: 4000 })
  assert.equal(await page.locator('.celebration-stats').count(), 0, 'only the time shows during the celebration')
  await page.getByRole('button', { name: 'Back to menu' }).waitFor({ timeout: 6000 })
  const resultText = await page.locator('body').innerText()
  assert.match(resultText, /MOVES/)
  assert.match(resultText, /UNDOS/)
  assert.doesNotMatch(resultText, /PUSHES/)
  assert.equal(await page.locator('.celebration-save').count(), 0)
  await page.getByRole('button', { name: 'Back to menu' }).click()

  // The interactive guide teaches a legal push, blocked push and undo.
  await page.goto(origin + '/games/sokoban/how-to', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Move right' }).nth(0).click()
  assert.match(await page.locator('.guide-feedback').nth(0).innerText(), /egg is in its nest/)
  await page.getByRole('button', { name: 'Move right' }).nth(1).click()
  assert.match(await page.locator('.guide-feedback').nth(1).innerText(), /hedge stops the egg/)
  await page.getByRole('button', { name: 'Move right' }).nth(2).click()
  await page.getByRole('button', { name: 'Undo' }).nth(2).click()
  assert.match(await page.locator('.guide-feedback').nth(2).innerText(), /Undo puts the egg back/)

  assert.deepEqual(errors, [])
  console.log('Passed Sokoban phone controls, seed replay, result and guide.')
} finally {
  await browser?.close()
  if (app.exitCode === null && app.signalCode === null) {
    const exited = once(app, 'exit')
    app.kill('SIGTERM')
    await exited
  }
  await db?.end()
}
