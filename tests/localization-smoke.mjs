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

async function waitForOpenHintSaved(page) {
  await page.waitForFunction(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('aviarium')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      const rows = await new Promise((resolve, reject) => {
        const request = database.transaction('sessions', 'readonly').objectStore('sessions').getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      return rows.some(row => row.data?.game === 'sudoku' && row.data?.hintState?.open === true)
    } finally {
      database.close()
    }
  })
}
async function sudokuRuntimeFrame(page) {
  const handle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
    { state: 'attached', timeout: 20000 })
  const frame = await handle.contentFrame()
  if (!frame) throw new Error('The Sudoku runtime frame is unavailable.')
  await frame.locator('.sudoku-play').waitFor({ timeout: 20000 })
  return frame
}
async function sudokuGuideFrame(page, demo) {
  const handle = await page.waitForSelector('.cartridge-guide-example[data-demo="' + demo +
    '"] iframe.cartridge-frame', { state: 'attached', timeout: 20000 })
  const frame = await handle.contentFrame()
  if (!frame) throw new Error('The Sudoku guide frame is unavailable: ' + demo)
  await frame.locator('.sudoku-guide-runtime').waitFor({ timeout: 20000 })
  return frame
}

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
  const guideFrame = await sudokuGuideFrame(page, 'first-move')
  const example = guideFrame.getByRole('group', { name: 'Kies het ontbrekende cijfer' })
  await example.getByRole('button', { name: '7', exact: true }).click()
  await guideFrame.getByText('Precies. De rij bevat nu alle cijfers van 1 tot en met 9.').waitFor()
  // Dutch held-number copy can be taller than the old fixed guide example.
  // The isolated example must grow, with no nested scroll inside it.
  const heldGuide = page.locator('.cartridge-guide-example[data-demo="held-digit"]')
  await heldGuide.scrollIntoViewIfNeeded()
  const heldFrame = await sudokuGuideFrame(page, 'held-digit')
  await page.waitForTimeout(300)
  const heldMetrics = await heldGuide.evaluate(element => {
    const guide = element.querySelector('.cartridge-guide-frame')
    const iframe = guide?.querySelector('iframe')
    return {
      frameOverflow: guide ? getComputedStyle(guide).overflowY : null,
      iframeHeight: iframe?.getBoundingClientRect().height ?? 0,
    }
  })
  const heldDocument = await heldFrame.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
    bodyOverflow: getComputedStyle(document.body).overflowY,
  }))
  assert.equal(heldMetrics.frameOverflow, 'visible')
  assert.equal(heldDocument.bodyOverflow, 'visible')
  assert.ok(heldMetrics.iframeHeight > 0)
  assert.ok(heldDocument.scrollHeight <= heldDocument.clientHeight + 1,
    'the Dutch held-number guide example has no nested scroll')
  assert.ok(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight),
    'the guide page itself scrolls normally')
  const budgies = (await (await player.request.get(origin + '/api/games/sudoku/packs')).json())
    .find(pack => pack.id === 'budgies')
  await page.goto(origin + '/games/sudoku/packs/budgies/' + budgies.revision + '/chapters/chapter-1')
  await page.getByRole('button', { name: 'Spelen: Zitstok in de tuin' }).click()
  let runtime = await sudokuRuntimeFrame(page)
  await runtime.getByRole('heading', { name: 'Sudoku', level: 1 }).waitFor()
  await runtime.locator('.cds-gameplay-header-subtitle').filter({ hasText: 'Zitstok in de tuin' }).waitFor()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.waitForFunction(async () => {
    for (const name of await caches.keys()) {
      if (!name.startsWith('aviarium-game-sudoku-')) continue
      if (await caches.match('/__aviarium/last-played', { cacheName: name })) return true
    }
    return false
  })
  const board = runtime.getByLabel('Sudokubord', { exact: true })
  const firstCell = board.locator('button').first()
  await firstCell.waitFor()
  await runtime.getByRole('button', { name: 'Notities', exact: true }).click()
  await firstCell.press('1')
  await firstCell.getByText('1', { exact: true }).waitFor()
  const before = await board.locator('button').allTextContents()
  assert.equal(before.length, 81)
  await runtime.getByRole('button', { name: 'Hint', exact: true }).click()
  await runtime.locator('.cds-hint-panel').waitFor()
  assert.match(await runtime.locator('.cds-hint-trigger').getAttribute('aria-label'), /Hint, stap 1 van 3/)
  // Wait until the open hint is persisted before navigating away and switching language.
  await waitForOpenHintSaved(page)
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
  runtime = await sudokuRuntimeFrame(page)
  await runtime.locator('.cds-hint-panel').waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  await runtime.getByRole('button', { name: 'Close hint' }).click()
  await runtime.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  await runtime.getByRole('heading', { name: 'Sudoku', level: 1 }).waitFor()
  await runtime.locator('.cds-gameplay-header-subtitle').filter({ hasText: 'Garden Perch' }).waitFor()
  assert.deepEqual(await runtime.getByLabel('Sudoku board', { exact: true }).locator('button').allTextContents(), before)
  const hintTrigger = runtime.locator('.cds-hint-trigger')
  await hintTrigger.waitFor()
  await hintTrigger.click()
  await runtime.locator('.cds-hint-panel').waitFor()
  assert.equal(await runtime.locator('.cds-hint-dots .cds-hint-dot').count(), 3)
  assert.match(await runtime.locator('.cds-hint-trigger').getAttribute('aria-label'), /Hint, step 1 of 3/)
  assert.equal(await runtime.getByRole('button', { name: 'Close hint' }).count(), 1)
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
