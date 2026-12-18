import { chooseBrand } from './brand-select.mjs'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'

const database = process.env.AVIARIUM_I18N_TEST_DATABASE_URL
if (!database) throw new Error('Set AVIARIUM_I18N_TEST_DATABASE_URL to a disposable PostgreSQL database.')
const port = Number(process.env.AVIARIUM_I18N_TEST_PORT || 4194)
const origin = 'http://127.0.0.1:' + port
Object.assign(process.env, {
  DATABASE_URL: database, LOGIN_ENABLED: 'false', TEST_ENVIRONMENT: 'true',
  PUBLIC_ORIGIN: origin, HOST: '127.0.0.1', AVIARIUM_ENABLED_LOCALES: 'en,nl',
})

const { migrate } = await import('../dist/apps/server/src/migrate.js')
const { makeApp } = await import('../dist/apps/server/src/app.js')
const { pool } = await import('../dist/apps/server/src/config.js')

let app, browser
try {
  await migrate()
  app = await makeApp()
  await app.listen({ host: '127.0.0.1', port })
  browser = await chromium.launch({ executablePath: process.env.AVIARIUM_CHROMIUM })
  const admin = await browser.newContext({ locale: 'nl-NL' })
  const player = await browser.newContext({ locale: 'en-US' })
  const json = { Origin: origin, 'Content-Type': 'application/json' }
  for (const [context, role] of [[admin, 'admin'], [player, 'user']]) {
    const response = await context.request.post(origin + '/api/auth/test-role', { headers: json, data: { role } })
    assert.equal(response.status(), 204)
  }

  const page = await admin.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error))
  await page.goto(origin)
  await page.getByRole('heading', { name: 'Spellenbibliotheek' }).waitFor()
  await page.getByRole('button', { name: /Accountmenu/ }).click()
  await page.getByRole('button', { name: 'Apparaatinstellingen' }).click()
  await page.getByRole('dialog', { name: 'Apparaatinstellingen' }).waitFor()
  assert.equal(await page.getByLabel('Taal', { exact: true }).count(), 0)
  await page.getByRole('button', { name: 'Sluiten', exact: true }).click()

  await page.goto(origin + '/games/sudoku/how-to')
  await page.getByRole('heading', { name: 'Zo speel je Sudoku' }).waitFor()
  await page.getByRole('heading', { name: 'Het doel' }).waitFor()
  const example = page.getByRole('group', { name: 'Kies het ontbrekende cijfer' })
  await example.getByRole('button', { name: '7', exact: true }).click()
  await page.getByText('Precies. De rij bevat nu alle cijfers van 1 tot en met 9.').waitFor()
  const budgies = (await (await player.request.get(origin + '/api/games/sudoku/packs')).json())
    .find(pack => pack.id === 'budgies')
  await page.goto(origin + '/games/sudoku/packs/budgies/' + budgies.revision + '/chapters/chapter-1')
  await page.getByRole('button', { name: 'Spelen: Zitstok in de tuin' }).click()
  await page.getByRole('heading', { name: 'Zitstok in de tuin' }).waitFor()
  assert.equal(await page.locator('.pack-play .play-heading .eyebrow').count(), 0)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.waitForFunction(async () => Boolean(await caches.match('/__aviarium/last-played', { cacheName: 'aviarium-game-sudoku' })))
  const board = page.getByLabel('Sudokubord', { exact: true })
  const firstCell = board.locator('button').first()
  await firstCell.waitFor()
  await page.getByRole('button', { name: 'Notities', exact: true }).click()
  await firstCell.press('1')
  await firstCell.getByText('1', { exact: true }).waitFor()
  const before = await board.locator('button').allTextContents()
  assert.equal(before.length, 81)
  await page.getByRole('button', { name: 'Hint', exact: true }).click()
  assert.equal(await page.getByRole('button', { name: 'Accountinstellingen', exact: true }).count(), 0)
  await admin.setOffline(false)
  await page.goto(origin)
  await page.getByRole('heading', { name: 'Spellenbibliotheek' }).waitFor()
  await admin.setOffline(true)
  await page.getByRole('button', { name: /Accountmenu/ }).click()
  await page.getByRole('button', { name: 'Accountinstellingen', exact: true }).click()
  await chooseBrand(page, 'Taal', 'en')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  const savedPuzzle = page.getByRole('region', { name: 'Continue' }).getByRole('listitem')
    .filter({ hasText: 'Garden Perch' })
  await savedPuzzle.getByRole('button', { name: 'Resume', exact: true }).click()
  await page.getByRole('heading', { name: 'Garden Perch', level: 1 }).waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  assert.deepEqual(await page.getByLabel('Sudoku board', { exact: true }).locator('button').allTextContents(), before)
  await page.locator('.hint-trigger:not([disabled])').waitFor()
  await page.getByRole('button', { name: 'Hint', exact: true }).click()
  await page.locator('.hint-drawer[data-open=true]').waitFor()
  await page.locator('.hint-drawer').getByText(/Hint/).first().waitFor()
  assert.deepEqual(errors, [])
  await admin.setOffline(false)
  let remoteLocale
  for (let attempt = 0; attempt < 30 && remoteLocale !== 'en'; attempt++) {
    const progress = await admin.request.get(origin + '/api/progress')
    assert.equal(progress.status(), 200)
    remoteLocale = (await progress.json()).prefs.data.locale
    if (remoteLocale !== 'en') await delay(200)
  }
  assert.equal(remoteLocale, 'en')
  assert.equal((await (await player.request.get(origin + '/api/progress')).json()).prefs.data.locale, undefined)

  await page.goto(origin)
  await page.getByRole('heading', { name: 'Game library', exact: true }).waitFor()
  let hungSessionChecks = 0
  await page.route('**/api/me', () => {
    hungSessionChecks += 1
    return new Promise(() => {})
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.library').waitFor({ timeout: 8000 })
  assert.ok(hungSessionChecks > 0, 'the reload attempted the session check')
  assert.equal(await page.getByRole('status').filter({ hasText: 'Checking session' }).count(), 0,
    'a hanging session check falls back to the cached session')
  await page.unroute('**/api/me')

  const anotherDevice = await browser.newContext({ locale: 'nl-NL',
    storageState: { cookies: await admin.cookies(), origins: [] } })
  const anotherPage = await anotherDevice.newPage()
  await anotherPage.goto(origin)
  await anotherPage.getByRole('heading', { name: 'Game library', exact: true }).waitFor()
  assert.equal(await anotherPage.locator('html').getAttribute('lang'), 'en')
  console.log('Passed offline language switching, localized guide content, synced language preference, and a hanging session check falling back to the cached session.')
} finally {
  await Promise.allSettled([app?.close(), browser?.close()])
  await pool.end()
}
