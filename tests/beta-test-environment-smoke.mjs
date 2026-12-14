import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import { chromium } from 'playwright'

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
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } })
  await context.addCookies([{ name: 'aviarium-test', value: token, url: origin }])
  const page = await context.newPage()
  await page.goto(origin, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'Game library' }).waitFor()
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

  const disabledPreference = page.waitForResponse(response =>
    response.url().endsWith('/api/preferences') && response.request().method() === 'PATCH')
  await betaSwitch.uncheck()
  await disabledPreference
  await page.getByRole('button', { name: 'Close' }).click()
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
  console.log('Passed test-mode beta default, explicit opt-out, persistence, and stable Zip visibility.')
} finally {
  await browser?.close()
  if (app.exitCode === null && app.signalCode === null) {
    const exited = once(app, 'exit')
    app.kill('SIGTERM')
    await exited
  }
  await db?.end()
}
