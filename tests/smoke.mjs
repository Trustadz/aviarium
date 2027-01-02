import { chooseBrand } from './brand-select.mjs'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { generateQuickPuzzle, quickPlayVersion } from '../dist/packages/sudoku/src/quick-play.js'
import { quickPlayId } from '../dist/packages/sudoku/src/seed-code.js'
import { formatSeedCode as formatGameSeedCode, parseSeedCode } from '../dist/packages/game-sdk/src/seed-code.js'
import { zipColumn, zipRow } from '../dist/packages/game-zip/src/rules.js'
import { generateZipPuzzle } from '../dist/packages/game-zip/src/generation.js'
import { createZipAttempt, zipGeneratorVersion, zipLevelId } from '../dist/packages/game-zip/src/contracts.js'
import { createMinesweeperAttempt, levelId as minesweeperLevelId, quickMinesweeper } from '../dist/packages/game-minesweeper/src/contracts.js'
import { validate } from '../dist/packages/sudoku/src/solver.js'
import { rules, rulesFor } from '../dist/packages/sudoku/src/rules.js'
import { createNonogramAttempt, nonogramLevels } from '../dist/packages/nonograms/src/contracts.js'
import { solveByDeduction } from '../dist/packages/nonograms/src/puzzles.js'
import { packLevels } from '../dist/packages/sudoku/src/packs.js'

function sudokuSeedCode(seed, difficulty, version = quickPlayVersion) {
  return formatGameSeedCode({ game: 'sudoku', version, seed, board: { difficulty },
    options: { hints: true, autoNotes: true, autoNoteDeletion: true, mistakes: true, timer: true } })
}

const origin = process.env.AVIARIUM_TEST_URL || 'http://localhost:4183'
const productionIndex = await (await fetch(origin + '/')).text()
assert.match(productionIndex, /href="\/manifest\.webmanifest"/, 'production links the production manifest')
assert.match(productionIndex, /href="\/aviarium\.svg"/, 'production keeps the production favicon')
assert.doesNotMatch(productionIndex, /manifest-test|aviarium-test/, 'production does not serve the test icon wiring')
const adminToken = process.env.AVIARIUM_TEST_ADMIN
const playerToken = process.env.AVIARIUM_TEST_PLAYER
const adminHeaders = adminToken ? { Cookie: 'aviarium=' + adminToken } : {}
const playerHeaders = playerToken ? { Cookie: 'aviarium=' + playerToken } : {}

async function openSettings(page, name) {
  const account = page.getByRole('button', { name: 'Account menu' })
  if (await account.isVisible()) await account.click()
  await page.getByRole('button', { name, exact: true }).click()
}

async function request(path, { method = 'GET', body, headers = {}, expected = 200 } = {}) {
  const response = await fetch(origin + path, { method, headers: { Origin: origin, ...headers,
    ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const data = await response.json()
  assert.equal(response.status, expected, path + ' returned ' + JSON.stringify(data))
  return data
}
async function until(check, label) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await check()
    if (result) return result
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  throw new Error('Timed out waiting for ' + label)
}
async function syncPastRejectedSaves(browser, token) {
  const headers = { Cookie: 'aviarium=' + token }
  const { user } = await request('/api/me', { headers })
  const descriptor = () => ({ seed: crypto.randomUUID(), difficulty: 'Medium', version: quickPlayVersion })
  const missing = descriptor()
  const available = descriptor()
  const publishLevel = body => request('/api/games/sudoku/quick-play', { method: 'POST', headers, body })
  await publishLevel(available)

  const zipSeed = crypto.randomUUID()
  const zipLevel = await request('/api/games/zip/quick-play', {
    method: 'POST', headers, body: { seed: zipSeed, version: zipGeneratorVersion },
  })
  const zipData = createZipAttempt(zipLevel)
  const zipMutation = {
    sessionId: crypto.randomUUID(), mutationId: crypto.randomUUID(), baseRevision: 0, archived: true,
    data: zipData, quickPlay: { seed: zipSeed, version: 3 },
  }
  const pushZip = (body, expected = 200) => request('/api/progress', { method: 'POST', headers, body, expected })
  const syncedZip = await pushZip(zipMutation)
  assert.equal(syncedZip.data.level, zipLevel.id)
  assert.deepEqual(await pushZip(zipMutation), syncedZip, 'retried saves retain their idempotent result')
  const missingZip = {
    ...zipMutation, sessionId: crypto.randomUUID(), mutationId: crypto.randomUUID(),
    data: { ...zipData, level: zipLevelId(zipSeed, 3) },
  }
  const oldZip = await pushZip(missingZip, 422)
  assert.equal(oldZip.code, 'level_version_unavailable', 'a stable game keeps an unsupported board for retry')
  const futureZip = await pushZip({ ...missingZip, quickPlay: { seed: zipSeed, version: zipGeneratorVersion + 1 } }, 422)
  assert.equal(futureZip.code, 'level_version_unavailable', 'an older server does not retire a board from a newer generator')

  const minesweeperSeed = crypto.randomUUID()
  const minesweeperData = createMinesweeperAttempt(quickMinesweeper(minesweeperSeed, 'easy'))
  const oldBeta = {
    sessionId: crypto.randomUUID(), mutationId: crypto.randomUUID(), baseRevision: 0, archived: true,
    data: { ...minesweeperData, level: minesweeperLevelId(minesweeperSeed, 'easy', 2) },
    quickPlay: { seed: minesweeperSeed, version: 2, difficulty: 'easy' },
  }
  const oldBetaResult = await request('/api/progress', { method: 'POST', headers, body: oldBeta, expected: 410 })
  assert.equal(oldBetaResult.code, 'level_version_retired',
    'a missing beta board with an unsupported older generator is retired')

  const now = Date.now()
  const queued = await Promise.all([missing, available].map(async (puzzle, index) => {
    const id = crypto.randomUUID()
    const level = await quickPlayId(puzzle)
    const grid = generateQuickPuzzle(puzzle.seed, puzzle.difficulty)
    const data = {
      game: 'sudoku', format: 1, ruleset: 1, level, levelRevision: 1,
      board: rules.create(Array.from(grid, Number)), undo: [], redo: [], elapsedMs: 50, completed: false,
    }
    const updated = now - 4 + index * 2
    const sent = { sessionId: id, mutationId: crypto.randomUUID(), baseRevision: 0, data, archived: true, updatedAt: updated }
    return { id, profile: user.id, revision: 0, data, archived: true, updated, dirty: false, sent }
  }))
  const retiredId = crypto.randomUUID()
  const retiredBeta = {
    id: oldBeta.sessionId, profile: user.id, revision: 0, data: oldBeta.data,
    archived: true, updated: now - 6, dirty: false, sent: { ...oldBeta, updatedAt: now - 6 },
  }
  const retired = {
    ...queued[0], id: retiredId, updated: now - 5,
    data: { ...queued[0].data, level: 'first-light', board: rules.create(Array.from(
      '298541700703980005000030089429100800006290350300008002540316908031879004087405603', Number)) },
  }
  retired.sent = { ...retired.sent, sessionId: retired.id, mutationId: crypto.randomUUID(), data: retired.data, updatedAt: retired.updated }
  const rejectedId = crypto.randomUUID()
  const rejected = {
    ...queued[1], id: rejectedId, updated: now - 3,
    sent: {
      ...queued[1].sent, sessionId: rejectedId, mutationId: crypto.randomUUID(), updatedAt: now - 3,
      data: { ...queued[1].data, elapsedMs: 'invalid' },
    },
  }

  const context = await browser.newContext({ serviceWorkers: 'block' })
  try {
    await context.addCookies([{ name: 'aviarium', value: token, url: origin }])
    const page = await context.newPage()
    const readProgress = response => response.url() === origin + '/api/progress' && response.request().method() === 'GET'
    await Promise.all([page.waitForResponse(readProgress), page.goto(origin)])
    await page.evaluate(rows => new Promise((resolve, reject) => {
      const request = indexedDB.open('aviarium')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction('sessions', 'readwrite')
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onabort = () => { db.close(); reject(tx.error) }
        for (const row of rows) tx.objectStore('sessions').put(row)
      }
    }), [retiredBeta, retired, ...queued, rejected])

    const retiredResponse = page.waitForResponse(response => response.status() === 410 &&
      response.url() === origin + '/api/progress' && response.request().method() === 'POST')
    const failed = page.waitForResponse(response => response.status() === 422 &&
      response.url() === origin + '/api/progress' && response.request().method() === 'POST')
    const invalid = page.waitForResponse(response => response.status() === 400 &&
      response.url() === origin + '/api/progress' && response.request().method() === 'POST')
    const pulled = page.waitForResponse(readProgress)
    await page.reload()
    assert.equal((await (await retiredResponse).json()).code, 'level_version_retired')
    assert.equal((await (await failed).json()).code, 'level_version_unavailable')
    assert.equal((await (await invalid).json()).code, 'invalid_request')
    const progress = await (await pulled).json()
    assert.ok(progress.sessions.some(save => save.id === queued[1].id), 'the later save synced')
    assert.ok(progress.sessions.every(save => save.id !== queued[0].id), 'the unavailable save is still local')
    assert.ok(progress.sessions.every(save => save.id !== retired.id), 'the retired save is still local')
    assert.ok(progress.sessions.every(save => save.id !== retiredBeta.id), 'the retired beta save is still local')
    const notice = page.getByText('Some progress is saved only on this device', { exact: false })
    await notice.waitFor()

    const retiredLocal = await page.evaluate(id => new Promise((resolve, reject) => {
      const request = indexedDB.open('aviarium')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const pending = db.transaction('sessions').objectStore('sessions').get(id)
        pending.onsuccess = () => { db.close(); resolve(pending.result) }
        pending.onerror = () => { db.close(); reject(pending.error) }
      }
    }), retired.id)
    assert.deepEqual(retiredLocal.data, retired.data)
    assert.equal(retiredLocal.retired, true)
    assert.equal(retiredLocal.sent, undefined)
    assert.equal(retiredLocal.dirty, false)

    await publishLevel(missing)
    const reposted = []
    page.on('request', request => {
      if (request.url() === origin + '/api/progress' && request.method() === 'POST')
        reposted.push(request.postDataJSON().sessionId)
    })
    const recovered = page.waitForResponse(response => response.url() === origin + '/api/progress' &&
      response.request().method() === 'POST' && response.request().postDataJSON().sessionId === queued[0].id)
    const refreshed = page.waitForResponse(readProgress)
    await page.reload()
    const recoveredResponse = await recovered
    assert.equal(recoveredResponse.status(), 200)
    assert.deepEqual(recoveredResponse.request().postDataJSON(), queued[0].sent)
    await refreshed
    assert.deepEqual(reposted, [queued[0].id, rejected.id], 'only recoverable or invalid saves are retried')
    await notice.waitFor({ state: 'hidden' })
    await page.getByText('Some progress could not sync and is still saved on this device', { exact: false }).waitFor()
    console.info('Progress sync checks passed: obsolete Zip hints, retained invalid saves, retired saves, and recovery after a missing revision returns.')
  } finally {
    await context.close()
  }
}
async function roadmapReturnFits(page, played, next) {
  await page.getByRole('button', { name: 'Replay ' + played, exact: true }).waitFor()
  const upcoming = page.getByRole('button', { name: 'Play ' + next, exact: true })
  await until(() => upcoming.evaluate(action => {
    const top = document.querySelector('.pack-screen-navigation').getBoundingClientRect().bottom
    const bottom = Math.min(window.innerHeight, document.querySelector('.app-rail').getBoundingClientRect().top)
    const bounds = action.getBoundingClientRect()
    return !action.disabled && bounds.top >= top && bounds.bottom <= bottom
  }), 'next puzzle in view after returning to the roadmap')
}
async function gameFits(page, label, boardSelector) {
  const bounds = await page.evaluate(selector => {
    const controls = document.querySelector('.play-controls')?.getBoundingClientRect()
    const board = document.querySelector(selector)?.getBoundingClientRect()
    return {
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      controlsBottom: controls?.bottom ?? Infinity,
      boardBottom: board?.bottom ?? Infinity,
      boardWidth: board?.width ?? 0,
      boardHeight: board?.height ?? 0,
    }
  }, boardSelector)
  assert.ok(bounds.scrollWidth <= bounds.viewportWidth, label + ': the game should fit without horizontal scrolling.')
  assert.ok(bounds.scrollHeight <= bounds.viewportHeight, label + ': the game should fit without vertical scrolling.')
  assert.ok(bounds.controlsBottom <= bounds.viewportHeight, label + ': every control should stay inside the viewport.')
  assert.ok(bounds.boardBottom <= bounds.viewportHeight, label + ': the board should stay inside the viewport.')
  assert.ok(bounds.boardWidth > 60 && bounds.boardHeight > 60, label + ': the board should remain usable.')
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

async function nonogramRuntimeFrame(page) {
  const handle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
    { state: 'attached', timeout: 20000 })
  const frame = await handle.contentFrame()
  if (!frame) throw new Error('The Nonograms runtime frame is unavailable.')
  await frame.locator('.nonogram-play').waitFor({ timeout: 20000 })
  return frame
}

async function nonogramGuideFrame(page, demo = 'goal') {
  const handle = await page.waitForSelector('.cartridge-guide-example[data-demo="' + demo +
    '"] iframe.cartridge-frame', { state: 'attached', timeout: 20000 })
  const frame = await handle.contentFrame()
  if (!frame) throw new Error('The Nonograms guide frame is unavailable: ' + demo)
  await frame.locator('.nonogram-guide-runtime').waitFor({ timeout: 20000 })
  return frame
}

async function zipRuntimeFrame(page) {
  const handle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
    { state: 'attached', timeout: 20000 })
  const frame = await handle.contentFrame()
  if (!frame) throw new Error('The Zip runtime frame is unavailable.')
  await frame.locator('.zip-play').waitFor({ timeout: 20000 })
  return frame
}

async function zipGuideFrame(page, demo) {
  const handle = await page.waitForSelector('.cartridge-guide-example[data-demo="' + demo +
    '"] iframe.cartridge-frame', { state: 'attached', timeout: 20000 })
  const frame = await handle.contentFrame()
  if (!frame) throw new Error('The Zip guide frame is unavailable: ' + demo)
  await frame.locator('.zip-guide-runtime').waitFor({ timeout: 20000 })
  return frame
}

async function minesweeperRuntimeFrame(page) {
  const handle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
    { state: 'attached', timeout: 20000 })
  const frame = await handle.contentFrame()
  if (!frame) throw new Error('The Minesweeper runtime frame is unavailable.')
  await frame.locator('.minesweeper-play').waitFor({ timeout: 20000 })
  return frame
}

async function minesweeperGuideFrame(page, demo = 'example') {
  const handle = await page.waitForSelector('.cartridge-guide-example[data-demo="' + demo +
    '"] iframe.cartridge-frame', { state: 'attached', timeout: 20000 })
  const frame = await handle.contentFrame()
  if (!frame) throw new Error('The Minesweeper guide frame is unavailable: ' + demo)
  await frame.locator('.minesweeper-guide-runtime').waitFor({ timeout: 20000 })
  return frame
}

async function nonogramLocalLevels(page) {
  return page.evaluate(async () => {
    const request = indexedDB.open('aviarium')
    const database = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await new Promise((resolve, reject) => {
        const read = database.transaction('levels', 'readonly').objectStore('levels').getAll()
        read.onsuccess = () => resolve(read.result.map(row => row.level))
        read.onerror = () => reject(read.error)
      })
    } catch {
      return []
    } finally {
      database.close()
    }
  })
}

async function gameFitsInFrame(frame, label, boardSelector) {
  // The runtime iframe resizes a frame after the platform viewport changes.
  await frame.evaluate(() => new Promise(resolve => setTimeout(resolve, 120)))
  const bounds = await frame.evaluate(selector => {
    const controls = document.querySelector('.play-controls')?.getBoundingClientRect()
    const board = document.querySelector(selector)?.getBoundingClientRect()
    return {
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      controlsBottom: controls?.bottom ?? Infinity,
      boardBottom: board?.bottom ?? Infinity,
      boardWidth: board?.width ?? 0,
      boardHeight: board?.height ?? 0,
      pagePadding: [...document.querySelectorAll('.cds-gameplay-page')].flatMap(page => {
        const style = getComputedStyle(page)
        return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]
      }),
    }
  }, boardSelector)
  assert.ok(bounds.scrollWidth <= bounds.viewportWidth, label + ': the game should fit without horizontal scrolling.')
  assert.ok(bounds.scrollHeight <= bounds.viewportHeight, label + ': the game should fit without vertical scrolling.')
  assert.ok(bounds.controlsBottom <= bounds.viewportHeight, label + ': every control should stay inside the viewport.')
  assert.ok(bounds.boardBottom <= bounds.viewportHeight, label + ': the board should stay inside the viewport.')
  assert.ok(bounds.boardWidth > 60 && bounds.boardHeight > 60, label + ': the board should remain usable.')
  assert.deepEqual(bounds.pagePadding, ['0px', '0px', '0px', '0px'],
    label + ': the runtime gameplay shell must not add outer padding.')
}

async function assertGameAlignment(frame, label, boardSelector, expected) {
  await frame.evaluate(() => new Promise(resolve => setTimeout(resolve, 120)))
  const data = await frame.evaluate(selector => {
    const rect = element => element.getBoundingClientRect()
    const boardWrap = rect(document.querySelector('.board-wrap'))
    const board = rect(document.querySelector(selector))
    const controlsEl = document.querySelector('.play-controls')
    const controls = rect(controlsEl)
    const children = Array.from(controlsEl.children).filter(child => child.getBoundingClientRect().height > 0)
    const controlsTop = Math.min(...children.map(child => child.getBoundingClientRect().top))
    const controlsBottom = Math.max(...children.map(child => child.getBoundingClientRect().bottom))
    return {
      boardCenterDelta: (board.top + board.bottom) / 2 - (boardWrap.top + boardWrap.bottom) / 2,
      controlsCenterDelta: (controlsTop + controlsBottom) / 2 - (controls.top + controls.bottom) / 2,
      boardBottom: board.bottom,
      boardWrapBottom: boardWrap.bottom,
      controlsBottom,
      controlsBoxBottom: controls.bottom,
      boardAlign: getComputedStyle(document.querySelector('.board-wrap')).alignItems,
      controlsAlign: getComputedStyle(controlsEl).alignContent,
    }
  }, boardSelector)
  if (expected === 'center') {
    assert.ok(Math.abs(data.boardCenterDelta) <= 1.5, label + ': the board should float in the vertical middle.')
    assert.ok(Math.abs(data.controlsCenterDelta) <= 2, label + ': the controls should sit in the vertical middle.')
    assert.equal(data.boardAlign, 'center', label + ': the board wrapper centers its board on desktop.')
    assert.equal(data.controlsAlign, 'center', label + ': the controls center their group on desktop.')
    return
  }
  assert.ok(Math.abs(data.boardBottom - data.boardWrapBottom) <= 1, label + ': the board stays bottom-aligned.')
  assert.ok(Math.abs(data.controlsBottom - data.controlsBoxBottom) <= 1, label + ': the controls stay bottom-aligned.')
  assert.notEqual(data.boardAlign, 'center', label + ': the board does not center outside desktop.')
  assert.notEqual(data.controlsAlign, 'center', label + ': the controls do not center outside desktop.')
}

async function savedSessions(page) {
  return page.evaluate(async () => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const request = indexedDB.open('aviarium')
      const db = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      if (!db.objectStoreNames.contains('sessions')) {
        db.close()
        await new Promise(resolve => setTimeout(resolve, 100))
        continue
      }
      const rows = db.transaction('sessions', 'readonly').objectStore('sessions').getAll()
      return await new Promise((resolve, reject) => {
        rows.onsuccess = () => resolve(rows.result)
        rows.onerror = () => reject(rows.error)
      })
    }
    throw new Error('The app database did not initialize.')
  })
}

/**
 * A sync can advance a save's revision while its board is still open. The next
 * move must keep writing to that attempt instead of forking a conflict copy.
 */
async function continue2048AfterSync(browser, token) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  try {
    await context.addCookies([{ name: 'aviarium', value: token, url: origin }])
    const page = await context.newPage()
    await page.goto(origin + '/games/2048')
    await page.getByRole('button', { name: 'Start puzzle', exact: true }).waitFor()
    const existing = new Set((await savedSessions(page)).map(item => item.id))
    await page.getByRole('button', { name: 'Start puzzle', exact: true }).click()
    const twenty48Handle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
      { state: 'attached', timeout: 20000 })
    const twenty48Frame = await twenty48Handle.contentFrame()
    if (!twenty48Frame) throw new Error('The 2048 runtime frame is unavailable.')
    const board = twenty48Frame.getByRole('group', { name: '2048 board', exact: true })
    await board.waitFor()
    const mine = async () => (await savedSessions(page)).filter(item =>
      item.data.game === '2048' && !item.archived && !existing.has(item.id))
    for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp']) {
      await board.press(key)
      await page.waitForTimeout(250)
      if ((await mine()).length) break
    }
    const [row] = await mine()
    assert.ok(row, 'the first 2048 move created a save')
    await page.waitForTimeout(500)
    await page.evaluate(async id => {
      const request = indexedDB.open('aviarium')
      const db = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const tx = db.transaction('sessions', 'readwrite')
      const store = tx.objectStore('sessions')
      const get = store.get(id)
      get.onsuccess = () => {
        store.put({ ...get.result, revision: get.result.revision + 1, updated: get.result.updated + 1000 })
      }
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve
        tx.onerror = () => reject(tx.error)
      })
    }, row.id)
    for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp']) {
      await board.press(key)
      await page.waitForTimeout(250)
    }
    const after = await mine()
    assert.equal(after.length, 1, 'continuing after a sync keeps one 2048 save')
    assert.equal(after[0].id, row.id)
    assert.ok(after[0].data.moves.length > row.data.moves.length, 'the next move continues the same save')
    assert.equal(await page.getByText('changed in another tab or device', { exact: false }).count(), 0)
  } finally {
    await context.close()
  }
}
async function practiceGameGuides(browser, token) {
  const context = await browser.newContext({ viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true,
    serviceWorkers: 'allow' })
  try {
    await context.addCookies([{ name: 'aviarium', value: token, url: origin }])
    const page = await context.newPage()
    async function latestSave() {
      return page.evaluate(async () => {
        const request = indexedDB.open('aviarium')
        const db = await new Promise((resolve, reject) => {
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        const records = await new Promise((resolve, reject) => {
          const read = db.transaction('sessions', 'readonly').objectStore('sessions').getAll()
          read.onsuccess = () => resolve(read.result)
          read.onerror = () => reject(read.error)
        })
        return records.sort((left, right) => (right.updated || 0) - (left.updated || 0))[0]?.data
      })
    }
    async function open(game) {
      await page.goto(origin + '/games/' + game)
      await page.getByRole('link', { name: 'How to play', exact: true }).click()
      await page.getByRole('heading', { name: /^How to play / }).waitFor()
      await page.locator('.game-guide-art img').evaluate(image => image.decode())
      const fit = await page.evaluate(() => {
        const visible = window.visualViewport?.width ?? innerWidth
        return {
          content: document.documentElement.scrollWidth,
          layout: innerWidth,
          visible,
          sections: [...document.querySelectorAll('.game-guide-section')]
            .filter(section => section.scrollWidth > section.clientWidth + 1).length,
        }
      })
      // Mobile Chromium enlarges the layout viewport to fit overflowing content.
      // Compare with the visible width and require that the page did not zoom out.
      assert.ok(fit.content <= fit.visible + 1, game + ' guide fits on a phone')
      assert.ok(fit.layout <= fit.visible + 1, game + ' guide does not zoom out on a phone')
      assert.equal(fit.sections, 0, game + ' guide sections stay inside their padding')
    }

    await open('sudoku')
    let guideFrame = await sudokuGuideFrame(page, 'groups')
    await guideFrame.getByRole('button', { name: 'Column', exact: true }).tap()
    assert.equal(await guideFrame.getByRole('button', { name: 'Column', exact: true }).getAttribute('aria-pressed'), 'true')
    guideFrame = await sudokuGuideFrame(page, 'first-move')
    await guideFrame.getByRole('button', { name: '6', exact: true }).tap()
    await guideFrame.getByText('6 is already in this row. Try another number.').waitFor()
    await guideFrame.getByRole('button', { name: '7', exact: true }).tap()
    await guideFrame.getByText('Exactly. The row now has each digit from 1 to 9.').waitFor()
    guideFrame = await sudokuGuideFrame(page, 'held-digit')
    const pad = guideFrame.getByRole('button', { name: '7', exact: true })
    await pad.tap()
    assert.equal(await pad.getAttribute('aria-pressed'), 'false')
    const touch = await context.newCDPSession(page)
    const bounds = await pad.boundingBox()
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart',
      touchPoints: [{ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }] })
    await guideFrame.getByText('7 is held. Matching numbers are highlighted.').waitFor()
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    assert.equal(await guideFrame.locator('[data-match=true]').count(), 6)
    for (const square of ['Row 2, column 4', 'Row 4, column 6']) {
      await guideFrame.getByRole('button', { name: square + ', empty', exact: true }).tap()
      await guideFrame.getByRole('button', { name: square + ', 7', exact: true }).waitFor()
    }
    assert.equal(await pad.getAttribute('aria-pressed'), 'true')
    await pad.tap()
    assert.equal(await pad.getAttribute('aria-pressed'), 'false')
    await guideFrame.getByRole('button', { name: 'Reset example' }).tap()
    assert.equal(await guideFrame.getByRole('button', { name: /empty/ }).count(), 2)
    await page.getByRole('link', { name: 'Back to menu' }).tap()
    await page.getByRole('heading', { name: 'Sudoku', exact: true, level: 1 }).waitFor()

    await open('nonograms')
    const nonogramGuide = await nonogramGuideFrame(page, 'goal')
    const guideRow = nonogramGuide.getByRole('group', { name: 'Row 1, clues 2, 1', exact: true })
    const guideSquare = column => guideRow.getByRole('button', { name: new RegExp('^Column ' + column + ',') })
    await guideSquare(5).tap()
    await nonogramGuide.getByText('Check the underlined column clues.', { exact: false }).waitFor()
    await nonogramGuide.getByRole('button', { name: 'Erase', exact: true }).tap()
    await guideSquare(5).tap()
    await nonogramGuide.getByRole('button', { name: 'Mark blank', exact: true }).tap()
    await guideSquare(3).tap()
    assert.match(await guideSquare(3).getAttribute('aria-label'), /marked blank$/)
    await nonogramGuide.getByRole('button', { name: 'Fill', exact: true }).tap()
    await guideRow.evaluate(node => node.scrollIntoView({ block: 'center' }))
    const guidePoint = async column => {
      const local = await guideSquare(column).evaluate(element => {
        const rect = element.getBoundingClientRect()
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
      })
      const bounds = await page.locator('.cartridge-guide-example[data-demo="goal"] iframe.cartridge-frame')
        .boundingBox()
      return { x: bounds.x + local.x, y: bounds.y + local.y }
    }
    const firstGuide = await guidePoint(1)
    const thirdGuide = await guidePoint(3)
    await page.mouse.move(firstGuide.x, firstGuide.y)
    await page.mouse.down()
    // Deliver only the endpoints so the example must paint the intermediate square itself.
    await page.mouse.move(thirdGuide.x, thirdGuide.y)
    await page.mouse.up()
    assert.match(await guideSquare(1).getAttribute('aria-label'), /filled$/)
    assert.match(await guideSquare(2).getAttribute('aria-label'), /filled$/)
    assert.match(await guideSquare(3).getAttribute('aria-label'), /marked blank$/)
    await guideSquare(4).press('Space')
    await nonogramGuide.getByText('Picture complete! The filled squares match all the clues.').waitFor()
    await nonogramGuide.getByRole('button', { name: 'Reset example' }).tap()
    assert.equal(await guideRow.getByRole('button', { name: /unmarked$/ }).count(), 5)
    await touch.detach()

    await open('2048')
    const twenty48GuideHandle = await page.waitForSelector(
      '.cartridge-guide-example[data-demo="goal"] iframe.cartridge-frame', { state: 'attached', timeout: 20000 })
    const twenty48Guide = await twenty48GuideHandle.contentFrame()
    if (!twenty48Guide) throw new Error('The 2048 guide frame is unavailable.')
    await twenty48Guide.locator('.twenty48-guide-runtime').waitFor({ timeout: 20000 })
    const tiles = twenty48Guide.getByRole('group', { name: '2048 practice board' })
    await tiles.evaluate(board => {
      board.addEventListener('transitionrun', event => {
        if (event.propertyName === 'left') board.dataset.slid = 'true'
      })
      board.addEventListener('animationstart', event => {
        if (event.animationName === 'twenty48-spawn') board.dataset.spawned = 'true'
        if (event.animationName === 'twenty48-pop') board.dataset.merged = 'true'
      })
    })
    await twenty48Guide.getByRole('button', { name: 'Move left', exact: true }).tap()
    await twenty48Guide.getByText('Tiles merged. You gained 4 points.', { exact: false }).waitFor()
    await tiles.getByRole('img', { name: 'Row 1, column 1, 4', exact: true }).waitFor()
    await twenty48Guide.locator('.guide-2048[data-slid=true][data-spawned=true][data-merged=true]').waitFor()
    await twenty48Guide.getByRole('button', { name: 'Reset example' }).tap()
    assert.deepEqual(await tiles.getByRole('img').allTextContents(), ['2', '2'])
    await tiles.press('ArrowRight')
    await tiles.getByRole('img', { name: 'Row 1, column 4, 4', exact: true }).waitFor()

    await open('zip')
    const zipGuideBoardFrame = await zipGuideFrame(page, 'board')
    const zipBoard = zipGuideBoardFrame.getByRole('group', { name: 'Zip practice board', exact: true })
    const resetZip = zipGuideBoardFrame.getByRole('button', { name: 'Reset example' })
    const practiceWall = await zipBoard.locator('.zip-wall').boundingBox()
    assert.ok(practiceWall?.height >= 4, 'the practice board displays its horizontal wall')
    await zipBoard.focus()
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await zipBoard.press(key)
    await zipGuideBoardFrame.getByText('A wall blocks that move. Try another direction.').waitFor()
    await resetZip.tap()
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown',
      'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowDown',
      'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown',
      'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowDown',
      'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight']) await zipBoard.press(key)
    await zipGuideBoardFrame.getByText('You filled every square and finished on the last number.').waitFor()
    await resetZip.tap()
    await zipGuideBoardFrame.getByText('The line starts on 1.').waitFor()
    // Resetting retracts the line to square 1. The path line is only drawn
    // while it spans more than one square, so waiting for it to disappear means
    // the reset has settled. The step below is then a normal forward move, not
    // one that interrupts the retraction mid-animation.
    const resetSettled = await zipBoard.locator('.zip-line').waitFor({ state: 'detached', timeout: 2000 })
      .then(() => true, () => false)
    assert.ok(resetSettled, 'the reset animation settles on square 1')
    const tipPositions = await zipBoard.evaluate(board => new Promise(resolve => {
      const tip = board.querySelector('.zip-line-head')
      const positions = []
      const observer = new MutationObserver(() => {
        const x = Number(tip.getAttribute('cx'))
        positions.push(x)
        if (x === 1.5) finish()
      })
      const timeout = setTimeout(finish, 1000)
      function finish() { clearTimeout(timeout); observer.disconnect(); resolve(positions) }
      observer.observe(tip, { attributes: true, attributeFilter: ['cx'] })
      board.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    }))
    assert.ok(tipPositions.some(x => x > .5 && x < 1.5), 'the path tip travels across the new square')
    assert.equal(tipPositions.at(-1), 1.5)
    await zipGuideBoardFrame.getByText('2 of 25 squares filled.', { exact: false }).waitFor()
    const zipGuideCorrectionFrame = await zipGuideFrame(page, 'correction')
    const correctionBoard = zipGuideCorrectionFrame.getByRole('group', { name: 'Zip practice board for correcting the line' })
    const width = await correctionBoard.locator('.zip-line').evaluate(line => parseFloat(getComputedStyle(line).strokeWidth))
    assert.ok(width > 0.4 && width < 0.45, 'the practice path is thinner than a cell')
    assert.equal(await correctionBoard.locator('.zip-cell.is-path').count(), 5)
    await correctionBoard.press('Backspace')
    await zipGuideCorrectionFrame.getByRole('status').getByText('Stepped back to 4 squares.').waitFor()
    await correctionBoard.scrollIntoViewIfNeeded()
    const checkpoint = await correctionBoard.locator('[data-number="2"]').boundingBox()
    assert.ok(checkpoint)
    await page.touchscreen.tap(checkpoint.x + checkpoint.width / 2, checkpoint.y + checkpoint.height / 2)
    await zipGuideCorrectionFrame.getByRole('status').getByText('Stepped back to 3 squares.').waitFor()
    await zipGuideCorrectionFrame.getByRole('button', { name: 'Reset example' }).tap()
    assert.equal(await correctionBoard.locator('.zip-cell.is-path').count(), 5)
    assert.equal(await zipBoard.locator('.zip-cell.is-path').count(), 2)

    // Rated Quick Play and the new drag rule. The practice board uses the same
    // path rules, but this checks the platform pool seed and real player.
    await page.goto(origin + '/games/zip')
    await page.getByRole('button', { name: 'Start puzzle', exact: true }).waitFor()
    assert.equal(await page.locator('.quick-play-options-toggle').count(), 0,
      'gameplay settings live in Game settings, not Quick Play')
    await page.getByRole('combobox', { name: 'Difficulty', exact: true }).click()
    assert.deepEqual(await page.locator('.brand-select-option').allTextContents(),
      ['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'])
    await page.locator('.brand-select-option[data-value="Easy"]').click()
    await page.getByRole('button', { name: 'Start puzzle', exact: true }).click()
    let zipFrame = await zipRuntimeFrame(page)
    const ratedBoard = zipFrame.getByRole('group', { name: 'Zip board', exact: true })
    await ratedBoard.waitFor()
    assert.match(await zipFrame.locator('.cds-gameplay-header-subtitle').innerText(), /^Quick Play · Easy$/)
    const ratedSize = await ratedBoard.evaluate(element => ({
      width: Number(getComputedStyle(element).getPropertyValue('--zip-columns')),
      height: Number(getComputedStyle(element).getPropertyValue('--zip-rows')),
    }))
    assert.ok(ratedSize.width <= 8 && ratedSize.height <= 10, 'Zip board exceeds the mobile cap')
    const hintButton = zipFrame.getByRole('button', { name: 'Hint', exact: true })
    await hintButton.click()
    await page.waitForTimeout(150)
    assert.equal(await ratedBoard.locator('.zip-cell.is-path').count(), 2,
      'a hint advances exactly one cell on the correct flow')
    await until(async () => (await latestSave())?.hints === 1, 'Zip hint save')
    assert.equal(await hintButton.isDisabled(), true,
      'a used hint cools down before another hint')
    assert.equal(await hintButton.locator('.zip-hint-fill').count(), 1,
      'the cooldown is shown as a fill inside the hint button')
    assert.equal(await hintButton.evaluate(element => element.classList.contains('is-charging')), true,
      'a used hint uses the active button colour')

    const dragSeed = 'smoke-v8-0'
    const dragPuzzle = generateZipPuzzle(dragSeed)
    const dragCode = formatGameSeedCode({ game: 'zip', version: zipGeneratorVersion, seed: dragSeed, board: {}, options: {} })
    await page.goto(origin + '/games/zip/seed?code=' + encodeURIComponent(dragCode))
    await page.getByRole('button', { name: 'Start puzzle', exact: true }).click()
    zipFrame = await zipRuntimeFrame(page)
    const dragBoard = zipFrame.getByRole('group', { name: 'Zip board', exact: true })
    await dragBoard.waitFor()
    const dragBounds = await dragBoard.boundingBox()
    const cellPoint = cell => ({ x: dragBounds.x + (zipColumn(cell, dragPuzzle.content.width) + 0.5) *
      dragBounds.width / dragPuzzle.content.width,
      y: dragBounds.y + (zipRow(cell, dragPuzzle.content.width) + 0.5) *
      dragBounds.height / dragPuzzle.content.height })
    const zipCdp = await context.newCDPSession(page)
    const zipTouch = async (type, point) => zipCdp.send('Input.dispatchTouchEvent', { type,
      touchPoints: point ? [{ x: point.x, y: point.y }] : [] })
    const dragPathLength = () => zipFrame.locator('.zip-cell.is-path').count()
    const dragStart = dragPuzzle.solution[0]
    const dragWidth = dragPuzzle.content.width
    const dragHeight = dragPuzzle.content.height
    const startRow = zipRow(dragStart, dragWidth)
    const startColumn = zipColumn(dragStart, dragWidth)
    const wrong = [[startRow - 1, startColumn], [startRow + 1, startColumn],
      [startRow, startColumn - 1], [startRow, startColumn + 1]]
      .filter(([r, c]) => r >= 0 && r < dragHeight && c >= 0 && c < dragWidth)
      .map(([r, c]) => r * dragWidth + c)
      .find(cell => cell !== dragPuzzle.solution[1] && !dragPuzzle.content.checkpoints.includes(cell) &&
        dragPuzzle.content.cells?.includes(cell))
    assert.ok(wrong !== undefined, 'the hint test needs a wrong neighbour')
    await zipTouch('touchStart', cellPoint(dragStart))
    await zipTouch('touchMove', cellPoint(wrong))
    await zipTouch('touchEnd')
    await page.waitForTimeout(150)
    assert.equal(await dragPathLength(), 2)
    await zipFrame.getByRole('button', { name: 'Hint', exact: true }).click()
    await page.waitForTimeout(150)
    assert.equal(await dragPathLength(), 1, 'a hint rewinds an off-flow line to the last correct cell')
    await until(async () => (await latestSave())?.hints === 1, 'Zip rewind hint save')

    await zipTouch('touchStart', cellPoint(dragPuzzle.solution[0]))
    for (const cell of dragPuzzle.solution.slice(1, 6)) await zipTouch('touchMove', cellPoint(cell))
    await zipTouch('touchEnd')
    await page.waitForTimeout(150)
    assert.equal(await dragPathLength(), 6)
    const dragHead = dragPuzzle.solution[5]
    const jumpIndex = dragPuzzle.solution.slice(1, 5).findIndex(cell =>
      zipRow(cell, dragPuzzle.content.width) !== zipRow(dragHead, dragPuzzle.content.width) &&
      zipColumn(cell, dragPuzzle.content.width) !== zipColumn(dragHead, dragPuzzle.content.width)) + 1
    assert.ok(jumpIndex > 0, 'the drag test needs an earlier diagonal cell')
    await zipTouch('touchStart', cellPoint(dragHead))
    await zipTouch('touchMove', cellPoint(dragPuzzle.solution[jumpIndex]))
    await zipTouch('touchEnd')
    await page.waitForTimeout(150)
    assert.equal(await dragPathLength(), 6,
      'a sideways drag must not truncate the line')
    await zipTouch('touchStart', cellPoint(dragPuzzle.solution[jumpIndex]))
    await zipTouch('touchEnd')
    await page.waitForTimeout(150)
    assert.equal(await dragPathLength(), jumpIndex + 1,
      'a released tap must truncate to the earlier point')
    await zipTouch('touchStart', cellPoint(dragPuzzle.solution[jumpIndex]))
    await zipTouch('touchMove', cellPoint(dragPuzzle.solution[jumpIndex - 1]))
    await zipTouch('touchEnd')
    await page.waitForTimeout(150)
    assert.equal(await dragPathLength(), jumpIndex,
      'dragging back over the exact route must erase one square')

    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await page.locator('.platform-modal').getByRole('button', { name: 'Reset', exact: true }).click()
    await page.locator('.platform-modal').waitFor({ state: 'detached' })
    await until(async () => await dragPathLength() === 1, 'Zip platform Reset')
    await page.waitForTimeout(100)
    const resetBounds = await dragBoard.boundingBox()
    const resetCellPoint = cell => ({ x: resetBounds.x + (zipColumn(cell, dragPuzzle.content.width) + 0.5) *
      resetBounds.width / dragPuzzle.content.width,
      y: resetBounds.y + (zipRow(cell, dragPuzzle.content.width) + 0.5) *
      resetBounds.height / dragPuzzle.content.height })
    await zipTouch('touchStart', resetCellPoint(dragPuzzle.solution[0]))
    for (const cell of dragPuzzle.solution.slice(1)) await zipTouch('touchMove', resetCellPoint(cell))
    await zipTouch('touchEnd')
    const zipResult = page.locator('.result-sheet-overlay')
    await zipResult.waitFor()
    await zipResult.locator('.result-sheet-details[data-open="true"]').waitFor({ timeout: 6000 })
    await zipResult.getByRole('button', { name: 'New game', exact: true }).waitFor()
    await zipResult.getByRole('button', { name: 'Back to menu', exact: true }).waitFor()
    await zipResult.getByRole('button', { name: 'Leaderboard', exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Copy seed', exact: true }).count(), 0)
    await zipResult.getByRole('button', { name: 'Hide result details' }).click()
    await page.locator('.result-sheet-overlay[data-phase="folded"]').waitFor()
    assert.equal(await page.locator('.result-sheet-scrim').evaluate(element => getComputedStyle(element).display), 'none')
    assert.equal(await page.evaluate(() => document.querySelector('main')?.hasAttribute('aria-hidden')), false,
      'folding releases the game from the modal backdrop')
    await zipFrame.getByRole('group', { name: 'Zip board', exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Show result details' }).count(), 1)
    await page.getByRole('button', { name: 'Share', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await page.getByRole('heading', { name: 'Zip', exact: true, level: 1 }).waitFor()

    // Game settings hide the hint control and clock while the attempt keeps its active time.
    await page.goto(origin + '/games/zip/settings', { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'Game settings' }).waitFor()
    const zipHintsOff = page.waitForResponse(response =>
      response.url().endsWith('/api/preferences') && response.request().method() === 'PATCH')
    await page.getByRole('switch', { name: 'Hints', exact: true }).uncheck()
    await zipHintsOff
    const zipTimerOff = page.waitForResponse(response =>
      response.url().endsWith('/api/preferences') && response.request().method() === 'PATCH')
    await page.getByRole('switch', { name: 'Show timer', exact: true }).uncheck()
    await zipTimerOff
    await page.goto(origin + '/games/zip')
    await page.getByRole('button', { name: 'Start puzzle', exact: true }).tap()
    zipFrame = await zipRuntimeFrame(page)
    await zipFrame.getByRole('group', { name: 'Zip board', exact: true }).waitFor()
    assert.equal(await zipFrame.getByRole('button', { name: 'Hint', exact: true }).count(), 0)
    assert.equal(await zipFrame.locator('.cds-gameplay-header-time').count(), 0)
    await page.getByRole('button', { name: 'Back', exact: true }).tap()
    await page.getByRole('heading', { name: 'Zip', exact: true, level: 1 }).waitFor()
    await page.goto(origin + '/games/zip/settings', { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'Game settings' }).waitFor()
    const zipHintsOn = page.waitForResponse(response =>
      response.url().endsWith('/api/preferences') && response.request().method() === 'PATCH')
    await page.getByRole('switch', { name: 'Hints', exact: true }).check()
    await zipHintsOn
    const zipTimerOn = page.waitForResponse(response =>
      response.url().endsWith('/api/preferences') && response.request().method() === 'PATCH')
    await page.getByRole('switch', { name: 'Show timer', exact: true }).check()
    await zipTimerOn

    await open('minesweeper')
    const minesweeperGuide = await minesweeperGuideFrame(page, 'example')
    const practice = minesweeperGuide.getByRole('grid', { name: 'Minesweeper practice board' })
    await practice.locator('.ms-cell').nth(14).tap()
    await minesweeperGuide.getByText('The number counts the mines in the eight neighbouring squares.', { exact: false }).waitFor()
    await minesweeperGuide.getByRole('button', { name: 'Flag mode', exact: true }).tap()
    await practice.locator('.ms-cell:not(.is-revealed)').first().tap()
    await minesweeperGuide.getByText('Flag toggled.', { exact: false }).waitFor()
    await minesweeperGuide.getByRole('button', { name: 'Reset example' }).tap()
    assert.equal(await practice.locator('.ms-cell.is-revealed').count(), 0)

    // A real Quick Play board: reveal, flag, share, pause, then lose. Resume
    // and seed replay are covered by the game's unit tests and the manual
    // checklist.
    await page.goto(origin + '/games/minesweeper')
    await page.getByRole('button', { name: 'Start puzzle', exact: true }).tap()
    const minesweeperFrame = await minesweeperRuntimeFrame(page)
    const board = minesweeperFrame.getByRole('grid', { name: 'Minesweeper board' })
    await board.waitFor()
    // A long press places exactly one flag and must not toggle it again when
    // the browser follows the gesture with contextmenu and click events.
    const firstCell = board.locator('.ms-cell').first()
    const firstBounds = await firstCell.boundingBox()
    const minesweeperTouch = await context.newCDPSession(page)
    await minesweeperTouch.send('Input.dispatchTouchEvent', { type: 'touchStart',
      touchPoints: [{ x: firstBounds.x + firstBounds.width / 2, y: firstBounds.y + firstBounds.height / 2 }] })
    await page.waitForTimeout(650)
    await minesweeperTouch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(200)
    assert.equal(await board.locator('.ms-cell.is-flagged').count(), 1, 'long press places one flag')
    assert.equal(await board.locator('.ms-cell.is-revealed').count(), 0, 'long press does not reveal')
    await minesweeperTouch.detach()
    await board.locator('.ms-cell').nth(40).tap()
    assert.equal(await board.locator('.ms-cell.is-flagged').count(), 1, 'the flag survives the reveal')
    assert.ok(await minesweeperFrame.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      document.documentElement.scrollHeight <= innerHeight), 'Minesweeper fits a phone')
    await page.getByRole('button', { name: 'Share', exact: true }).tap()
    const shareCode = await page.locator('.cartridge-share-code').innerText()
    const parsedShare = parseSeedCode(shareCode, 'minesweeper')
    assert.ok(parsedShare.ok, 'Share produces a Minesweeper seed code')
    assert.equal(parsedShare.value.game, 'minesweeper')
    assert.ok(['easy', 'medium', 'hard', 'extreme', 'genius']
      .includes(parsedShare.value.board.difficulty), 'the shared board carries a difficulty')
    await page.getByRole('button', { name: 'Close', exact: true }).tap()
    await page.locator('.cartridge-share-code').waitFor({ state: 'detached' })
    const minesweeperSeconds = async () => {
      const value = await minesweeperFrame.locator('.cds-gameplay-header-time').textContent()
      const match = value.match(/(\d+):(\d+)/)
      if (!match) throw new Error('The Minesweeper timer is unavailable.')
      return Number(match[1]) * 60 + Number(match[2])
    }
    await page.waitForTimeout(1200)
    await page.getByRole('button', { name: 'Pause', exact: true }).tap()
    await page.locator('.cartridge-pause').waitFor()
    const pausedAt = await minesweeperSeconds()
    await page.waitForTimeout(1400)
    assert.equal(await minesweeperSeconds(), pausedAt, 'the timer is frozen while paused')
    await page.getByRole('button', { name: 'Resume game' }).tap()
    await page.waitForTimeout(1400)
    assert.ok(await minesweeperSeconds() > pausedAt, 'the timer resumes from the paused value')
    await minesweeperFrame.evaluate(() => window.dispatchEvent(new Event('blur')))
    await page.locator('.cartridge-pause').waitFor()
    const blurredAt = await minesweeperSeconds()
    await page.waitForTimeout(1400)
    assert.equal(await minesweeperSeconds(), blurredAt, 'the timer is frozen while the window is unfocused')
    await page.getByRole('button', { name: 'Resume game' }).tap()
    assert.equal(await page.getByRole('button', { name: 'Reset', exact: true }).count(), 0,
      'Minesweeper offers no Reset')
    await until(async () => {
      const data = await latestSave()
      return data?.game === 'minesweeper' && data.completed === false
    }, 'Minesweeper save persisted')
    const saved = await latestSave()
    assert.ok(saved?.mines?.length, 'the Mine layout is saved')
    const loseAt = saved.mines.find(cell => !saved.flags.includes(cell))
    assert.ok(loseAt !== undefined, 'a hidden mine is available')
    await board.locator('.ms-cell').nth(loseAt).tap()
    const lossSheet = page.locator('.result-sheet-overlay')
    await lossSheet.waitFor()
    assert.equal(await lossSheet.locator('.result-sheet-details').getAttribute('data-open'), 'false',
      'a result without a celebration still starts from the compact score')
    assert.equal(await lossSheet.locator('.result-metrics').count(), 0,
      'Minesweeper does not add flags or moves as extra metrics')
    await page.getByRole('heading', { name: 'Mine hit!' }).waitFor()
    await page.getByRole('button', { name: 'Back to menu', exact: true }).tap()
    await page.getByRole('heading', { name: 'Minesweeper', exact: true, level: 1 }).waitFor()
    // The menu is a same-document route change; give it a beat before a full
    // document navigation so a late route update cannot win the race.
    await page.waitForTimeout(500)

    await page.waitForTimeout(500)

    const tallSeed = 'z3.tall-9'
    const tallPuzzle = generateZipPuzzle(tallSeed)
    assert.equal(tallPuzzle.content.width, 4)
    assert.equal(tallPuzzle.content.height, 10)
    const tallCode = formatGameSeedCode({ game: 'zip', version: zipGeneratorVersion, seed: tallSeed, board: {}, options: {} })
    const tallUrl = origin + '/games/zip/seed?code=' + encodeURIComponent(tallCode)
    await page.goto(tallUrl)
    if (!page.url().includes('/games/zip/seed')) {
      await page.waitForTimeout(250)
      await page.goto(tallUrl)
    }
    await page.getByRole('button', { name: 'Start puzzle', exact: true }).click()
    const tallFrame = await zipRuntimeFrame(page)
    const tallBoard = tallFrame.getByRole('group', { name: 'Zip board', exact: true })
    await tallBoard.waitFor()
    await page.waitForTimeout(150)
    const tallFit = await tallBoard.evaluate(element => {
      const wrap = element.parentElement
      const boardRect = element.getBoundingClientRect()
      const wrapRect = wrap?.getBoundingClientRect()
      return { board: { width: boardRect.width, height: boardRect.height, bottom: boardRect.bottom },
        wrap: wrapRect ? { width: wrapRect.width, height: wrapRect.height, bottom: wrapRect.bottom } : undefined }
    })
    assert.ok(tallFit.wrap)
    assert.ok(tallFit.board.width < tallFit.wrap.width - 20, 'a portrait board must not scale to the full width')
    assert.ok(tallFit.board.bottom <= tallFit.wrap.bottom + 1, 'Zip board must fit inside its wrap')
  } finally {
    await context.close()
  }
}

const playbackToken = playerToken || adminToken
if (!playbackToken) throw new Error('Set AVIARIUM_TEST_PLAYER or AVIARIUM_TEST_ADMIN to a test session cookie.')
await request('/api/progress', { expected: 401 })
assert.equal((await request('/health/ready')).status, 'ok')
for (const path of ['/api/drafts', '/api/jobs', '/api/games/sudoku/pack-drafts', '/api/games/sudoku/packs/budgies/1/export']) await request(path, { expected: 404 })
assert.equal((await fetch(origin + '/studio')).status, 404)
const feedHeaders = playerToken ? playerHeaders : adminHeaders
const leaderboardHub = await request('/api/leaderboards/games/sudoku', { headers: feedHeaders })
assert.equal('standalone' in leaderboardHub, false)

if (adminToken && playerToken) {
  await request('/api/admin/backup', { headers: playerHeaders, expected: 403 })
  await request('/api/admin/backup', { method: 'POST', headers: { ...adminHeaders, Origin: 'https://example.org' }, expected: 403 })

  const member = (await request('/api/me', { headers: playerHeaders })).user
  assert.equal(member.role, 'user')
  assert.equal('editorGames' in member, false)
  const accessPath = '/api/admin/users/' + member.id
  await request(accessPath, { method: 'PATCH', headers: playerHeaders, body: { role: 'admin' }, expected: 403 })
  await request(accessPath, { method: 'PATCH', headers: adminHeaders, body: { role: 'unknown' }, expected: 400 })
  await request(accessPath, { method: 'PATCH', headers: adminHeaders, body: { role: 'editor' }, expected: 400 })
  await request('/api/admin/users', { headers: playerHeaders, expected: 403 })
  const promoted = await request(accessPath, { method: 'PATCH', headers: adminHeaders, body: { role: 'admin' } })
  assert.equal(promoted.role, 'admin')
  assert.equal((await request('/api/me', { headers: playerHeaders })).user.role, 'admin')
  await request(accessPath, { method: 'PATCH', headers: adminHeaders, body: { role: 'user' } })

  const selected = await request('/api/games/sudoku/quick-play', { method: 'POST', headers: playerHeaders,
    body: { seed: 'smoke-progress-' + crypto.randomUUID(), difficulty: 'Easy' } })
  const level = Array.from(selected.grid, Number)
  const solution = validate(level).solution
  assert.ok(solution)
  const sessionId = crypto.randomUUID()
  const initial = { game: 'sudoku', format: 1, ruleset: 1, level: selected.id, levelRevision: selected.revision,
    board: rules.create(level), undo: [], redo: [], elapsedMs: 0, completed: false }
  const save = (data, baseRevision) => ({ data, sessionId, baseRevision, mutationId: crypto.randomUUID(), archived: false })
  const push = (body, expected = 200) => request('/api/progress', { headers: playerHeaders, method: 'POST', body, expected })
  const raw = save(initial, 0)
  const wrongQuickId = { ...initial, level: 'quick-' + '0'.repeat(36) }
  const wrongQuick = await push({ ...save(wrongQuickId, 0),
    quickPlay: { seed: 'mismatched-seed', difficulty: 'Easy', version: quickPlayVersion } }, 422)
  assert.equal(wrongQuick.code, 'level_version_unavailable')
  assert.equal((await push(raw)).revision, 1)
  assert.equal((await push(raw)).revision, 1)
  await push({ ...raw, data: { ...initial, elapsedMs: 10 } }, 409)
  const done = { ...initial, board: { ...initial.board, entries: solution }, completed: true }
  assert.equal((await push(save(done, 1))).revision, 2)
  const conflict = await push(save({ ...initial, elapsedMs: 50 }, 1))
  assert.notEqual(conflict.id, sessionId)
  assert.equal(conflict.parentId, sessionId)
  const progress = await request('/api/progress', { headers: playerHeaders })
  assert.ok(progress.completions.some(item => item.level === selected.id))
  assert.ok(progress.sessions.some(item => item.id === conflict.id))

  const savedGames = []
  for (let i = 0; i < 6; i++) {
    savedGames.push(await push({ ...save(initial, 0), updatedAt: Date.now() - (6 - i) * 60_000 }))
  }
  const retained = (await request('/api/progress', { headers: playerHeaders })).sessions
  const resumable = retained.filter(item => !item.archived && !item.data.completed)
  for (const saved of savedGames) assert.ok(resumable.some(item => item.id === saved.id))
  assert.equal(retained.find(item => item.id === savedGames[0].id).archived, false)
  const newest = savedGames.at(-1)
  assert.equal((await push({ ...save(newest.data, 0), sessionId: newest.id, archived: true })).archived, true)
  assert.equal((await push({ ...save(newest.data, newest.revision), sessionId: newest.id })).archived, true)
  if (process.env.AVIARIUM_TEST_BACKUPS) {
    const backup = await request('/api/admin/backup', { headers: adminHeaders })
    const { folder, retention, schedule } = backup
    await request('/api/admin/backup', { method: 'PUT', headers: adminHeaders,
      body: { folder: 'smoke', retention: 1, schedule: '0 3 * * *' } })
    for (let i = 0; i < 2; i++) {
      const previous = await request('/api/admin/backup', { headers: adminHeaders })
      await request('/api/admin/backup', { method: 'POST', headers: adminHeaders })
      await until(async () => {
        const status = await request('/api/admin/backup', { headers: adminHeaders })
        if (status.error) throw new Error(status.error)
        return status.last_success && status.last_success !== previous.last_success && status.archives.length === 1
      }, 'rolling backup')
    }
    await request('/api/admin/backup', { method: 'PUT', headers: adminHeaders, body: { folder, retention, schedule } })
  }
  console.info('API checks passed: permissions, save conflicts, completion', process.env.AVIARIUM_TEST_BACKUPS ? ', backups' : '')
}

const browser = await chromium.launch({ executablePath: process.env.AVIARIUM_CHROMIUM, args: ['--no-sandbox'] })
try {
  await syncPastRejectedSaves(browser, playbackToken)
  // Keep the guide and game checks on an account without the API fixtures'
  // resumable saves; those saves would otherwise fill the Continue row.
  await practiceGameGuides(browser, adminToken ?? playbackToken)
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  for (const route of ['/', '/games/sudoku', '/admin']) {
    await page.goto(origin + route)
    await page.getByRole('link', { name: 'Login with Pocket ID' }).waitFor()
    assert.equal(await page.getByRole('link').count(), 1)
    assert.equal(await page.getByRole('button').count(), 0)
    assert.equal(await page.getByRole('banner').count(), 0)
    assert.equal(await page.getByRole('heading', { name: 'Game library' }).count(), 0)
  }
  await context.addCookies([{ name: 'aviarium', value: playbackToken, url: origin }])
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await page.goto(origin)
  await page.getByRole('heading', { name: 'Game library' }).waitFor()
  assert.equal(await page.getByRole('link', { name: 'Sudoku', exact: true }).count(), 1)
  const mobileSession = await context.newCDPSession(page)
  const rail = page.locator('.app-rail')
  const layout = () => rail.evaluate(node => ({
    bottom: getComputedStyle(node).bottom,
    padding: getComputedStyle(node).paddingBottom,
  }))
  await mobileSession.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 0, bottomMax: 32 } })
  assert.deepEqual(await layout(), { bottom: '-32px', padding: '37px' })
  await mobileSession.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 32, bottomMax: 32 } })
  assert.deepEqual(await layout(), { bottom: '0px', padding: '37px' })
  await mobileSession.send('Emulation.setSafeAreaInsetsOverride', { insets: {} })
  await mobileSession.detach()
  const mobileChrome = () => rail.evaluate(element => ({
    rail: getComputedStyle(element).backgroundColor,
    document: getComputedStyle(document.documentElement).backgroundColor,
    body: getComputedStyle(document.body).backgroundColor,
    shell: getComputedStyle(document.querySelector('.app-shell')).backgroundColor,
    content: getComputedStyle(document.querySelector('.main-frame')).backgroundColor,
    header: getComputedStyle(document.querySelector('.site-header')).backgroundColor,
    theme: document.querySelector('meta[name="theme-color"]').content,
  }))
  assert.deepEqual(await mobileChrome(), {
    rail: 'rgb(255, 253, 242)', document: 'rgb(255, 253, 242)', body: 'rgb(255, 253, 242)',
    shell: 'rgb(255, 253, 242)', content: 'rgb(244, 241, 222)', header: 'rgb(255, 253, 242)', theme: '#fffdf2',
  })
  assert.equal(await page.locator('.app-rail .account-menu').evaluate(element => getComputedStyle(element).borderInlineStartWidth), '0px')
  assert.equal(await page.getByRole('contentinfo').count(), 0)
  await openSettings(page, 'About')
  await page.getByRole('heading', { name: 'About Aviarium' }).waitFor()
  await page.reload()
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  await page.getByText('Version ' + version, { exact: true }).waitFor()
  assert.equal(await page.getByRole('link', { name: 'Aviarium on GitHub' }).getAttribute('href'),
    'https://github.com/Trustadz/aviarium')
  await page.getByRole('link', { name: 'Library', exact: true }).click()

  const cardArt = page.locator('.game-card-image .game-card-art').first()
  await cardArt.waitFor()
  assert.equal(await page.locator('.game-card-image .board').count(), 0)
  assert.equal(await cardArt.evaluate(image => image.closest('.game-card-image').getBoundingClientRect().height), 184)
  assert.equal(await cardArt.evaluate(image => image.complete && image.naturalWidth > 0), true)
  const cardMetrics = await page.locator('.game-card').evaluateAll(cards => cards.map(card => {
    const image = card.querySelector('.game-card-image')?.getBoundingClientRect()
    const play = card.querySelector('.card-play')?.getBoundingClientRect()
    const bounds = card.getBoundingClientRect()
    return image && play ? { image: image.height, playRight: play.right, playBottom: play.bottom,
      right: bounds.right, bottom: bounds.bottom } : null
  }))
  assert.ok(cardMetrics.length >= 2 && cardMetrics.every(Boolean), 'every card has an image and a Play action')
  assert.equal(new Set(cardMetrics.map(card => card.image)).size, 1, 'card images share one height')
  for (const card of cardMetrics) {
    assert.ok(card.right - card.playRight < 30, 'Play sits at the card’s right edge')
    assert.ok(card.bottom - card.playBottom < 30, 'Play sits at the card’s bottom edge')
  }
  const featured = page.getByRole('region', { name: 'Featured', exact: true })
  // Dismissing the old beta announcement must not hide the stable Zip hero.
  await page.evaluate(() => localStorage.setItem('aviarium:dismissed-featured-slides', JSON.stringify(['zip-beta'])))
  await page.reload()
  await page.getByRole('heading', { name: 'Game library' }).waitFor()
  await featured.getByRole('button', { name: 'Show Zip' }).tap()
  await featured.getByRole('heading', { name: 'Zip' }).waitFor()
  const dailyDot = featured.getByRole('button', { name: 'Show Daily challenges' })
  await dailyDot.waitFor()
  if (await dailyDot.getAttribute('aria-pressed') !== 'true') await dailyDot.tap()
  assert.equal(await dailyDot.getAttribute('aria-pressed'), 'true')
  await featured.locator('.hero-challenge-art').evaluate(image => image.decode())
  await featured.getByRole('button', { name: 'View challenges' }).tap()
  await page.waitForURL('**/challenges')
  await page.getByRole('link', { name: 'Library', exact: true }).click()
  await dailyDot.tap()
  const heroTrack = featured.locator('.hero-track')
  const box = await heroTrack.boundingBox()
  assert.ok(box)
  const session = await context.newCDPSession(page)
  const startX = box.x + 24
  const startY = box.y + 24
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y: startY }] })
  for (let step = 1; step <= 6; step++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: startX - 20 * step, y: startY }],
    })
    await new Promise(resolve => setTimeout(resolve, 16))
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await session.detach()
  await featured.getByRole('heading', { name: 'Nonograms' }).waitFor()
  await featured.locator('.hero-slide[data-active] .hero-cover img').evaluate(image => image.decode())
  const header = { Cookie: 'aviarium=' + playbackToken }
  const nonogramHeroPacks = await request('/api/games/nonograms/packs', { headers: header })
  const heroCockatoos = nonogramHeroPacks.find(pack => pack.id === 'nonograms-sulphur-crested-cockatoos')
  const heroColor = nonogramHeroPacks.find(pack => pack.id === 'nonograms-color-aviary')
  const heroCover = await featured.locator('.hero-slide[data-active] .hero-cover img').getAttribute('src')
  assert.ok(heroCover, 'the Nonograms hero uses static manifest artwork')
  assert.notEqual(heroCover, heroCockatoos?.data.cover,
    'the Nonograms hero does not use the dynamic pack-cover branch')
  assert.notEqual(heroCover, heroColor?.data.cover,
    'the Nonograms hero does not use the colour pack cover')
  const featuredMinHeight = await featured.evaluate(slider => getComputedStyle(slider).minHeight)
  await featured.press('ArrowLeft')
  await featured.getByRole('heading', { name: 'Daily challenges' }).waitFor()
  await featured.getByRole('button', { name: 'Dismiss featured slide: Daily challenges' }).tap()
  await featured.getByRole('heading', { name: 'Nonograms' }).waitFor()
  assert.equal(await featured.getByRole('button', { name: 'Show Daily challenges' }).count(), 0)
  assert.equal(await featured.getByRole('button', { name: 'Show Zip' }).count(), 1)
  await featured.getByRole('button', { name: 'Explore Nonograms' }).tap()
  await page.waitForURL('**/games/nonograms')
  await page.getByRole('button', { name: 'Library' }).tap()
  await featured.getByRole('button', { name: 'Dismiss featured slide: Nonograms' }).tap()
  await featured.getByRole('heading', { name: 'Zip' }).waitFor()

  const layoutToggle = page.getByRole('button', { name: /^Library layout:/ })
  const catalog = page.locator('[data-library-layout]')
  await layoutToggle.tap()
  assert.equal(await catalog.getAttribute('data-library-layout'), 'columns')
  assert.equal(await catalog.locator('.game-card-body p').count(), 0)
  assert.equal(await catalog.locator('.card-tags').count(), 0)
  await layoutToggle.tap()
  assert.equal(await catalog.getAttribute('data-library-layout'), 'icons')
  const tiles = catalog.locator('.game-list')
  assert.equal(await tiles.evaluate(list => getComputedStyle(list).gridTemplateColumns.split(' ').length), 4)
  const tileIcons = tiles.locator('.game-app-icon img')
  assert.equal(await tileIcons.count(), 4)
  await tileIcons.evaluateAll(images => Promise.all(images.map(image => image.decode())))
  assert.ok(await tileIcons.evaluateAll(images => images.every(image =>
    image.clientWidth >= 64 && image.clientWidth <= 90 && image.clientWidth === image.clientHeight)))
  assert.deepEqual(await tiles.locator('.game-app-icon').first().evaluate(icon => {
    const style = getComputedStyle(icon)
    return { background: style.backgroundColor, shadow: style.boxShadow }
  }), { background: 'rgba(0, 0, 0, 0)', shadow: 'none' })
  assert.deepEqual(await tiles.locator('.game-app-tile-title').allTextContents(), ['2048', 'Nonograms', 'Sudoku', 'Zip'])
  assert.equal(await tiles.locator('.game-app-beta').count(), 0)
  const lightIconSources = await tileIcons.evaluateAll(images => images.map(image => image.currentSrc))
  await openSettings(page, 'Device settings')
  await chooseBrand(page, 'Theme', 'dark')
  await page.getByRole('button', { name: 'Close' }).click()
  assert.equal(await page.locator('.app').getAttribute('data-theme'), 'dark')
  await tileIcons.evaluateAll(images => Promise.all(images.map(image => image.decode())))
  const darkIconSources = await tileIcons.evaluateAll(images => images.map(image => image.currentSrc))
  assert.ok(darkIconSources.every((src, index) =>
    src !== lightIconSources[index] && (src.startsWith('data:') || src.includes('-dark-'))))
  await openSettings(page, 'Device settings')
  await chooseBrand(page, 'Theme', 'light')
  await page.getByRole('button', { name: 'Close' }).click()
  await tileIcons.evaluateAll(images => Promise.all(images.map(image => image.decode())))
  assert.deepEqual(await tileIcons.evaluateAll(images => images.map(image => image.currentSrc)), lightIconSources)
  await openSettings(page, 'Account settings')
  const betaSwitch = page.getByRole('switch', { name: 'Show beta games' })
  assert.equal(await betaSwitch.isChecked(), false)
  await page.getByText('Beta games are not fully tested and may change.').waitFor()
  const enabledPreference = page.waitForResponse(response =>
    response.url().endsWith('/api/preferences') && response.request().method() === 'PATCH')
  await betaSwitch.check()
  await enabledPreference
  await page.getByRole('button', { name: 'Close' }).click()
  await page.reload()
  await page.getByRole('heading', { name: 'Game library' }).waitFor()
  assert.equal(await catalog.getAttribute('data-library-layout'), 'icons')
  await until(async () => {
    const titles = await tiles.locator('.game-app-tile-title').allTextContents()
    return titles.includes('Zip') && titles.includes('Minesweeper') && titles.includes('Sokoban')
  }, 'beta games shown after enabling them')
  assert.deepEqual(await tiles.locator('.game-app-tile-title').allTextContents(),
    ['2048', 'Minesweeper', 'Nonograms', 'Sokoban', 'Sudoku', 'Zip'])
  assert.equal(await tiles.locator('.game-app-icon img').count(), 6)
  assert.equal(await tiles.locator('.game-app-beta').count(), 2)
  const zipCardArt = tiles.locator('.game-card-image.zip-theme img')
  for (const layout of ['rows', 'columns']) {
    await layoutToggle.tap()
    assert.equal(await catalog.getAttribute('data-library-layout'), layout)
    assert.ok(await zipCardArt.evaluate(image => {
      const art = image.getBoundingClientRect()
      const frame = image.parentElement.getBoundingClientRect()
      return getComputedStyle(image).objectFit === 'contain' && art.width <= frame.width && art.height <= frame.height
    }), `Zip artwork fits the ${layout} card`)
  }
  await layoutToggle.tap()
  assert.equal(await catalog.getAttribute('data-library-layout'), 'icons')
  const zipFeature = featured.locator('.hero-slide[data-active] .hero-cover img')
  const wideArt = await zipFeature.evaluate(async image => { await image.decode(); return image.currentSrc })
  assert.equal(await featured.evaluate(slider => getComputedStyle(slider).minHeight), featuredMinHeight)
  await featured.getByRole('button', { name: 'Explore Zip', exact: true }).tap()
  await page.getByRole('button', { name: 'Start puzzle', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Library', exact: true }).tap()
  await tiles.getByRole('link', { name: /\bZip\b/ }).tap()
  await page.getByRole('link', { name: 'How to play', exact: true }).tap()
  assert.equal(await page.locator('.game-guide-art img').evaluate(async image => {
    await image.decode()
    return image.currentSrc
  }), wideArt)
  await page.getByRole('link', { name: 'Back to menu', exact: true }).tap()
  await page.getByRole('button', { name: 'Library', exact: true }).tap()
  await featured.getByRole('button', { name: 'Dismiss featured slide: Zip' }).tap()
  const betaFeatured = featured
  await betaFeatured.getByRole('heading', { name: 'Minesweeper' }).waitFor()
  assert.equal(await betaFeatured.getByRole('button', { name: 'Explore Minesweeper' }).count(), 1)
  await page.setViewportSize({ width: 980, height: 900 })
  const tabletHeroTitle = await betaFeatured.getByRole('heading', { name: 'Minesweeper' }).evaluate(title => ({
    height: title.getBoundingClientRect().height,
    font: Number.parseFloat(getComputedStyle(title).fontSize),
  }))
  assert.ok(tabletHeroTitle.height < tabletHeroTitle.font * 1.5, 'the tablet hero title stays on one line')
  await page.setViewportSize({ width: 390, height: 844 })
  await betaFeatured.getByRole('button', { name: 'Dismiss featured slide: Minesweeper' }).tap()
  await betaFeatured.getByRole('heading', { name: 'Sokoban', exact: true }).waitFor()
  await betaFeatured.locator('.hero-slide[data-active] .hero-art-light img').evaluate(image => image.decode())
  await betaFeatured.getByRole('button', { name: 'Dismiss featured slide: Sokoban' }).tap()
  await betaFeatured.waitFor({ state: 'detached' })
  await openSettings(page, 'Account settings')
  await until(() => betaSwitch.isChecked(), 'beta preference restored after reload')
  const disabledPreference = page.waitForResponse(response =>
    response.url().endsWith('/api/preferences') && response.request().method() === 'PATCH')
  await betaSwitch.uncheck()
  await disabledPreference
  await page.getByRole('button', { name: 'Close' }).click()
  await until(async () => !(await tiles.locator('.game-app-tile-title').allTextContents()).includes('Minesweeper') &&
    !(await tiles.locator('.game-app-tile-title').allTextContents()).includes('Sokoban'),
    'beta games hidden after disabling them')
  assert.deepEqual(await tiles.locator('.game-app-tile-title').allTextContents(), ['2048', 'Nonograms', 'Sudoku', 'Zip'])
  await betaFeatured.waitFor({ state: 'detached' })
  await tiles.getByRole('link', { name: 'Sudoku' }).tap()
  const menu = page.locator('.game-menu-page')
  await menu.getByRole('button', { name: 'Add Sudoku to favorites' }).tap()
  await menu.getByRole('button', { name: 'Remove Sudoku from favorites', pressed: true }).waitFor()
  await page.getByRole('button', { name: 'Library' }).tap()
  const favoritesToggle = page.getByRole('button', { name: 'Favorites first' })
  assert.equal(await favoritesToggle.getAttribute('aria-pressed'), 'false')
  assert.deepEqual(await tiles.locator('.game-app-tile-title').allTextContents(), ['2048', 'Nonograms', 'Sudoku', 'Zip'])
  await favoritesToggle.tap()
  assert.equal(await favoritesToggle.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(await tiles.locator('.game-app-tile-title').allTextContents(), ['Sudoku', '2048', 'Nonograms', 'Zip'])
  await page.reload()
  await tiles.getByRole('link', { name: 'Sudoku' }).waitFor()
  assert.equal(await catalog.getAttribute('data-library-layout'), 'icons')
  assert.equal(await featured.count(), 0)
  assert.equal(await favoritesToggle.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(await tiles.locator('.game-app-tile-title').allTextContents(), ['Sudoku', '2048', 'Nonograms', 'Zip'])
  await layoutToggle.tap()
  const catalogSudoku = catalog.locator('.game-card').filter({ has: page.getByRole('heading', { name: 'Sudoku', exact: true }) })
  await catalogSudoku.getByRole('button', { name: 'Remove Sudoku from favorites' }).tap()
  const cardSurface = await page.locator('.game-card').filter({ has: page.getByRole('heading', { name: 'Sudoku', exact: true }) }).evaluate(card => getComputedStyle(card).backgroundColor)
  assert.equal(cardSurface, 'rgb(255, 253, 242)')
  await page.getByRole('button', { name: 'Add Sudoku to favorites' }).click()
  assert.deepEqual(await catalog.locator('.card-title h3').allTextContents(), ['Sudoku', '2048', 'Nonograms', 'Zip'])
  await favoritesToggle.tap()
  assert.equal(await favoritesToggle.getAttribute('aria-pressed'), 'false')
  assert.deepEqual(await catalog.locator('.card-title h3').allTextContents(), ['2048', 'Nonograms', 'Sudoku', 'Zip'])
  await page.getByRole('link', { name: 'Sudoku', exact: true }).waitFor()
  if (process.env.AVIARIUM_SCREENSHOTS) await page.screenshot({ path: process.env.AVIARIUM_SCREENSHOTS + '/library-mobile.png', fullPage: true })
  await openSettings(page, 'Account settings')
  await page.getByRole('dialog', { name: 'Account settings' }).waitFor()
  assert.equal(await page.getByText(/(export|import) saves/i).count(), 0)
  await page.getByRole('button', { name: 'Close' }).click()
  await openSettings(page, 'Device settings')
  await chooseBrand(page, 'Theme', 'dark')
  assert.equal(await page.locator('.app').getAttribute('data-theme'), 'dark')
  assert.deepEqual(await mobileChrome(), {
    rail: 'rgb(51, 53, 76)', document: 'rgb(51, 53, 76)', body: 'rgb(51, 53, 76)',
    shell: 'rgb(51, 53, 76)', content: 'rgb(38, 40, 60)', header: 'rgb(51, 53, 76)', theme: '#33354c',
  })
  assert.equal(await page.getByLabel('Show timer').count(), 0)
  await page.getByRole('button', { name: 'Close' }).click()
  await page.reload()
  assert.equal(await page.locator('.app').getAttribute('data-theme'), 'dark')
  await page.getByRole('link', { name: 'Sudoku', exact: true }).click()
  assert.equal(await page.getByRole('banner').count(), 1)
  assert.equal(await page.getByRole('contentinfo').count(), 0)
  assert.equal(await page.locator('.header-account .account-trigger').isVisible(), true)
  assert.equal(await page.locator('.app-rail .account-menu').isVisible(), false)
  await page.getByRole('button', { name: 'Library' }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Browse puzzles' }).count(), 0)

  const catalogContext = await browser.newContext({ viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  await catalogContext.addCookies([{ name: 'aviarium', value: playbackToken, url: origin }])
  await catalogContext.route(origin + '/api/games/sudoku/packs', route => route.abort(), { times: 1 })
  await catalogContext.addInitScript(() => {
    const originalPut = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'packs') {
        window.packCacheWriteFailed = true
        throw new DOMException('The device storage is full.', 'QuotaExceededError')
      }
      return originalPut.apply(this, args)
    }
  })
  const catalogPage = await catalogContext.newPage()
  await catalogPage.goto(origin + '/games/sudoku/packs')
  await catalogPage.getByText('Could not load packs.', { exact: true }).waitFor()
  assert.equal(await catalogPage.getByText('No packs available on this device yet.', { exact: true }).count(), 0)
  await catalogPage.getByRole('button', { name: 'Retry loading packs' }).click()
  const budgies = catalogPage.getByRole('link', { name: 'Open Budgies pack' })
  await budgies.waitFor()
  await catalogPage.waitForFunction(() => window.packCacheWriteFailed)
  await budgies.click()
  await catalogPage.getByRole('heading', { name: 'Budgies', exact: true }).waitFor()
  await catalogContext.close()
  const cachedCatalog = await browser.newContext({ serviceWorkers: 'block' })
  await cachedCatalog.addCookies([{ name: 'aviarium', value: playbackToken, url: origin }])
  const cachedCatalogPage = await cachedCatalog.newPage()
  await cachedCatalogPage.goto(origin + '/games/sudoku/packs')
  await cachedCatalogPage.getByRole('link', { name: 'Open Budgies pack' }).waitFor()
  await cachedCatalogPage.waitForFunction(() => Object.keys(localStorage)
    .some(key => key.startsWith('aviarium:pack-index:') && localStorage[key].includes('budgies')))
  await cachedCatalog.route(origin + '/api/games/sudoku/packs', route => route.abort(), { times: 1 })
  await cachedCatalogPage.reload()
  await cachedCatalogPage.getByRole('button', { name: 'Retry loading packs' }).waitFor()
  await cachedCatalogPage.getByRole('link', { name: 'Open Budgies pack' }).waitFor()
  await cachedCatalogPage.getByRole('button', { name: 'Retry loading packs' }).click()
  await cachedCatalogPage.getByRole('button', { name: 'Retry loading packs' }).waitFor({ state: 'hidden' })
  await cachedCatalogPage.getByRole('link', { name: 'Open Budgies pack' }).waitFor()
  await cachedCatalog.close()
  console.info('Pack catalog checks passed: retry, cached cards during a failed refresh, and opening a pack when the cache write fails.')

  const readerDescriptor = { seed: 'reader-smoke-' + crypto.randomUUID(), difficulty: 'Medium', version: quickPlayVersion }
  const readerGrid = generateQuickPuzzle(readerDescriptor.seed, readerDescriptor.difficulty)
  const readerSolution = validate(Array.from(readerGrid, Number)).solution
  assert.ok(readerSolution)
  const readerSeed = sudokuSeedCode(readerDescriptor.seed, readerDescriptor.difficulty, readerDescriptor.version)
  await page.goto(`${origin}/games/sudoku/settings`)
  await page.getByRole('heading', { name: 'Game settings' }).waitFor()
  await page.getByRole('switch', { name: 'Show timer' }).uncheck()
  await page.goto(`${origin}/games/sudoku/seed?code=${encodeURIComponent(readerSeed)}`)
  assert.equal(await page.getByLabel('Theme').count(), 0)
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  assert.equal(await page.getByRole('button', { name: /download/i }).count(), 0)
  await page.getByRole('button', { name: 'Start puzzle', exact: true }).click()
  let playerFrame = await sudokuRuntimeFrame(page)
  await playerFrame.getByLabel('Sudoku board', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Back' }).count(), 1)
  assert.equal(await page.getByRole('banner').count(), 0)
  assert.equal(await page.getByRole('contentinfo').count(), 0)
  const firstBlank = readerGrid.indexOf(0)
  const cellIn = (frame, value) => frame.getByRole('button', {
    name: `Row ${Math.floor(firstBlank / 9) + 1}, column ${firstBlank % 9 + 1}, ${value}`, exact: true,
  })
  await cellIn(playerFrame, 'empty').tap()
  await playerFrame.getByRole('button', { name: 'Notes', exact: true }).tap()
  await playerFrame.getByRole('button', { name: '6', exact: true }).tap()
  await cellIn(playerFrame, 'empty').getByText('6', { exact: true }).waitFor()
  await playerFrame.getByRole('button', { name: 'Undo' }).tap()
  assert.equal(await cellIn(playerFrame, 'empty').textContent(), '')
  await playerFrame.getByRole('button', { name: 'Redo' }).tap()
  await cellIn(playerFrame, 'empty').getByText('6', { exact: true }).waitFor()
  await playerFrame.getByRole('button', { name: 'Notes', exact: true }).tap()
  await cellIn(playerFrame, 'empty').press(String(readerSolution[firstBlank]))
  await page.getByRole('button', { name: 'Pause', exact: true }).tap()
  await page.getByRole('heading', { name: 'Game paused' }).waitFor()
  await page.getByRole('button', { name: 'Resume game' }).tap()
  await page.getByRole('button', { name: 'Back' }).tap()
  await page.getByRole('heading', { name: 'Play a seed' }).waitFor()
  await page.getByRole('link', { name: 'Library' }).tap()
  await page.getByRole('banner').waitFor()
  await page.waitForFunction(async () => (await caches.keys()).some(key => key.startsWith('aviarium-game-sudoku-')))
  assert.equal(await page.getByRole('button', { name: 'Remove Sudoku download' }).count(), 0)
  await openSettings(page, 'Device settings')
  await page.getByLabel('E-reader mode').check()
  await page.getByRole('button', { name: 'Close' }).tap()
  await page.getByRole('link', { name: 'Sudoku', exact: true }).tap()
  assert.equal(await page.locator('.reader').count(), 1)
  await context.setOffline(true)
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-offline'))
  const offlineReload = await page.reload()
  assert.ok(offlineReload?.fromServiceWorker(), 'offline reload uses the cached app shell')
  // Built-in pack covers and chapter art are embedded in the pack payload as
  // data URLs; they need no separate network request while offline.
  await page.locator('.app.reader[data-theme=dark]').waitFor()
  const track = page.locator('.continue-track').first()
  assert.equal(await track.evaluate(element => getComputedStyle(element).paddingBottom), '0px')
  await page.getByRole('button', { name: 'Resume', exact: true }).first().tap()
  playerFrame = await sudokuRuntimeFrame(page)
  await cellIn(playerFrame, String(readerSolution[firstBlank])).waitFor()
  await page.setViewportSize({ width: 674, height: 896 })
  await gameFitsInFrame(playerFrame, 'Sudoku e-reader portrait 674x896', '.board')
  if (process.env.AVIARIUM_SCREENSHOTS) await page.screenshot({ path: process.env.AVIARIUM_SCREENSHOTS + '/player-reader-mobile.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await gameFitsInFrame(playerFrame, 'Sudoku phone portrait 390x844', '.board')
  await assertGameAlignment(playerFrame, 'Sudoku phone portrait 390x844', '.board', 'bottom')
  await page.setViewportSize({ width: 812, height: 375 })
  await gameFitsInFrame(playerFrame, 'Sudoku phone landscape 812x375', '.board')
  await assertGameAlignment(playerFrame, 'Sudoku phone landscape 812x375', '.board', 'bottom')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // The hint panel is platform-owned, so its state, geometry and reduced-motion
  // behavior are checked in the host document while board/highlights stay in the iframe.
  const hostBox = async locator => {
    const box = await locator.boundingBox()
    assert.ok(box, 'element must have a page box')
    return { x: box.x, y: box.y, width: box.width, height: box.height }
  }
  const controlsGroupBox = async () => {
    const local = await playerFrame.locator('.play-controls').evaluate(element => {
      const rects = Array.from(element.children)
        .filter(child => child.getBoundingClientRect().height > 0)
        .map(child => child.getBoundingClientRect())
      const left = Math.min(...rects.map(rect => rect.left)), top = Math.min(...rects.map(rect => rect.top))
      const right = Math.max(...rects.map(rect => rect.right)), bottom = Math.max(...rects.map(rect => rect.bottom))
      return { x: left, y: top, width: right - left, height: bottom - top }
    })
    const frameBox = await page.locator('.cartridge-stage iframe.cartridge-frame').boundingBox()
    assert.ok(frameBox, 'the runtime frame must have a page box')
    return { x: frameBox.x + local.x, y: frameBox.y + local.y, width: local.width, height: local.height }
  }
  const boardBeforeHint = await hostBox(playerFrame.locator('.board'))
  const controlsBeforeHint = await hostBox(playerFrame.locator('.play-controls'))
  await playerFrame.getByRole('button', { name: 'Auto notes', exact: true }).click()
  await playerFrame.locator('.cell-notes').first().waitFor()
  await playerFrame.getByRole('button', { name: 'Hint', exact: true }).click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await page.locator('.cds-hint-panel').evaluate(element =>
    getComputedStyle(element).animationName), 'none', 'reduced motion removes the hint glow animation')
  assert.deepEqual(await hostBox(playerFrame.locator('.board')), boardBeforeHint,
    'opening a Sudoku hint must not resize the board')
  assert.deepEqual(await hostBox(playerFrame.locator('.play-controls')), controlsBeforeHint,
    'opening a Sudoku hint must not move the gameplay controls')
  const hintPanelBox = await hostBox(page.locator('.cds-hint-panel'))
  assert.ok(hintPanelBox.y + hintPanelBox.height <= Math.min(boardBeforeHint.y, controlsBeforeHint.y) + 0.6,
    'the hint panel never covers the board or gameplay controls')
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => element.inert), true,
    'the hint panel covers and inerts the top bar in reader mode')
  await gameFitsInFrame(playerFrame, 'Sudoku phone landscape hint 812x375', '.board')
  await page.setViewportSize({ width: 390, height: 844 })
  const readerHintNext = page.locator('.cds-hint-next')
  await readerHintNext.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.ok(await playerFrame.locator('.cell.hinted').count() > 0, 'reader hint targets are highlighted')
  assert.ok(await playerFrame.locator('.cell.hinted .cell-notes').count() > 0,
    'reader hint targets keep pencil marks')
  const readerHintStyle = await playerFrame.locator('.cell.hinted').first().evaluate(element => {
    const before = getComputedStyle(element, '::before'), after = getComputedStyle(element, '::after')
    return { beforeBorder: before.borderTopStyle, beforeColor: before.borderTopColor,
      afterBorder: after.borderTopStyle, background: getComputedStyle(element).backgroundColor }
  })
  assert.equal(readerHintStyle.beforeBorder, 'solid')
  assert.notEqual(readerHintStyle.beforeColor, 'rgba(0, 0, 0, 0)')
  assert.notEqual(readerHintStyle.afterBorder, 'solid')
  assert.notEqual(readerHintStyle.background, 'rgba(0, 0, 0, 0)')
  const readerHintTrigger = playerFrame.locator('.cds-hint-trigger')
  await readerHintNext.click({ force: true })
  await page.locator('.cds-hint-next.is-shaking').waitFor({ timeout: 1500 })
  assert.equal(await readerHintNext.evaluate(element => getComputedStyle(element).animationName), 'none',
    'reader/reduced-motion shuffle feedback is non-motion')
  await readerHintTrigger.click({ force: true })
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await page.locator('.cds-hint-panel').evaluate(element =>
    getComputedStyle(element).animationName), 'none', 'reader/reduced-motion panel attention is non-motion')
  assert.equal(await page.locator('.cds-hint-panel-heading').evaluate(element =>
    getComputedStyle(element).animationName), 'none', 'reader/reduced-motion stage movement is non-motion')
  assert.equal(await playerFrame.locator('.cds-hint-trigger.is-shaking').count(), 0,
    'the Hint button does not shake while the panel is open')
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  assert.equal(await readerHintTrigger.isDisabled(), false, 'the Hint button stays interactive for reopening')
  assert.match(await readerHintTrigger.getAttribute('aria-label'), /Hint, step 2 of 3/)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1440, height: 945 })
  await gameFitsInFrame(playerFrame, 'Sudoku desktop 1440x945', '.board')
  await assertGameAlignment(playerFrame, 'Sudoku desktop 1440x945', '.board', 'center')
  const desktopBoard = await hostBox(playerFrame.locator('.board'))
  const desktopControls = await controlsGroupBox()
  const desktopHeader = await hostBox(playerFrame.locator('.sudoku-header-region'))
  await readerHintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.waitForTimeout(250)
  const desktopHint = await hostBox(page.locator('.cds-hint-panel'))
  assert.deepEqual(await hostBox(playerFrame.locator('.board')), desktopBoard,
    'opening a desktop hint must not move the centered board')
  assert.deepEqual(await controlsGroupBox(), desktopControls,
    'opening a desktop hint must not move the centered controls')
  assert.ok(desktopHint.y + desktopHint.height <= Math.min(desktopBoard.y, desktopControls.y) + 0.6,
    'the desktop hint panel clears the centered board and controls')
  assert.ok(desktopHint.y + desktopHint.height >= desktopHeader.y + desktopHeader.height - 0.6,
    'the desktop hint panel still extends over the gameplay header')
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  await page.setViewportSize({ width: 3840, height: 1600 })
  await gameFitsInFrame(playerFrame, 'Sudoku ultrawide 3840x1600', '.board')
  await assertGameAlignment(playerFrame, 'Sudoku ultrawide 3840x1600', '.board', 'center')
  await page.setViewportSize({ width: 844, height: 390 })
  const keypadBounds = await playerFrame.getByRole('button', { name: '1', exact: true }).boundingBox()
  assert.ok(keypadBounds && keypadBounds.y + keypadBounds.height <= 390)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  await page.evaluate(() => {
    const cached = JSON.parse(localStorage.getItem('aviarium:session'))
    cached.expiresAt = new Date(Date.now() - 1000).toISOString()
    localStorage.setItem('aviarium:session', JSON.stringify(cached))
  })
  await page.reload()
  await page.getByRole('link', { name: 'Login with Pocket ID' }).waitFor()
  assert.equal(await page.locator('.board').count(), 0)
  assert.deepEqual(pageErrors, [])
  if (adminToken) {
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 945 } })
    await desktop.addCookies([{ name: 'aviarium', value: adminToken, url: origin }])
    const adminPage = await desktop.newPage()
    await adminPage.goto(origin)
    const catalog = adminPage.locator('.library')
    const card = catalog.locator('.game-card').filter({ has: adminPage.getByRole('heading', { name: 'Sudoku', exact: true }) })
    await card.waitFor()
    const libraryList = catalog.locator('.game-list')
    const libraryLayout = adminPage.getByRole('button', { name: /^Library layout:/ })
    assert.equal(await libraryList.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), 2)
    await libraryLayout.click()
    assert.equal(await libraryList.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), 3)
    await libraryLayout.click()
    assert.equal(await libraryList.evaluate(el => getComputedStyle(el).display), 'flex')
    await libraryLayout.click()
    const cardColor = await card.evaluate(el => getComputedStyle(el).backgroundColor)
    const artHeight = await card.locator('.game-card-image').evaluate(el => el.clientHeight)
    assert.equal(await adminPage.getByRole('link', { name: 'Studio', exact: true }).count(), 0)
    const search = catalog.getByRole('textbox', { name: 'Search games' })
    await search.fill('no matching game')
    await catalog.getByText('No games match this view.').waitFor()
    await search.fill('Sudoku')
    await card.waitFor()
    await search.clear()
    await adminPage.getByRole('navigation', { name: 'Main navigation' }).waitFor()
    await openSettings(adminPage, 'Administration')
    await adminPage.getByRole('heading', { name: 'Administration' }).waitFor()
    await adminPage.getByRole('button', { name: 'Run now' }).waitFor()
    if (playerToken) {
      await adminPage.getByRole('tab', { name: 'Users', exact: true }).click()
      await adminPage.getByRole('heading', { name: 'Users' }).waitFor()
      assert.equal(await adminPage.getByRole('tab', { name: 'Packs', exact: true }).count(), 0)
      const users = await request('/api/admin/users', { headers: adminHeaders })
      const playerMember = (await request('/api/me', { headers: playerHeaders })).user
      assert.ok(users.every(user => !('editorGames' in user)))
      assert.ok(users.some(user => user.id === playerMember.id))
    }
    await desktop.close()
  }
  if (playerToken) {
    const descriptor = { seed: 'continue-smoke-' + crypto.randomUUID(), difficulty: 'Medium', version: quickPlayVersion }
    const quickId = await quickPlayId(descriptor)
    const quickGrid = generateQuickPuzzle(descriptor.seed, descriptor.difficulty)
    const blank = quickGrid.indexOf('0')
    const digit = validate(Array.from(quickGrid, Number)).solution[blank]
    const label = `Row ${Math.floor(blank / 9) + 1}, column ${blank % 9 + 1}, `
    const first = await browser.newContext()
    const second = await browser.newContext()
    for (const context of [first, second]) await context.addCookies([{ name: 'aviarium', value: playerToken, url: origin }])
    const deviceA = await first.newPage()
    await deviceA.goto(origin)
    await deviceA.getByRole('button', { name: 'Account menu' }).filter({ hasText: 'Test Player' }).waitFor()
    const seedCode = sudokuSeedCode(descriptor.seed, descriptor.difficulty, descriptor.version)
    await deviceA.goto(`${origin}/games/sudoku/seed?code=${encodeURIComponent(seedCode)}`)
    await deviceA.getByRole('button', { name: 'Start puzzle', exact: true }).click()
    const deviceAFrame = await sudokuRuntimeFrame(deviceA)
    await deviceAFrame.getByRole('button', { name: label + 'empty', exact: true }).press(String(digit))
    await deviceA.getByRole('button', { name: 'Back' }).click()
    await until(async () => {
      const progress = await request('/api/progress', { headers: playerHeaders })
      return progress.sessions.some(item => item.data.level === quickId && item.data.board.entries[blank] === digit)
    }, 'device A progress upload')
    await deviceA.waitForFunction(async () => (await caches.keys()).some(key => key.startsWith('aviarium-game-sudoku-')))
    const deviceB = await second.newPage()
    await deviceB.goto(origin)
    await deviceB.getByRole('heading', { name: 'Game library' }).waitFor()
    await deviceB.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
    assert.equal(await deviceB.evaluate(async () => (await caches.keys()).some(key => key.startsWith('aviarium-game-sudoku-'))), false)
    assert.equal(await deviceB.getByRole('button', { name: 'Remove Sudoku download' }).count(), 0)
    await deviceB.getByRole('link', { name: 'Sudoku', exact: true }).click()
    const savedRow = deviceB.getByRole('region', { name: 'Continue' }).getByRole('listitem').filter({ hasText: 'Medium' })
    const savedCard = savedRow.first()
    await savedCard.waitFor()
    assert.equal((await savedCard.locator('.continue-card-title').innerText()).trim(), 'Sudoku')
    assert.match(await savedCard.locator('.continue-card-detail').innerText(), /Classic\s+Medium/)
    assert.ok(await savedCard.locator('.continue-card-art-image').count(), 'the saved card uses game artwork')
    assert.deepEqual(await deviceB.locator('.game-menu-page > section h2').evaluateAll(headings =>
      headings.map(heading => heading.textContent)), ['Continue', 'Quick Play'])
    assert.deepEqual(await deviceB.locator('.game-menu-destination').allTextContents(),
      ['Play a seed', 'Packs', 'Leaderboards', 'History', 'How to play', 'Game settings'])
    assert.equal(await deviceB.locator('.game-menu-destination .game-menu-destination-icon svg').count(), 6,
      'every game-menu destination uses a shared action icon')
    assert.equal(await deviceB.locator('.quick-play-card-icon svg').count(), 1,
      'the Quick Play card uses the shared action icon')
    await savedRow.getByRole('button', { name: 'Resume' }).first().click()
    const deviceBFrame = await sudokuRuntimeFrame(deviceB)
    await deviceBFrame.getByRole('button', { name: label + digit, exact: true }).waitFor()
    await first.close()
    await second.close()
  }
  const packContext = await browser.newContext({ viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true })
  await packContext.addCookies([{ name: 'aviarium', value: playbackToken, url: origin }])
  const packPage = await packContext.newPage()
  await packPage.goto(origin + '/games/sudoku/packs')
  await packPage.getByRole('link', { name: 'Open Budgies pack' }).click()
  await packPage.getByRole('button', { name: 'Follow the trail' }).click()
  const current = packPage.locator('.pack-trail [aria-current=step]')
  await current.getByRole('heading', { name: 'Garden Perch' }).waitFor()
  assert.equal(await packPage.getByRole('button', { name: 'Play Eucalyptus Grove', exact: true }).count(), 0)
  assert.match(await packPage.locator('.pack-stop-card').nth(1).innerText(), /Solve Garden Perch to unlock/)
  const pins = await packPage.locator('.pack-stop-marker').evaluateAll(markers => markers.map(marker => {
    const { left, top } = marker.getBoundingClientRect()
    return { left, top }
  }))
  assert.equal(pins.length, 12)
  assert.ok(pins[0].left < pins[1].left && pins[0].left === pins[2].left)
  assert.ok(pins[0].top > pins[1].top && pins[1].top > pins[2].top)
  assert.ok(pins[0].top < 700 && pins[0].top > 0)
  assert.ok(await packPage.locator('.pack-roadmap').evaluate(roadmap => {
    const info = roadmap.querySelector('.pack-trail-heading').getBoundingClientRect()
    const trail = roadmap.querySelector('.pack-trail').getBoundingClientRect()
    return info.bottom <= trail.top
  }))
  assert.ok(await packPage.getByRole('button', { name: 'Back Budgies pack', exact: true }).evaluate(button =>
    button.getBoundingClientRect().top >= 0 && button.getBoundingClientRect().bottom <= innerHeight))
  assert.equal(await packPage.evaluate(() => document.documentElement.scrollWidth), 320)

  const headers = playerToken ? playerHeaders : adminHeaders
  const pack = (await request('/api/games/sudoku/packs', { headers })).find(item => item.id === 'budgies')
  assert.deepEqual(pack.data.chapters.map(chapter => chapter.puzzles.length), [12, 16, 20, 18, 24, 18])
  const firstGrid = Array.from(pack.data.chapters[0].puzzles[0].grid, Number)
  const firstSolution = validate(firstGrid).solution
  assert.ok(firstSolution)
  await current.getByRole('button', { name: /^(Play|Resume|Replay) Garden Perch$/ }).click()
  const packFrame = await sudokuRuntimeFrame(packPage)
  const cells = packFrame.getByLabel('Sudoku board', { exact: true }).getByRole('button')
  for (const [index, given] of firstGrid.entries()) {
    if (!given) await cells.nth(index).press(String(firstSolution[index]))
  }
  const resultStanding = packPage.getByRole('dialog').getByRole('list', { name: 'Leaderboard standings' }).locator('[data-you=true]').first()
  await resultStanding.waitFor()
  assert.equal(await resultStanding.locator('.you-badge').count(), 0)
  await packPage.getByRole('button', { name: 'To pack', exact: true }).click()
  await current.getByRole('heading', { name: 'Eucalyptus Grove' }).waitFor()
  assert.equal(await current.getByRole('button', { name: 'Play Eucalyptus Grove', exact: true }).isEnabled(), true)
  assert.equal(await packPage.getByRole('button', { name: 'Replay Garden Perch', exact: true }).isEnabled(), true)
  const roadmapStanding = packPage.locator('#stop-1 .pack-mini-standings [data-you=true]')
  await roadmapStanding.waitFor()
  assert.equal(await roadmapStanding.locator('.you-badge').count(), 0)
  assert.equal(await packPage.locator('#stop-1 h2').innerText(), '1. Garden Perch')
  await roadmapReturnFits(packPage, 'Garden Perch', 'Eucalyptus Grove')

  const chapterLevels = packLevels(pack)
  const firstChapterLevels = chapterLevels.filter(level => level.pack?.chapter === 'chapter-1')
  const firstChapterLevel = firstChapterLevels[0]
  const secondChapterLevel = chapterLevels.find(level => level.pack?.chapter === 'chapter-2')
  assert.ok(firstChapterLevel && secondChapterLevel)
  const chapterHeaders = playerToken ? playerHeaders : adminHeaders
  const chapterBoard = level => {
    const board = rulesFor(level.ruleset === 2, level.grid.length === 36 ? 6 : 9).create(Array.from(level.grid, Number))
    board.entries = validate(board.entries).solution
    return board
  }
  const completeChapterLevel = (level, expected = 200) => request('/api/progress', {
    method: 'POST', headers: chapterHeaders, expected,
    body: { mutationId: crypto.randomUUID(), sessionId: crypto.randomUUID(), baseRevision: 0, archived: false,
      data: { game: 'sudoku', format: 1, ruleset: level.ruleset, level: level.id, levelRevision: level.revision,
        packRevision: pack.revision, board: chapterBoard(level), undo: [], redo: [],
        elapsedMs: 50, completed: true } },
  })
  assert.equal((await completeChapterLevel(secondChapterLevel, 422)).code, 'pack_chapter_locked')

  const overview = origin + '/games/sudoku/packs/' + pack.id + '/' + pack.revision
  await packPage.goto(overview)
  await packPage.locator('.pack-chapter-card').first().waitFor()
  assert.equal(await packPage.locator('.pack-chapter-card').count(), 6)
  assert.equal(await packPage.locator('.pack-chapter-card').first().getByRole('button', { name: 'Follow the trail' }).isEnabled(), true)
  const firstChapterCard = packPage.locator('.pack-chapter-card').first()
  const secondChapterCard = packPage.locator('.pack-chapter-card').nth(1)
  await secondChapterCard.getByText('Locked', { exact: true }).waitFor()
  assert.match(await secondChapterCard.innerText(), /Complete the previous chapter to unlock/)
  assert.equal(await secondChapterCard.getByRole('button', { name: 'Follow the trail' }).count(), 0)

  await packPage.goto(overview + '/chapters/chapter-2')
  await packPage.getByText('Complete the previous chapter to unlock this chapter.', { exact: true }).waitFor()

  for (const level of firstChapterLevels) await completeChapterLevel(level)
  await packPage.goto(overview)
  await secondChapterCard.getByRole('button', { name: 'Follow the trail' }).waitFor()
  await firstChapterCard.getByText('Completed', { exact: true }).waitFor()
  assert.equal(await secondChapterCard.getByText('Locked', { exact: true }).count(), 0)
  await secondChapterCard.getByRole('button', { name: 'Follow the trail' }).click()
  const secondChapterLevelButton = packPage.getByRole('button', { name: 'Play ' + secondChapterLevel.title, exact: true })
  await secondChapterLevelButton.waitFor()
  assert.equal(await secondChapterLevelButton.isEnabled(), true)
  await packPage.getByRole('button', { name: /^Back .+ pack$/ }).click()
  await packPage.locator('.pack-chapter-card').first().getByRole('button', { name: 'Follow the trail' }).click()
  await packPage.getByRole('button', { name: 'Replay ' + firstChapterLevel.title, exact: true }).waitFor()
  await packContext.close()
  console.info('Chapter overview checks passed: ordered unlock, locked direct link, server rejection, and back to the overview.')
  console.info('Pack trail checks passed: bottom-to-top pins, visible next stop, and unlocking the next stop.')

  const quickPlayContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await quickPlayContext.addCookies([{ name: 'aviarium', value: playbackToken, url: origin }])
  const quickPlayPage = await quickPlayContext.newPage()
  const serverGenerations = []
  quickPlayPage.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/games/sudoku/quick-play')
      serverGenerations.push(request.url())
  })
  await quickPlayPage.goto(origin + '/games/sudoku')
  await quickPlayPage.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await until(() => quickPlayPage.evaluate(async () => {
    for (const name of await caches.keys()) {
      if (!name.startsWith('aviarium-game-sudoku-')) continue
      if (await caches.match('/__aviarium/last-played', { cacheName: name })) return true
    }
    return false
  }), 'Sudoku offline download')
  await quickPlayContext.setOffline(true)
  await quickPlayPage.reload()
  await quickPlayPage.getByRole('button', { name: 'Start puzzle', exact: true }).click()
  const quickStartFrame = await sudokuRuntimeFrame(quickPlayPage)
  await quickStartFrame.getByRole('heading', { name: 'Sudoku', level: 1 }).waitFor()
  await quickStartFrame.locator('.cds-gameplay-header-subtitle').filter({ hasText: 'Quick Play' }).waitFor()
  await quickPlayPage.getByRole('button', { name: 'Back', exact: true }).click()
  await quickPlayPage.getByRole('button', { name: 'Start puzzle', exact: true }).waitFor()

  const descriptor = { seed: 'offline-smoke-' + crypto.randomUUID(), difficulty: 'Medium', version: quickPlayVersion }
  const quickId = await quickPlayId(descriptor)
  const oldId = 'quick-' + createHash('sha256').update(JSON.stringify([descriptor.version, descriptor.difficulty, descriptor.seed]))
    .digest('hex').slice(0, 36)
  assert.equal(quickId, oldId)
  const quickGrid = generateQuickPuzzle(descriptor.seed, descriptor.difficulty)
  const solutionValues = validate(Array.from(quickGrid, Number)).solution
  const blank = quickGrid.indexOf('0')
  const quickCell = `Row ${Math.floor(blank / 9) + 1}, column ${blank % 9 + 1}, `
  const offlineSeedUrl = `${origin}/games/sudoku/seed?code=${encodeURIComponent(sudokuSeedCode(descriptor.seed, descriptor.difficulty, descriptor.version))}`
  for (let attempt = 0; ; attempt++) {
    try {
      await quickPlayPage.goto(offlineSeedUrl, { waitUntil: 'domcontentloaded' })
      break
    } catch (error) {
      if (attempt >= 2) throw error
      await new Promise(resolve => setTimeout(resolve, 400))
    }
  }
  await quickPlayPage.locator('.seed-result').waitFor()
  assert.match(await quickPlayPage.locator('.seed-result').innerText(), /Sudoku[\s\S]*Classic[\s\S]*Medium/)
  await quickPlayPage.getByRole('button', { name: 'Start puzzle', exact: true }).click()
  let quickFrame = await sudokuRuntimeFrame(quickPlayPage)
  let quickBoard = quickFrame.getByLabel('Sudoku board', { exact: true })
  await quickBoard.waitFor()
  assert.equal((await quickBoard.getByRole('button').allTextContents()).map(digit => digit.trim() || '0').join(''), quickGrid,
    'seed ' + descriptor.seed)

  // Holding a digit marks every given that uses it, including peers of the
  // selected empty square that would otherwise keep the related-cell shade.
  const peerOf = index => {
    const row = Math.floor(index / 9), col = index % 9
    const boxRow = Math.floor(row / 3) * 3, boxCol = Math.floor(col / 3) * 3
    return [...new Set([...Array(9).keys()].flatMap(offset => [
      row * 9 + offset, offset * 9 + col,
      (boxRow + Math.floor(offset / 3)) * 9 + boxCol + offset % 3,
    ]))].filter(peer => peer !== index)
  }
  let held
  for (let digit = 1; digit <= 9 && !held; digit++) {
    const count = [...quickGrid].filter(value => value === String(digit)).length
    if (count < 2 || count >= 9) continue
    for (let given = 0; given < 81 && !held; given++) {
      if (quickGrid[given] !== String(digit)) continue
      const peer = peerOf(given).find(index => quickGrid[index] === '0')
      if (peer !== undefined) held = { digit, given, peer }
    }
  }
  assert.ok(held, 'the seeded puzzle has a holdable digit and an empty peer')
  const peer = quickFrame.getByRole('button', {
    name: `Row ${Math.floor(held.peer / 9) + 1}, column ${held.peer % 9 + 1}, empty`, exact: true,
  })
  await peer.tap()
  const notesToggle = quickFrame.getByRole('button', { name: 'Notes', exact: true })
  const otherNote = held.digit % 9 + 1
  await notesToggle.tap()
  await peer.press(String(held.digit))
  await peer.press(String(otherNote))
  await notesToggle.tap()
  const highlightedNotes = quickBoard.locator('.note-match')
  assert.equal(await highlightedNotes.count(), 0)
  const heldPad = quickFrame.locator('.number-pad button').nth(held.digit - 1)
  await heldPad.scrollIntoViewIfNeeded()
  const heldPadBox = await heldPad.boundingBox()
  assert.ok(heldPadBox)
  await quickPlayPage.mouse.move(heldPadBox.x + heldPadBox.width / 2, heldPadBox.y + heldPadBox.height / 2)
  await quickPlayPage.mouse.down()
  await quickPlayPage.waitForTimeout(600)
  assert.equal(await heldPad.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(await highlightedNotes.allTextContents(), [String(held.digit)])
  const noteWeight = note => note.evaluate(element => Number(getComputedStyle(element).fontWeight))
  assert.ok(await noteWeight(highlightedNotes) > await noteWeight(peer.getByText(String(otherNote), { exact: true })))
  const markedCells = await quickBoard.locator('.cell').evaluateAll((cells, digit) => cells.map((cell, index) => {
    const style = getComputedStyle(cell)
    return { index, value: cell.textContent, className: cell.className,
      background: style.backgroundColor, shadow: style.boxShadow }
  }).filter(cell => cell.value === String(digit)), held.digit)
  assert.ok(markedCells.length > 1)
  assert.ok(markedCells.every(cell => cell.className.includes('locked-match')), 'every matching cell is marked')
  assert.ok(markedCells.find(cell => cell.index === held.given)?.className.includes('related'),
    'a related given is marked too')
  assert.equal(new Set(markedCells.map(cell => cell.background)).size, 1)
  assert.ok(markedCells.every(cell => cell.shadow !== 'none'))
  const peerStyle = await quickBoard.locator('.cell').nth(held.peer).evaluate(cell => ({
    className: cell.className, background: getComputedStyle(cell).backgroundColor,
  }))
  assert.ok(peerStyle.className.includes('selected'))
  assert.ok(!peerStyle.className.includes('locked-match'))
  assert.notEqual(peerStyle.background, markedCells[0].background)
  await quickPlayPage.mouse.up()
  await quickPlayPage.waitForTimeout(150)
  assert.equal(await heldPad.getAttribute('aria-pressed'), 'true', 'the held digit stays locked')
  await heldPad.tap()
  await highlightedNotes.first().waitFor({ state: 'detached' })
  await quickBoard.locator('.cell').nth(held.given).tap()
  assert.deepEqual(await highlightedNotes.allTextContents(), [String(held.digit)])
  assert.deepEqual(await peer.locator('.cell-notes span').allTextContents(),
    Array.from({ length: 9 }, (_, i) => [held.digit, otherNote].includes(i + 1) ? String(i + 1) : ''))

  await quickFrame.getByRole('button', { name: quickCell + 'empty', exact: true }).press(String(solutionValues[blank]))
  await quickPlayPage.getByRole('button', { name: 'Back', exact: true }).click()
  await quickPlayPage.getByRole('heading', { name: 'Play a seed' }).waitFor()
  await quickPlayPage.getByRole('button', { name: 'Back', exact: true }).click()
  await quickPlayPage.getByRole('heading', { name: 'Sudoku', exact: true, level: 1 }).waitFor()
  await quickPlayPage.reload()
  await quickPlayPage.getByRole('button', { name: 'Resume', exact: true }).first().click()
  quickFrame = await sudokuRuntimeFrame(quickPlayPage)
  quickBoard = quickFrame.getByLabel('Sudoku board', { exact: true })
  await quickFrame.getByRole('button', { name: quickCell + solutionValues[blank], exact: true }).waitFor()
  await quickPlayContext.setOffline(false)
  await quickPlayPage.waitForFunction(() => !document.documentElement.hasAttribute('data-offline'))
  await quickPlayPage.getByRole('button', { name: 'Back', exact: true }).click()
  const playbackHeaders = playerToken ? playerHeaders : adminHeaders
  await until(async () => {
    const progress = await request('/api/progress', { headers: playbackHeaders })
    return progress.levels.some(level => level.id === quickId && level.grid === quickGrid) &&
      progress.sessions.some(item => item.data.level === quickId && item.data.board.entries[blank] === solutionValues[blank])
  }, 'offline Quick Play progress and puzzle sync')
  assert.deepEqual(serverGenerations, [])
  const legacyQuickPlay = await request('/api/games/sudoku/quick-play', { method: 'POST', headers: playbackHeaders, body: descriptor })
  assert.equal(legacyQuickPlay.id, quickId)
  assert.equal(legacyQuickPlay.grid, quickGrid)
  await quickPlayPage.getByRole('heading', { name: 'Sudoku', exact: true, level: 1 }).waitFor()
  await quickPlayContext.setOffline(true)
  await chooseBrand(quickPlayPage, 'Variation', '6')
  await quickPlayPage.getByRole('button', { name: 'Start puzzle', exact: true }).click()
  quickFrame = await sudokuRuntimeFrame(quickPlayPage)
  quickBoard = quickFrame.getByLabel('Sudoku board', { exact: true })
  await quickBoard.waitFor()
  assert.equal(await quickBoard.getAttribute('data-size'), '6')
  const miniGrid = (await quickBoard.getByRole('button').allTextContents()).map(digit => digit.trim() || '0').join('')
  const miniSolution = validate(Array.from(miniGrid, Number)).solution
  const miniBlank = miniGrid.indexOf('0')
  const miniDigit = miniSolution[miniBlank]
  assert.equal(await quickFrame.getByRole('button', { name: '7', exact: true }).count(), 0)
  await gameFitsInFrame(quickFrame, 'Mini Sudoku phone portrait 390x844', '.board[data-size="6"]')
  const miniGivens = Array.from(miniGrid).filter(digit => digit !== '0')
  const heldMiniDigit = miniGivens.find(digit => miniGivens.filter(given => given === digit).length < 6)
  assert.ok(heldMiniDigit)
  const miniPad = quickFrame.getByLabel('Digits', { exact: true }).getByRole('button', { name: heldMiniDigit, exact: true })
  await miniPad.hover()
  await quickPlayPage.mouse.down()
  await quickBoard.locator('.cell.given.locked-match').first().waitFor()
  await quickPlayPage.mouse.up()
  assert.equal(await quickBoard.locator('.cell.given.locked-match').count(),
    miniGivens.filter(digit => digit === heldMiniDigit).length)
  await quickFrame.getByRole('button', { name: 'Erase', exact: true }).tap()
  await quickBoard.getByRole('button').nth(miniBlank).press(String(miniDigit))
  await quickPlayContext.setOffline(false)
  await quickPlayPage.getByRole('button', { name: 'Back', exact: true }).click()
  await until(async () => {
    const progress = await request('/api/progress', { headers: playbackHeaders })
    return progress.sessions.some(item => item.data.game === 'sudoku' && item.data.ruleset === 3 &&
      item.data.board.entries[miniBlank] === miniDigit)
  }, 'offline Mini Sudoku sync')
  await quickPlayContext.close()
  console.info('Sudoku Quick Play checks passed, including Mini Sudoku played offline and synced.')

  const nonogramApi = '/api/games/nonograms'
  const packs = await request(nonogramApi + '/packs', { headers: playbackHeaders })
  const cockatoos = packs.find(pack => pack.id === 'nonograms-sulphur-crested-cockatoos')
  assert.ok(cockatoos, 'the built-in cockatoo pack is available')
  assert.deepEqual(cockatoos.data.chapters.map(chapter => chapter.puzzles.length), [14, 18, 16, 22, 20, 18])
  const colorPack = packs.find(pack => pack.id === 'nonograms-color-aviary')
  assert.ok(colorPack, 'the built-in color pack is available')
  assert.equal(colorPack.data.chapters[0].puzzles.length, 6)
  assert.ok(cockatoos.data.cover.startsWith('data:image/webp;base64,'))
  const [egg, nest] = nonogramLevels(cockatoos)
  const submitNonogram = (data, expected) => request('/api/progress', { method: 'POST', headers: playbackHeaders, expected,
    body: { data, sessionId: crypto.randomUUID(), mutationId: crypto.randomUUID(), baseRevision: 0, archived: false } })
  assert.equal((await submitNonogram(createNonogramAttempt(nest, cockatoos), 422)).code, 'pack_stop_locked')
  const falseSolve = { ...createNonogramAttempt(egg, cockatoos), completed: true }
  const gameRejection = await submitNonogram(falseSolve, 422)
  assert.equal(gameRejection.code, 'saved_solution_invalid')
  assert.equal(gameRejection.game, 'nonograms')
  assert.equal(gameRejection.error, 'This save does not contain a valid solution.')

  const nonogramContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await nonogramContext.addCookies([{ name: 'aviarium', value: playbackToken, url: origin }])
  const nonogramPage = await nonogramContext.newPage()
  await nonogramPage.goto(origin + '/games/nonograms')
  await nonogramPage.goto(origin + '/games/nonograms/packs')
  await nonogramPage.getByRole('link', { name: 'Open Sulphur-crested Cockatoos pack' }).tap()
  await nonogramPage.getByRole('button', { name: 'Follow the trail' }).tap()
  await nonogramPage.getByRole('button', { name: 'Play Cockatoo Egg' }).tap()
  let nonogramFrame = await nonogramRuntimeFrame(nonogramPage)
  assert.equal(await nonogramFrame.locator('.cds-gameplay-header h1').innerText(), 'Nonograms')
  assert.equal(await nonogramFrame.locator('.cds-gameplay-header-subtitle').innerText(),
    'Sulphur-crested Cockatoos · Cockatoo Egg · 5 × 5')
  assert.equal(await nonogramFrame.locator('.pack-play-art').count(), 1)
  assert.match(await nonogramFrame.locator('.nonogram-play').getAttribute('class'), /cds-gameplay-page/)
  assert.equal(await nonogramFrame.locator('.pack-play-art').evaluate(element => {
    const rect = element.getBoundingClientRect()
    return rect.width >= innerWidth - 1 && rect.height >= innerHeight - 1
  }), true, 'the pack art backdrop fills the runtime page')
  const squares = nonogramFrame.locator('.nonogram-cell')
  assert.equal(await squares.count(), 25)
  assert.equal(await nonogramFrame.locator('.nonogram-play [role="status"]').count(), 0,
    'no unsolicited in-play feedback text is shown')
  // Progressive shared hint panel: a line, its forced squares, then one square.
  const hintTrigger = nonogramFrame.locator('.cds-hint-trigger')
  await hintTrigger.tap()
  const hintPanel = nonogramPage.locator('.cds-hint-panel')
  await hintPanel.waitFor()
  assert.equal(await hintPanel.getAttribute('data-open'), 'true')
  assert.equal(await nonogramPage.locator('.cartridge-topbar').evaluate(element => element.inert), true,
    'the platform hint panel covers the top bar')
  assert.ok(await nonogramFrame.locator('.nonogram-cell[data-hint-line=true]').count() > 0,
    'a hint highlights the line to inspect')
  assert.equal(await nonogramPage.locator('.cds-hint-ring').count(), 1,
    'the hint trigger carries a circular cooldown ring')
  assert.equal(await nonogramFrame.locator('.cds-hint-trigger-time').count(), 0,
    'the shared trigger has no numeric countdown')
  const hintNext = nonogramPage.locator('.cds-hint-next')
  await until(async () => (await hintNext.getAttribute('aria-disabled')) === 'true',
    'the first hint stage starts on cooldown')
  await until(async () => (await hintNext.getAttribute('aria-disabled')) !== 'true',
    'the first hint stage is available')
  await hintNext.tap()
  await nonogramPage.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.ok(await nonogramFrame.locator('.nonogram-cell[data-hint-cell=true]').count() > 0,
    'a hint highlights the squares the clues force')
  await until(async () => (await hintNext.getAttribute('aria-disabled')) === 'true',
    'the deeper hint resets the cooldown')
  await until(async () => (await hintNext.getAttribute('aria-disabled')) !== 'true',
    'the deeper hint is available')
  await hintNext.tap()
  await nonogramPage.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('3 of 3'))
  assert.equal(await nonogramFrame.locator('.nonogram-cell[data-hint-target=true]').count(), 1,
    'the final hint stage names one square')
  await nonogramPage.getByRole('button', { name: 'Close hint', exact: true }).tap()
  await hintPanel.waitFor({ state: 'detached' })
  assert.equal(await hintTrigger.getAttribute('aria-expanded'), 'false')
  assert.match(await hintTrigger.getAttribute('aria-label'), /Hint, step 3 of 3/)
  assert.equal(await nonogramFrame.locator('.cds-hint-trigger-fill').count(), 1,
    'a successful hint starts the cooldown')
  const middle = squares.nth(1)
  await nonogramFrame.getByRole('button', { name: 'Mark blank', exact: true }).tap()
  await middle.tap()
  await nonogramFrame.getByRole('button', { name: 'Fill', exact: true }).tap()
  await middle.tap()
  assert.equal(await middle.getAttribute('data-mark'), '2')
  const dragPoint = async index => {
    const local = await squares.nth(index).evaluate(element => {
      const rect = element.getBoundingClientRect()
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    })
    const bounds = await nonogramPage.locator('.cartridge-stage iframe.cartridge-frame').boundingBox()
    return [bounds.x + local.x, bounds.y + local.y]
  }
  await nonogramPage.mouse.move(...await dragPoint(0))
  await nonogramPage.mouse.down()
  await nonogramPage.mouse.move(...await dragPoint(2))
  await nonogramPage.mouse.up()
  assert.deepEqual(await squares.evaluateAll(items => items.slice(0, 3).map(item => item.dataset.mark)), ['1', '2', '1'])
  const rowClue = nonogramFrame.locator('.nonogram-row-clue').first()
  assert.equal(await rowClue.getAttribute('data-conflict'), 'true')
  assert.equal(await nonogramFrame.locator('.nonogram-row-status').count(), 0)
  assert.match(await rowClue.evaluate(element => getComputedStyle(element).animationName), /nonogram-shake/)
  assert.match(await middle.getAttribute('aria-description'), /row clues/)
  const undo = nonogramFrame.getByRole('button', { name: 'Undo', exact: true })
  await undo.click()
  assert.deepEqual(await squares.evaluateAll(items => items.slice(0, 3).map(item => item.dataset.mark)), ['0', '2', '0'])
  assert.equal(await rowClue.getAttribute('data-conflict'), 'false')
  const columnClue = nonogramFrame.locator('.nonogram-column-clues > div').first()
  await squares.nth(0).tap()
  await squares.nth(5).tap()
  assert.equal(await columnClue.getAttribute('data-conflict'), 'true')
  await undo.click()
  assert.equal(await columnClue.getAttribute('data-conflict'), 'false')
  await undo.click()
  const nonogramBoard = '.nonogram-board'
  // Fill one square in the clue-1 first row. It fulfills that row even though the
  // board is not solved and the square is not in the solution.
  await squares.nth(0).tap()
  const middleColumnClue = nonogramFrame.locator('.nonogram-column-clues > div').nth(1)
  assert.equal(await rowClue.getAttribute('data-complete'), 'true')
  assert.equal(await nonogramFrame.locator('.nonogram-row-status').count(), 0)
  assert.ok(Number(await rowClue.evaluate(element => getComputedStyle(element).opacity)) < 1)
  assert.equal(await middleColumnClue.getAttribute('data-complete'), 'false')
  assert.match(await middle.getAttribute('aria-description'), /Row clues fulfilled/)
  assert.doesNotMatch(await middle.getAttribute('aria-description'), /Column clues fulfilled/)
  assert.equal(await nonogramFrame.locator(nonogramBoard).getAttribute('data-solved'), 'false')
  await undo.click()
  assert.equal(await rowClue.getAttribute('data-complete'), 'false')
  await gameFitsInFrame(nonogramFrame, 'Nonogram phone portrait 390x844', nonogramBoard)
  await assertGameAlignment(nonogramFrame, 'Nonogram phone portrait 390x844', nonogramBoard, 'bottom')
  await nonogramPage.setViewportSize({ width: 375, height: 812 })
  await gameFitsInFrame(nonogramFrame, 'Nonogram phone portrait 375x812', nonogramBoard)
  await assertGameAlignment(nonogramFrame, 'Nonogram phone portrait 375x812', nonogramBoard, 'bottom')
  await nonogramPage.setViewportSize({ width: 812, height: 375 })
  await gameFitsInFrame(nonogramFrame, 'Nonogram phone landscape 812x375', nonogramBoard)
  await assertGameAlignment(nonogramFrame, 'Nonogram phone landscape 812x375', nonogramBoard, 'bottom')
  await nonogramPage.setViewportSize({ width: 1440, height: 945 })
  await gameFitsInFrame(nonogramFrame, 'Nonogram desktop 1440x945', nonogramBoard)
  await assertGameAlignment(nonogramFrame, 'Nonogram desktop 1440x945', nonogramBoard, 'center')
  await nonogramPage.setViewportSize({ width: 3840, height: 1600 })
  await gameFitsInFrame(nonogramFrame, 'Nonogram ultrawide 3840x1600', nonogramBoard)
  await assertGameAlignment(nonogramFrame, 'Nonogram ultrawide 3840x1600', nonogramBoard, 'center')
  await nonogramPage.setViewportSize({ width: 390, height: 844 })
  const beforeComplete = await nonogramFrame.locator(nonogramBoard).boundingBox()
  const target = solveByDeduction(egg.content).cells
  for (const [index, mark] of target.entries()) if (mark === 1) await squares.nth(index).tap()
  const resultSheet = nonogramPage.locator('.result-sheet-overlay')
  await resultSheet.waitFor()
  const afterComplete = await nonogramFrame.locator(nonogramBoard).boundingBox()
  assert.ok(beforeComplete && afterComplete)
  assert.ok(Math.abs(afterComplete.y - beforeComplete.y) < 1,
    'the Nonogram board stays put when the puzzle completes')
  assert.notEqual(await nonogramFrame.locator('.nonogram-cell[data-mark="1"]').first()
    .evaluate(element => getComputedStyle(element).borderRightColor), 'rgba(0, 0, 0, 0)',
  'the completed Nonogram keeps its grid lines')
  const sheetBox = await resultSheet.boundingBox()
  assert.ok(sheetBox && sheetBox.width === 390 && sheetBox.height === 844,
    'the result sheet fills the viewport')
  assert.equal(await nonogramPage.evaluate(() => document.querySelector('main')?.getAttribute('aria-hidden')), 'true',
    'the result sheet hides the game from assistive technology')
  const scrim = resultSheet.locator('.result-sheet-scrim')
  assert.equal(await scrim.evaluate(element => getComputedStyle(element).opacity), '1')
  assert.equal(await resultSheet.locator('.result-sheet-details').getAttribute('data-open'), 'false',
    'only the primary result shows while the celebration runs')
  assert.equal(await resultSheet.locator('.result-sheet-details[data-open="true"]').count(), 0)
  assert.equal(await nonogramPage.locator('.celebration-flock, .celebration-cockatiel').count(), 1,
    'the platform celebration runs behind the compact result')
  await resultSheet.locator('.result-sheet-details[data-open="true"]').waitFor({ timeout: 6000 })
  await nonogramPage.getByRole('heading', { name: /Puzzle solved/ }).waitFor()
  assert.equal(await scrim.evaluate(element => getComputedStyle(element).opacity), '1')
  await nonogramPage.setViewportSize({ width: 812, height: 375 })
  await resultSheet.getByRole('button', { name: 'To pack', exact: true }).tap()
  await nonogramPage.locator('#stop-1 .pack-mini-standings [data-you=true]').waitFor()
  assert.equal(await nonogramPage.locator('#stop-1 h2').innerText(), '1. Cockatoo Egg')
  await roadmapReturnFits(nonogramPage, 'Cockatoo Egg', 'Nest Hollow')
  await nonogramPage.setViewportSize({ width: 390, height: 844 })
  await until(async () => (await request('/api/progress', { headers: playbackHeaders })).completions
    .some(item => item.level === egg.id && item.revision === egg.revision), 'synced Nonograms completion')
  await nonogramPage.goto(origin + '/games/nonograms')
  await until(() => nonogramPage.evaluate(async () => {
    for (const name of await caches.keys()) {
      if (!name.startsWith('aviarium-game-nonograms-')) continue
      if (await caches.match('/__cartridge-package', { cacheName: name })) return true
    }
    return false
  }), 'Nonograms offline package')
  assert.equal(await nonogramPage.getByRole('combobox', { name: 'Grid size' }).count(), 0,
    'Classic Quick Play owns the board size through difficulty')
  assert.equal(await nonogramPage.getByRole('combobox', { name: 'Variation' }).count(), 0,
    'the single Classic variation is not shown while beta games are disabled')
  await nonogramContext.setOffline(true)
  await nonogramPage.reload()
  await nonogramPage.getByRole('combobox', { name: 'Difficulty' }).waitFor()
  await chooseBrand(nonogramPage, 'Difficulty', 'Extreme')
  await nonogramPage.getByRole('button', { name: 'Start puzzle', exact: true }).tap()
  nonogramFrame = await nonogramRuntimeFrame(nonogramPage)
  const offlineSquares = nonogramFrame.locator('.nonogram-cell')
  await offlineSquares.first().tap()
  assert.equal(await offlineSquares.count(), 225)
  assert.match(await nonogramFrame.locator('.cds-gameplay-header-subtitle').innerText(),
    /Quick Play · Extreme · 15 × 15/, 'Quick Play shows the measured difficulty by the timer')
  await gameFitsInFrame(nonogramFrame, '15 × 15 Nonogram phone portrait 390x844', nonogramBoard)
  await nonogramPage.setViewportSize({ width: 812, height: 375 })
  await gameFitsInFrame(nonogramFrame, '15 × 15 Nonogram phone landscape 812x375', nonogramBoard)
  await nonogramPage.setViewportSize({ width: 390, height: 844 })
  await nonogramPage.getByRole('button', { name: 'Back', exact: true }).tap()
  await nonogramPage.getByRole('heading', { name: 'Quick Play' }).waitFor()
  await nonogramPage.reload({ waitUntil: 'domcontentloaded' })
  await nonogramPage.getByRole('button', { name: 'Resume', exact: true }).first().tap()
  nonogramFrame = await nonogramRuntimeFrame(nonogramPage)
  assert.equal(await nonogramFrame.locator('.nonogram-cell').first().getAttribute('data-mark'), '1')
  await nonogramContext.setOffline(false)
  await nonogramPage.getByRole('button', { name: 'Back', exact: true }).tap()
  await until(async () => {
    const progress = await request('/api/progress', { headers: playbackHeaders })
    return progress.sessions.some(item => item.data.game === 'nonograms' && item.data.board[0] === 1 &&
      progress.levels.some(level => level.id === item.data.level && level.source === 'Generated' && level.content.rows.length === 15))
  }, 'offline 15 × 15 Nonograms Quick Play sync')
  await nonogramContext.close()
  const otherDevice = await browser.newContext()
  await otherDevice.addCookies([{ name: 'aviarium', value: playbackToken, url: origin }])
  const otherPage = await otherDevice.newPage()
  await otherPage.goto(origin + '/games/nonograms')
  await otherPage.getByRole('button', { name: 'Resume', exact: true }).first().click()
  nonogramFrame = await nonogramRuntimeFrame(otherPage)
  assert.equal(await nonogramFrame.locator('.nonogram-cell').first().getAttribute('data-mark'), '1')
  await otherDevice.close()

  const colorContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await colorContext.addCookies([{ name: 'aviarium', value: playbackToken, url: origin }])
  const colorPage = await colorContext.newPage()
  await colorPage.goto(origin + '/games/nonograms')
  await colorPage.getByRole('combobox', { name: 'Difficulty' }).waitFor()
  assert.equal(await colorPage.getByRole('combobox', { name: 'Grid size' }).count(), 0,
    'Classic Quick Play owns the board size through difficulty')
  assert.equal(await colorPage.getByRole('combobox', { name: 'Variation' }).count(), 0,
    'the single Classic variation is not shown while beta games are disabled')
  await colorPage.goto(origin + '/games/nonograms/packs')
  assert.equal(await colorPage.getByRole('link', { name: 'Open Painted Aviary pack' }).count(), 0,
    'the Color pack stays hidden while beta games are disabled')
  await request('/api/preferences', { method: 'PATCH', headers: playbackHeaders, body: { showBetaGames: true } })
  await colorPage.goto(origin + '/games/nonograms')
  await colorPage.getByRole('combobox', { name: 'Variation' }).waitFor()
  await colorPage.getByRole('combobox', { name: 'Difficulty' }).waitFor()
  assert.equal(await colorPage.getByRole('combobox', { name: 'Grid size' }).count(), 0,
    'Classic Quick Play hides the grid-size control')
  await colorPage.goto(origin + '/games/nonograms/packs')
  await colorPage.getByRole('link', { name: 'Open Painted Aviary pack' }).tap()
  await colorPage.getByRole('button', { name: 'Follow the trail' }).tap()
  await colorPage.getByRole('button', { name: 'Play Blue Egg' }).tap()
  let colorFrame = await nonogramRuntimeFrame(colorPage)
  await colorFrame.locator('.nonogram-palette .nonogram-color').first().waitFor()
  assert.equal(await colorFrame.locator('.nonogram-palette .nonogram-color').count(), 3,
    'the color level offers its three palette colors')
  assert.equal(await colorFrame.locator('.nonogram-palette .nonogram-blank-choice').count(), 1,
    'the color palette offers a blank choice')
  assert.equal(await colorFrame.locator('.nonogram-blank-choice').evaluate(element =>
    element === element.parentElement?.firstElementChild), true, 'the blank choice comes before the colors')
  assert.equal(await colorFrame.locator('.nonogram-clue-box-empty').count(), 0,
    'empty Color lines do not show a zero clue')
  assert.equal(await colorFrame.locator('.nonogram-row-status').count(), 0,
    'Color levels do not show a completion rail')
  await colorFrame.getByRole('button', { name: 'Mark blank', exact: true }).tap()
  await colorFrame.locator('.nonogram-cell').first().click()
  assert.equal(await colorFrame.locator('.nonogram-cell').first().getAttribute('data-mark'), '2')
  assert.equal(await colorFrame.locator('.nonogram-cell').first().innerText(), '×',
    'a Color blank mark uses the same x as Classic')
  await colorFrame.getByRole('button', { name: 'Undo', exact: true }).tap()
  const firstColorBox = colorFrame.locator('.nonogram-row-clue').first().locator('.nonogram-clue-box').first()
  const boxColor = () => firstColorBox.evaluate(element => getComputedStyle(element).backgroundColor)
  const unfilledBox = await boxColor()
  await colorFrame.getByRole('button', { name: 'Fill with Orange', exact: true }).tap()
  await colorFrame.locator('.nonogram-cell').nth(2).click()
  assert.equal(await colorFrame.locator('.nonogram-cell').nth(2).getAttribute('data-color'), 'orange',
    'a palette color fills the selected square')
  await colorFrame.locator('.nonogram-cell').nth(3).click()
  assert.equal(await colorFrame.locator('.nonogram-row-clue').first().getAttribute('data-complete'), 'true')
  assert.notEqual(await boxColor(), unfilledBox, 'a completed Color line darkens its number boxes')
  await colorFrame.locator('.nonogram-cell').nth(0).click()
  assert.equal(await colorFrame.locator('.nonogram-row-clue').first().getAttribute('data-conflict'), 'true')
  assert.match(await colorFrame.locator('.nonogram-row-clue').first().evaluate(element => getComputedStyle(element).animationName),
    /nonogram-shake/, 'a conflicting Color line shakes briefly')
  await gameFitsInFrame(colorFrame, 'Color Nonogram phone portrait 390x844', '.nonogram-board')
  await colorPage.goto(origin + '/games/nonograms')
  const variation = colorPage.getByRole('combobox', { name: 'Variation' })
  await variation.tap()
  await colorPage.getByRole('option', { name: /^Color/ }).tap()
  await colorPage.getByRole('combobox', { name: 'Grid size' }).waitFor()
  await colorPage.getByRole('button', { name: 'Start puzzle', exact: true }).tap()
  colorFrame = await nonogramRuntimeFrame(colorPage)
  await colorFrame.locator('.nonogram-palette .nonogram-color').first().waitFor()
  assert.ok(await colorFrame.locator('.nonogram-palette .nonogram-color').count() >= 2,
    'random Color Quick Play offers a generated palette')
  assert.equal(await colorFrame.locator('.nonogram-play').getAttribute('data-color-board'), 'true')
  const colorQuickLevel = (await nonogramLocalLevels(colorPage))
    .find(level => level.source === 'Generated' && level.title === 'Color')
  assert.ok(colorQuickLevel, 'the generated Color level keeps the Color title')
  assert.equal(colorQuickLevel.generatorVersion, 1)
  assert.match(await colorFrame.locator('.cds-gameplay-header-subtitle').innerText(),
    /Quick Play · Medium · 10 × 10 · 3 colors/)
  await gameFitsInFrame(colorFrame, 'Random Color Nonogram phone portrait 390x844', '.nonogram-board')
  await colorContext.close()
  await request('/api/preferences', { method: 'PATCH', headers: playbackHeaders, body: { showBetaGames: false } })

  console.info('Nonograms checks passed: shared pack and progress routes, validation, drag, and offline Quick Play sync.')

  const navigationContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await navigationContext.addCookies([{ name: 'aviarium', value: playbackToken, url: origin }])
  const navigationPage = await navigationContext.newPage()
  await navigationPage.goto(origin)
  await navigationPage.getByRole('link', { name: 'Sudoku', exact: true }).click()
  await navigationPage.getByRole('link', { name: 'Packs', exact: true }).click()
  assert.equal(await navigationPage.locator('.site-header').count(), 1)
  assert.equal(await navigationPage.locator('.app-rail').count(), 1)
  assert.equal(await navigationPage.getByRole('button', { name: 'Resume Garden Perch', exact: true }).count(), 0)
  await navigationPage.getByRole('link', { name: 'Open Budgies pack' }).click()
  await navigationPage.locator('.pack-chapter-card').first().getByRole('button', { name: 'Follow the trail' }).click()
  await navigationPage.getByRole('button', { name: /^(Play|Replay) Garden Perch/ }).click()
  const navigationFrame = await sudokuRuntimeFrame(navigationPage)
  await navigationFrame.getByLabel('Sudoku board', { exact: true }).waitFor()
  await navigationPage.goBack()
  await navigationPage.getByRole('heading', { name: 'After the Storm trail', exact: true }).waitFor()
  assert.equal(await navigationPage.locator('.site-header').count(), 1)
  assert.equal(await navigationPage.locator('.app-rail').count(), 1)
  // A level opened by mistake must not leave a Resume entry behind.
  assert.equal(await navigationPage.getByRole('button', { name: 'Resume Garden Perch', exact: true }).count(), 0)

  await navigationPage.getByRole('button', { name: 'Back Budgies pack', exact: true }).waitFor()
  await navigationPage.goBack()
  await navigationPage.getByRole('heading', { name: 'Budgies', exact: true }).waitFor()
  await navigationPage.getByRole('button', { name: 'Back Packs', exact: true }).waitFor()
  assert.equal(await navigationPage.getByRole('banner').count(), 1)
  await navigationPage.goBack()
  await navigationPage.getByRole('heading', { name: 'Packs', exact: true }).waitFor()
  await navigationPage.getByRole('button', { name: 'Back Sudoku', exact: true }).waitFor()
  await navigationPage.goBack()
  await navigationPage.getByRole('heading', { name: 'Sudoku', exact: true, level: 1 }).waitFor()
  await navigationPage.getByRole('button', { name: 'Library', exact: true }).waitFor()
  assert.equal(await navigationPage.locator('.header-account .account-trigger').isVisible(), true)
  await navigationPage.goBack()
  await navigationPage.getByRole('heading', { name: 'Game library' }).waitFor()

  await navigationPage.getByRole('link', { name: 'Sudoku', exact: true }).click()
  await navigationPage.getByRole('button', { name: 'Resume', exact: true }).first().click()
  const navigationResumeFrame = await sudokuRuntimeFrame(navigationPage)
  await navigationResumeFrame.getByLabel('Sudoku board', { exact: true }).waitFor()
  await navigationPage.getByRole('button', { name: 'Back', exact: true }).click()
  await navigationPage.getByRole('heading', { name: 'Sudoku', exact: true, level: 1 }).waitFor()
  assert.equal(await navigationPage.getByRole('banner').count(), 1)
  await navigationPage.getByRole('button', { name: 'Library', exact: true }).click()
  await navigationPage.getByRole('heading', { name: 'Game library' }).waitFor()

  const navigationPack = (await request('/api/games/sudoku/packs', { headers: playbackHeaders }))
    .find(item => item.id === 'budgies')
  await navigationPage.goto(`${origin}/games/sudoku/packs/budgies/${navigationPack.revision}`)
  await navigationPage.getByRole('heading', { name: 'Budgies', exact: true }).waitFor()
  await navigationPage.goBack()
  await navigationPage.getByRole('heading', { name: 'Packs', exact: true }).waitFor()
  await navigationPage.getByRole('button', { name: 'Back Sudoku' }).waitFor()
  assert.equal(await navigationPage.getByRole('banner').count(), 1)
  await navigationPage.goBack()
  await navigationPage.getByRole('heading', { name: 'Sudoku', exact: true, level: 1 }).waitFor()
  await navigationPage.goBack()
  await navigationPage.getByRole('heading', { name: 'Game library' }).waitFor()

  await navigationPage.goto(`${origin}/games/sudoku/packs/budgies/${navigationPack.revision}/chapters/chapter-1`)
  await navigationPage.getByRole('heading', { name: 'After the Storm trail', exact: true }).waitFor()
  await navigationPage.goBack()
  await navigationPage.getByRole('heading', { name: 'Budgies', exact: true }).waitFor()
  await navigationPage.goBack()
  await navigationPage.getByRole('heading', { name: 'Packs', exact: true }).waitFor()
  await navigationContext.close()

  const desktopContext = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await desktopContext.addCookies([{ name: 'aviarium', value: playbackToken, url: origin }])
  const desktopPage = await desktopContext.newPage()
  await desktopPage.goto(origin)
  await desktopPage.locator('.app-rail .rail-brand .brand').waitFor()
  assert.equal(await desktopPage.getByRole('banner').count(), 0)
  const desktopCards = desktopPage.locator('[data-library-layout="rows"] .game-card')
  await desktopCards.nth(1).waitFor()
  const desktopCardBounds = await desktopCards.evaluateAll(cards =>
    cards.slice(0, 2).map(card => {
      const { x, y, height } = card.querySelector('.game-card-image').getBoundingClientRect()
      return { x, y, height }
    }))
  assert.equal(desktopCardBounds[0].y, desktopCardBounds[1].y, 'full cards sit side by side on desktop')
  assert.ok(desktopCardBounds[1].x > desktopCardBounds[0].x)
  assert.ok(desktopCardBounds.every(card => card.height === 184), 'desktop card artwork keeps its height')
  await desktopPage.getByRole('link', { name: 'Sudoku', exact: true }).click()
  await desktopPage.locator('.app-rail .rail-brand .brand').waitFor()
  assert.equal(await desktopPage.getByRole('banner').count(), 0)
  await desktopPage.getByRole('link', { name: 'Packs', exact: true }).click()
  await desktopPage.getByRole('link', { name: 'Open Budgies pack' }).click()
  await desktopPage.getByRole('heading', { name: 'Budgies', exact: true }).waitFor()
  assert.equal(await desktopPage.locator('.app-rail').count(), 1)
  await desktopPage.goBack()
  await desktopPage.locator('.app-rail .rail-brand .brand').waitFor()
  assert.equal(await desktopPage.getByRole('banner').count(), 0)
  await desktopContext.close()
  console.info('Shell and origin Back checks passed: mobile header and bottom bar, desktop sidebar, shelled pack browsing, and shortcut returns.')

  await continue2048AfterSync(browser, playbackToken)

  console.info('Browser checks passed: mobile controls, notes, history, keyboard, pause, e-reader, offline reload and resume', adminToken ? ', admin' : '', playerToken ? ', two-browser sync' : '')
} finally {
  await browser.close()
}
