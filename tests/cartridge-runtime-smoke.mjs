import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'

const testDatabase = process.env.AVIARIUM_CARTRIDGE_TEST_DATABASE_URL
const prodDatabase = process.env.AVIARIUM_CARTRIDGE_PROD_DATABASE_URL
if (!testDatabase || !prodDatabase) {
  throw new Error('Set AVIARIUM_CARTRIDGE_TEST_DATABASE_URL and AVIARIUM_CARTRIDGE_PROD_DATABASE_URL to disposable databases.')
}
const chromiumPath = process.env.AVIARIUM_CHROMIUM || undefined
// Known solvable Easy seed for deterministic worker-backed test completion.
const solveCode = 'AVS1.eyJnYW1lIjoic29rb2JhbiIsInZlcnNpb24iOjEsInNlZWQiOiJzbW9rZS1zb2x2ZS0yIiwiYm9hcmQiOnsiZGlmZmljdWx0eSI6IkVhc3kifSwib3B0aW9ucyI6e319'
const testPort = process.env.AVIARIUM_CARTRIDGE_TEST_PORT || '4371'
const prodPort = process.env.AVIARIUM_CARTRIDGE_PROD_PORT || '4372'
mkdirSync('test-results', { recursive: true })
const profileRoot = mkdtempSync(join('test-results', 'cartridge-runtime-'))
let testServer
let prodServer

function startServer(database, port, testEnvironment) {
  const origin = 'http://127.0.0.1:' + port
  return spawn(process.execPath, ['dist/apps/server/src/app.js'], {
    env: {
      ...process.env, DATABASE_URL: database, HOST: '127.0.0.1', PORT: port, PUBLIC_ORIGIN: origin,
      LOGIN_ENABLED: testEnvironment ? 'true' : 'false', TEST_ENVIRONMENT: testEnvironment ? 'true' : 'false',
      OIDC_ISSUER: '', OIDC_CLIENT_ID: '', OIDC_CLIENT_SECRET: '', OIDC_CALLBACK_URL: '', TZ: 'UTC',
    },
    stdio: 'inherit',
  })
}

async function waitForReady(origin, server) {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    if ((await fetch(origin + '/health/ready').catch(() => undefined))?.ok) return
    if (server.exitCode !== null || server.signalCode !== null) throw new Error('The test server exited early.')
    await delay(200)
  }
  throw new Error('The test server did not start.')
}

async function stopServer(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const exited = once(server, 'exit')
  server.kill('SIGTERM')
  await Promise.race([exited, delay(5000)])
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

async function runtimeFrame(page) {
  const handle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame', { state: 'attached', timeout: 20_000 })
  const frame = await handle.contentFrame()
  if (!frame) throw new Error('The cartridge frame is unavailable.')
  await frame.locator('.sokoban-board').waitFor({ timeout: 20_000 })
  return frame
}

async function liveText(frame) { return frame.locator('.live').innerText() }

async function move(frame) {
  for (const direction of ['Move right', 'Move down', 'Move left', 'Move up', 'Move right', 'Move down']) {
    const button = frame.getByRole('button', { name: direction })
    if (await button.isEnabled()) await button.click()
    await delay(120)
    if (!(await liveText(frame)).includes('0 moves,')) return await liveText(frame)
  }
  throw new Error('No legal move was found for the runtime board.')
}

async function sessions(page) {
  return page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('aviarium')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const rows = await new Promise((resolve, reject) => {
      const request = database.transaction('sessions', 'readonly').objectStore('sessions').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    database.close()
    return rows.map(session => ({
      id: session.id, game: session.data?.game, completed: session.data?.completed,
      moves: Array.isArray(session.data?.history) ? session.data.history.length : 0,
      undos: session.data?.undos,
    }))
  })
}

async function startSokoban(page, origin, options, seed) {
  if (seed) {
    await page.goto(origin + '/games/sokoban/seed', { waitUntil: 'domcontentloaded' })
    await page.getByLabel('Seed code').fill(seed)
    await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Start puzzle' }).click()
  } else {
    await page.goto(origin + '/games/sokoban', { waitUntil: 'domcontentloaded' })
    const start = page.locator('.quick-play-start')
    await start.waitFor({ timeout: 20_000 })
    await start.click()
  }
  const frame = await runtimeFrame(page)
  const buttons = await page.locator('.cartridge-topbar button').allInnerTexts()
  assert.deepEqual(buttons.map(label => label.trim()), options.buttons)
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => getComputedStyle(element).backgroundColor),
    'rgba(0, 0, 0, 0)', 'the top bar sits directly on the page background')
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => getComputedStyle(element).borderTopWidth),
    '0px', 'the top bar has no frame border')
  assert.equal(await page.locator('.cartridge-stage').evaluate(element => getComputedStyle(element).borderTopWidth),
    '0px', 'the game screen has no frame border')
  assert.equal(await page.locator('.cartridge-stage').evaluate(element => getComputedStyle(element).borderTopLeftRadius),
    '0px', 'the game screen has square corners')
  assert.equal(await page.locator('.cartridge-stage').evaluate(element => getComputedStyle(element).backgroundColor),
    'rgba(0, 0, 0, 0)', 'the game stage has no background')
  assert.equal(await frame.evaluate(() => getComputedStyle(document.body).backgroundColor),
    options.topbarColor ?? 'rgb(255, 250, 246)', 'the runtime body uses the game surface')
  assert.equal(await frame.evaluate(() => getComputedStyle(document.getElementById('cartridge-root')).backgroundColor),
    'rgba(0, 0, 0, 0)', 'the runtime root does not paint over the game surface')
  assert.equal(await page.locator('.cartridge-topbar .cds-button--stacked').first()
    .evaluate(element => getComputedStyle(element).borderTopColor), 'rgba(0, 0, 0, 0)',
  'the top bar action buttons are borderless')
  assert.equal(await page.locator('.cartridge-topbar .cds-button--stacked').count(), buttons.length - 1,
    'only the action controls use the compact stacked icon buttons')
  assert.equal(await page.locator('.cartridge-topbar .cds-button--stacked').first()
    .evaluate(element => getComputedStyle(element).flexDirection), 'column',
  'the top bar action icons sit above their labels')
  assert.equal(await page.locator('.cartridge-topbar .cds-button--stacked').first()
    .evaluate(element => getComputedStyle(element).backgroundColor),
    options.topbarColor ?? 'rgb(255, 250, 246)', 'the action buttons consume the manifest theme colours')
  assert.equal(await page.locator('.cartridge-topbar .cds-button--primary').count(), 0,
    'Pause uses the same control treatment as the other actions')
  assert.equal(await page.locator('.cartridge-topbar-back').evaluate(element => getComputedStyle(element).flexDirection),
    'row', 'Back remains a full-size text control')
  assert.equal(await page.locator('.cartridge-topbar .cds-button-label').count(), buttons.length - 1)
  assert.ok(await page.locator('.cartridge-topbar').evaluate(element => element.getBoundingClientRect().top) <= 10,
    'the top bar sits near the top of the game frame')
  assert.equal((await frame.locator('.undo-button').innerText()).trim(), options.undoLabel)
  assert.equal(await page.locator('iframe.cartridge-frame').getAttribute('sandbox'), 'allow-scripts')
  assert.equal(await page.evaluate(() => {
    const iframe = document.querySelector('iframe.cartridge-frame')
    try { return iframe.contentDocument === null ? 'null' : 'accessible' } catch (error) { return error.name }
  }), 'null')
  const isolation = await frame.evaluate(async () => {
    const result = {}
    try { void parent.document.body; result.parentDocument = 'accessible' } catch (error) { result.parentDocument = error.name }
    try { localStorage.getItem('probe'); result.localStorage = 'accessible' } catch (error) { result.localStorage = error.name }
    try {
      if (typeof caches === 'undefined') result.caches = 'unavailable'
      else { await caches.open('probe'); result.caches = 'accessible' }
    } catch (error) { result.caches = error.name }
    try { result.serviceWorker = typeof navigator.serviceWorker } catch (error) { result.serviceWorker = error.name }
    return result
  })
  assert.equal(isolation.parentDocument, 'SecurityError')
  assert.equal(isolation.localStorage, 'SecurityError')
  assert.ok(isolation.caches !== 'accessible')
  assert.ok(isolation.serviceWorker === 'undefined' || isolation.serviceWorker === 'SecurityError')
  return frame
}

async function testEnvironmentFlow(origin) {
  const profile = join(profileRoot, 'test')
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: chromiumPath, headless: true, viewport: { width: 1280, height: 900 },
  })
  const page = context.pages()[0] ?? await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  let abortedArtwork = 0
  await context.route('**/2048-card-art-*', route => {
    abortedArtwork += 1
    return abortedArtwork === 1 ? route.abort() : route.continue()
  })
  let frame = await startSokoban(page, origin, {
    buttons: ['Back', 'Auto solve', 'Reset', 'Share', 'Pause'], undoLabel: 'Undo',
  }, solveCode)
  await until(async () => (await page.evaluate(() => Boolean(navigator.serviceWorker?.controller))), 'service worker control')
  const cache = await page.evaluate(async () => {
    const keys = await caches.keys()
    const packaged = keys.find(key => key.startsWith('aviarium-game-sokoban-'))
    if (!packaged) return { keys, packaged: undefined, files: [] }
    const files = (await (await caches.open(packaged)).keys()).map(request => new URL(request.url).pathname)
    return { keys, packaged, files }
  })
  assert.ok(cache.packaged, 'the service worker stores the verified cartridge package')
  assert.ok(cache.keys.some(key => key.startsWith('aviarium-') && !key.startsWith('aviarium-game-')),
    'the service worker stores the application shell')
  for (const suffix of ['/main.js', '/style.css', '/worker-sokoban-solver.js'])
    assert.ok(cache.files.some(file => file.endsWith(suffix)), 'the package cache contains ' + suffix)
  assert.ok(cache.files.some(file => file.includes('/resource-')), 'the package cache contains declared resources')
  assert.ok(cache.files.includes('/__cartridge-package'), 'the package cache carries its verification metadata')
  assert.ok((await liveText(frame)).includes('0 moves,'))
  const firstLive = await move(frame)
  assert.ok(!firstLive.includes('0 moves,'))
  assert.equal(await frame.evaluate(() => document.body.dataset.input), 'pointer')
  assert.equal(await frame.locator('.sokoban-board').evaluate(board => getComputedStyle(board).outlineStyle), 'none',
    'pointer interaction does not draw the keyboard focus ring')
  const beforeReset = await sessions(page)
  assert.ok(beforeReset.some(session => session.game === 'sokoban' && session.moves > 0),
    'a runtime move creates a platform save')

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.locator('.cartridge-pause').waitFor({ timeout: 5000 })
  await page.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  assert.ok(await page.locator('.cartridge-pause').isVisible(), 'returning from background requires explicit Resume')
  await page.getByRole('button', { name: 'Resume game' }).click()
  await page.locator('.cartridge-pause').waitFor({ state: 'detached', timeout: 5000 })

  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.locator('.cartridge-pause').waitFor({ timeout: 5000 })
  assert.equal(await page.locator('.cartridge-frame-host').getAttribute('data-hidden'), 'true')
  assert.equal(await page.locator('.cartridge-frame-host').evaluate(element => element.inert), true)
  assert.equal(await page.locator('.cartridge-frame-host').getAttribute('aria-hidden'), 'true')
  const pausedAt = await frame.evaluate(() => document.querySelector('.stat-time-value')?.textContent)
  await delay(1600)
  assert.equal(await frame.evaluate(() => document.querySelector('.stat-time-value')?.textContent), pausedAt,
    'paused time must not advance')
  await page.getByRole('button', { name: 'Resume game' }).click()
  await page.locator('.cartridge-pause').waitFor({ state: 'detached', timeout: 5000 })

  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const shareCode = await page.locator('.cartridge-share-code').innerText({ timeout: 5000 })
  assert.ok(shareCode.startsWith('AVS1.'), 'the runtime supplies a seed share payload')
  assert.equal(await page.locator('.cartridge-frame-host').getAttribute('data-hidden'), 'true')
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => element.inert), true)
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.locator('.platform-modal').waitFor({ state: 'detached', timeout: 5000 })

  await until(() => page.getByRole('button', { name: 'Reset', exact: true }).isEnabled(),
    'the runtime reports resumed after closing the share dialog')
  await frame.locator('.sokoban-board').focus()
  await frame.locator('.sokoban-board').press('r')
  assert.equal(await frame.evaluate(() => document.body.dataset.input), 'keyboard')
  await page.locator('.platform-modal').waitFor({ timeout: 5000 })
  await page.locator('.platform-modal').getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.locator('.platform-modal').waitFor({ state: 'detached', timeout: 5000 })

  const idsBeforeReset = new Set(beforeReset.map(session => session.id))
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await page.locator('.platform-modal').waitFor({ timeout: 5000 })
  assert.equal(await page.locator('.cartridge-frame-host').getAttribute('data-hidden'), 'true')
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => element.inert), true)
  await page.locator('.platform-modal').getByRole('button', { name: 'Reset', exact: true }).click()
  await page.locator('.platform-modal').waitFor({ state: 'detached', timeout: 5000 })
  await until(async () => (await liveText(frame)).includes('0 moves,'), 'same-attempt reset')
  await delay(300)
  const afterReset = await sessions(page)
  const untouched = afterReset.filter(session => idsBeforeReset.has(session.id))
  assert.equal(untouched.length, idsBeforeReset.size, 'reset does not create a new attempt')
  assert.ok(afterReset.length === beforeReset.length, 'reset preserves attempt identity and count')

  await page.getByRole('button', { name: 'Auto solve', exact: true }).click()
  await page.waitForSelector('.result-sheet-overlay', { timeout: 45_000 })
  await page.getByRole('button', { name: 'New game' }).waitFor({ timeout: 10_000 })
  assert.ok((await page.locator('.result-sheet-overlay').innerText()).includes('New game'))
  await page.getByRole('button', { name: 'New game' }).click()
  await page.waitForFunction(() => !document.querySelector('.result-sheet-overlay'), undefined, { timeout: 15_000 })
  frame = await until(async () => {
    const handle = await page.$('iframe.cartridge-frame')
    if (!handle) return undefined
    const next = await handle.contentFrame()
    if (!next) return undefined
    return (await next.locator('.live').innerText().catch(() => '')).includes('0 moves,') ? next : undefined
  }, 'a new runtime attempt after New game')
  frame = await startSokoban(page, origin, {
    buttons: ['Back', 'Auto solve', 'Reset', 'Share', 'Pause'], undoLabel: 'Undo',
  }, solveCode)
  const secondMove = await move(frame)
  assert.ok(!secondMove.includes('0 moves,'))
  const unfinished = (await sessions(page)).filter(session => session.game === 'sokoban' && !session.completed)
  assert.ok(unfinished.some(session => session.moves > 0), 'the fresh attempt is saved before closing')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByLabel('Seed code').waitFor({ timeout: 15_000 })
  await until(async () => page.evaluate(async () => {
    const progress = await (await fetch('/api/progress')).json()
    return progress.levels.some(level => level.game === 'sokoban' && level.presentation?.facts?.length)
  }), 'server level presentation facts')
  await until(async () => page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('aviarium')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const levels = await new Promise((resolve, reject) => {
      const request = database.transaction('levels', 'readonly').objectStore('levels').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    database.close()
    return levels.some(row => row.level?.presentation?.facts?.length)
  }), 'cached level presentation facts')
  await page.goto(origin + '/games/sokoban/history', { waitUntil: 'domcontentloaded' })
  const history = page.locator('.history-card').first()
  await history.waitFor({ timeout: 15_000 })
  const historyText = await history.innerText()
  assert.ok(historyText.includes('Width:') && historyText.includes('Height:'),
    'History renders declared level presentation facts')
  await page.goto(origin + '/games/sokoban', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 15_000 })
  assert.ok(abortedArtwork > 0, 'the service worker install survived an aborted artwork response')
  assert.deepEqual(errors, [])
  await context.close()

  const offlineContext = await chromium.launchPersistentContext(profile, {
    executablePath: chromiumPath, headless: true, viewport: { width: 1280, height: 900 },
  })
  await offlineContext.setOffline(true)
  const offlinePage = offlineContext.pages()[0] ?? await offlineContext.newPage()
  await offlinePage.goto(origin + '/', { waitUntil: 'domcontentloaded' })
  await offlinePage.getByRole('heading', { name: 'Game library' }).waitFor({ timeout: 20_000 })
  const libraryImages = await offlinePage.locator('img').evaluateAll(images =>
    images.map(image => ({ src: image.getAttribute('src')?.slice(0, 80), loaded: image.complete && image.naturalWidth > 0 })))
  assert.ok(libraryImages.length > 0, 'the cold offline Library has artwork to check')
  assert.ok(libraryImages.every(image => image.loaded),
    'cold offline Library keeps large artwork and app artwork: ' + JSON.stringify(libraryImages.filter(image => !image.loaded)))
  await offlinePage.goto(origin + '/index.html', { waitUntil: 'domcontentloaded' })
  await offlinePage.locator('#root').waitFor({ timeout: 20_000 })
  assert.ok((await offlinePage.locator('#root').innerText()).length > 0,
    'offline navigation outside the route table still boots the installed app shell')
  const startUrlCheck = await offlinePage.evaluate(async () => {
    const response = await fetch('/', { cache: 'no-store' })
    return { status: response.status, type: response.headers.get('content-type') }
  })
  assert.equal(startUrlCheck.status, 200, 'the offline start URL answers a non-navigation fetch')
  assert.ok(startUrlCheck.type?.includes('text/html'), 'the offline start URL fetch returns the HTML shell')
  const unaliased = await offlinePage.evaluate(async () => {
    let shell
    let hadAlias = false
    // The root alias is written by the installer/check refresh; allow a short
    // settle time and consider every matching shell cache.
    for (let attempt = 0; attempt < 30 && !hadAlias; attempt++) {
      const keys = await caches.keys()
      const shells = keys.filter(key => /^aviarium-[a-f0-9]{12}$/.test(key))
      for (const key of shells) {
        const cache = await caches.open(key)
        if (await cache.match('/')) {
          hadAlias = true
          shell = key
          break
        }
        shell ??= key
      }
      if (!hadAlias) await new Promise(resolve => setTimeout(resolve, 100))
    }
    if (!shell) return null
    const cache = await caches.open(shell)
    await cache.delete('/index.html')
    const response = await fetch('/', { cache: 'no-store' })
    return { hadAlias, status: response.status, type: response.headers.get('content-type') }
  })
  assert.equal(unaliased?.hadAlias, true, 'the shell is cached under the root URL as well')
  assert.equal(unaliased?.status, 200, 'the offline shell works when only the root alias remains')
  assert.ok(unaliased?.type?.includes('text/html'), 'the root alias returns the HTML shell')
  await offlinePage.goto(origin + '/games/sokoban', { waitUntil: 'domcontentloaded' })
  const continueCard = offlinePage.locator('.continue-item', { hasText: 'Sokoban' })
  await continueCard.waitFor({ timeout: 20_000 })
  const gameMenuImages = await offlinePage.locator('img').evaluateAll(images =>
    images.map(image => ({ src: image.getAttribute('src')?.slice(0, 80), loaded: image.complete && image.naturalWidth > 0 })))
  assert.ok(gameMenuImages.length > 0, 'the offline game menu has artwork to check')
  assert.ok(gameMenuImages.every(image => image.loaded),
    'offline game menu keeps the title mascot and artwork: ' + JSON.stringify(gameMenuImages.filter(image => !image.loaded)))
  await continueCard.getByRole('button', { name: 'Resume' }).click()
  const offlineFrame = await runtimeFrame(offlinePage)
  await until(async () => {
    const text = await liveText(offlineFrame)
    return !text.includes('0 moves,')
  }, 'restored saved progress offline')
  assert.ok(await offlinePage.getByRole('button', { name: 'Auto solve', exact: true }).isVisible(),
    'offline test-environment identity keeps test completion available')
  await offlinePage.getByRole('button', { name: 'Auto solve', exact: true }).click()
  await offlinePage.waitForSelector('.result-sheet-overlay', { timeout: 45_000 })
  await offlinePage.getByRole('button', { name: 'Back to menu' }).click({ timeout: 15_000 })
  await offlinePage.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 15_000 })
  await offlineContext.setOffline(false)
  await until(async () => offlinePage.evaluate(async () => {
    const progress = await (await fetch('/api/progress')).json()
    return progress.sessions.some(session => session.data?.game === 'sokoban' && session.data?.completed) &&
      progress.completions.some(completion => completion.presentation?.facts?.length)
  }), 'the queued offline completion syncs to the test environment')
  assert.equal(await offlinePage.evaluate(async () => (await (await fetch('/api/me')).json()).testEnvironment), true,
    'the reconnected PWA keeps its test-environment identity')
  await offlineContext.close()
  console.log('Cartridge runtime test-environment flow passed: shell, package, pause, reset, share, worker, new game, offline restore, queued sync.')
}

async function productionFlow(origin) {
  const profile = join(profileRoot, 'production')
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: chromiumPath, headless: true, viewport: { width: 1280, height: 900 },
  })
  const page = context.pages()[0] ?? await context.newPage()
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' })
  const environment = await page.evaluate(async () => (await fetch('/api/me')).json())
  assert.equal(environment.testEnvironment, false)
  assert.equal(environment.user, null)
  assert.equal(environment.loginEnabled, false)
  await page.evaluate(() => {
    localStorage.setItem('aviarium:locale', 'nl')
    localStorage.setItem('aviarium:reader', 'on')
    localStorage.setItem('aviarium:theme', 'dark')
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const frame = await startSokoban(page, origin, {
    buttons: ['Terug', 'Reset', 'Delen', 'Pauze'], undoLabel: 'Ongedaan maken',
    topbarColor: 'rgb(59, 46, 48)',
  })
  assert.equal(await page.locator('.cartridge-topbar button').count(), 4,
    'production must not expose test completion')
  assert.equal(await frame.evaluate(() => document.body.classList.contains('sokoban-theme')), true,
    'the game theme class reaches the runtime document')
  assert.equal(await frame.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(59, 46, 48)',
    'the runtime dark page uses the game surface')
  assert.equal(await frame.evaluate(() => document.body.classList.contains('reader')), true,
    'reader mode reaches the isolated runtime')
  assert.equal(await frame.evaluate(() => getComputedStyle(document.querySelector('.undo-button')).transitionDuration)
    .then(value => value.split(',').every(part => part.trim() === '0s')), true,
  'reduced motion disables shared control transitions')
  assert.ok((await liveText(frame)).length > 0)
  await context.close()
  console.log('Cartridge runtime production flow passed: no test completion and normal runtime shell.')
}

try {
  mkdirSync(profileRoot, { recursive: true })
  testServer = startServer(testDatabase, testPort, true)
  await waitForReady('http://127.0.0.1:' + testPort, testServer)
  await testEnvironmentFlow('http://127.0.0.1:' + testPort)
  await stopServer(testServer)
  testServer = undefined
  prodServer = startServer(prodDatabase, prodPort, false)
  await waitForReady('http://127.0.0.1:' + prodPort, prodServer)
  await productionFlow('http://127.0.0.1:' + prodPort)
} finally {
  await stopServer(testServer)
  await stopServer(prodServer)
  rmSync(profileRoot, { recursive: true, force: true })
}
