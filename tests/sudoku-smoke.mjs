import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import { chromium } from 'playwright'
import { generateQuickPuzzle } from '../dist/packages/sudoku/src/quick-play.js'
import { quickPlayVersion } from '../dist/packages/sudoku/src/contracts.js'
import { formatSeedCode } from '../dist/packages/game-sdk/src/seed-code.js'
import { logicalHint } from '../dist/packages/sudoku/src/logic.js'
import { validate } from '../dist/packages/sudoku/src/solver.js'
import { quickPlayId } from '../dist/packages/sudoku/src/seed-code.js'

const database = process.env.AVIARIUM_SUDOKU_TEST_DATABASE_URL
if (!database) throw new Error('Set AVIARIUM_SUDOKU_TEST_DATABASE_URL.')
const port = process.env.AVIARIUM_SUDOKU_TEST_PORT || '4400'
const origin = 'http://127.0.0.1:' + port
const app = spawn(process.execPath, ['dist/apps/server/src/app.js'], {
  env: { ...process.env, DATABASE_URL: database, HOST: '127.0.0.1', PORT: port, PUBLIC_ORIGIN: origin,
    TEST_ENVIRONMENT: 'true', LOGIN_ENABLED: 'false', TZ: 'UTC' },
  stdio: 'inherit',
})
const digest = value => createHash('sha256').update(value).digest('hex')

const hintDescriptor = { seed: 'sudoku-smoke-hint', difficulty: 'Medium', version: quickPlayVersion }
const hintGrid = generateQuickPuzzle(hintDescriptor.seed, hintDescriptor.difficulty)
const hintCode = formatSeedCode({
  game: 'sudoku', version: hintDescriptor.version, seed: hintDescriptor.seed,
  board: { difficulty: hintDescriptor.difficulty },
  options: { hints: true, autoNotes: true, autoNoteDeletion: true, mistakes: true, timer: true },
})
const hintEntries = Array.from(hintGrid, Number)
const hintStep = logicalHint(hintEntries, [], false)
const hintSolution = validate(hintEntries, 150_000, false).solution
const hintLevelId = await quickPlayId(hintDescriptor)
assert.ok(hintStep, 'the hint seed must have a logical hint')
assert.ok(hintSolution, 'the hint seed must have a unique solution')
const hintValueUpdate = hintStep.updates.find(update => update.filledValue !== undefined)
assert.ok(hintValueUpdate, 'the hint seed first stage must place a value')
const hintRelated = new Set([...(hintStep.patternCells ?? []), ...hintStep.updates.map(update => update.index)])
const unrelatedIndex = hintEntries.findIndex((value, index) => value === 0 && !hintRelated.has(index))
assert.ok(unrelatedIndex >= 0, 'the hint seed must have an unrelated empty cell')
const unrelatedValue = hintSolution[unrelatedIndex]
const hintRowStart = Math.floor(hintValueUpdate.index / 9) * 9
const wrongDigit = hintEntries.slice(hintRowStart, hintRowStart + 9)
  .find(digit => digit !== 0 && digit !== hintValueUpdate.filledValue)
assert.ok(wrongDigit !== undefined, 'the hint target row must contain a conflicting wrong digit')

// A second deterministic board for the hint persistence scenarios.
const persistDescriptor = { seed: 'sudoku-persist-a', difficulty: 'Medium', version: quickPlayVersion }
const persistGrid = generateQuickPuzzle(persistDescriptor.seed, persistDescriptor.difficulty)
const persistStep = logicalHint(Array.from(persistGrid, Number), [], false)
const persistCode = formatSeedCode({
  game: 'sudoku', version: persistDescriptor.version, seed: persistDescriptor.seed,
  board: { difficulty: persistDescriptor.difficulty },
  options: { hints: true, autoNotes: true, autoNoteDeletion: true, mistakes: true, timer: true },
})
const persistLevelId = await quickPlayId(persistDescriptor)
assert.ok(persistStep, 'the persistence seed must have a logical hint')

// Fixed pre-Phase-4 shared code. The board is the historical version-2 output.
const legacySharedCode = 'AVS1.eyJnYW1lIjoic3Vkb2t1IiwidmVyc2lvbiI6Miwic2VlZCI6ImxlZ2FjeS1zaGFyZWQtY2xhc3NpYy03IiwiYm9hcmQiOnsiZGlmZmljdWx0eSI6IkhhcmQifSwib3B0aW9ucyI6eyJhdXRvTm90ZURlbGV0aW9uIjp0cnVlLCJhdXRvTm90ZXMiOmZhbHNlLCJoaW50cyI6dHJ1ZSwibWlzdGFrZXMiOnRydWUsInRpbWVyIjpmYWxzZX19'
const legacySharedGrid = '010005000007304008804090600000200000009050703000007506050000400000100030002080000'

let browser
let db
try {
  for (let attempt = 0; ; attempt++) {
    if ((await fetch(origin + '/health/ready').catch(() => undefined))?.ok) break
    if (app.exitCode !== null || app.signalCode !== null || attempt >= 60)
      throw new Error('The Sudoku test server did not start.')
    await delay(200)
  }

  db = new pg.Client({ connectionString: database })
  await db.connect()
  const token = randomUUID()
  let user
  for (let attempt = 0; ; attempt += 1) {
    try {
      ({ rows: [user] } = await db.query(
        "INSERT INTO users(issuer,subject,name,role) VALUES ('aviarium:test',$1,'Sudoku Tester','user') RETURNING id",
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
  const context = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 393, height: 852 },
    isMobile: true, hasTouch: true })
  await context.addCookies([{ name: 'aviarium-test', value: token, url: origin }])
  let page = await context.newPage()
  const errors = []
  const quickPlayRequests = []
  function watchPage(target) {
    target.on('pageerror', error => errors.push(error.message))
    target.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/games/sudoku/quick-play')
        quickPlayRequests.push(request.url())
    })
  }
  watchPage(page)

  async function waitForHintsPatch(value) {
    const request = await page.waitForRequest(request => {
      if (request.method() !== 'PATCH' || !request.url().endsWith('/api/preferences')) return false
      try {
        const body = JSON.parse(request.postData() ?? '{}')
        return body.gameSettings?.sudoku?.hints === value
      } catch {
        return false
      }
    })
    await request.response()
  }

  async function runtimeFrame() {
    const handle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
      { state: 'attached', timeout: 20_000 })
    const frame = await handle.contentFrame()
    if (!frame) throw new Error('The Sudoku runtime frame is unavailable.')
    await frame.locator('.sudoku-play').waitFor({ timeout: 20_000 })
    return frame
  }

  async function startQuickPlay({ variation = 'Classic', difficulty = 'Medium' } = {}) {
    await page.goto(origin + '/games/sudoku', { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'Sudoku', level: 1 }).waitFor()
    await page.getByRole('combobox', { name: 'Variation' }).click()
    await page.getByRole('option', { name: variation === 'Classic' ? 'Classic' : 'Mini Sudoku', exact: true }).click()
    await page.getByRole('combobox', { name: 'Difficulty' }).click()
    await page.getByRole('option', { name: difficulty, exact: true }).click()
    await page.getByRole('button', { name: 'Start puzzle', exact: true }).click()
    return runtimeFrame()
  }

  async function confirmReset() {
    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await page.locator('.platform-modal').waitFor({ timeout: 5000 })
    await page.locator('.platform-modal').getByRole('button', { name: 'Reset', exact: true }).click()
    await page.locator('.platform-modal').waitFor({ state: 'detached', timeout: 5000 })
  }

  async function readLocalSave(levelId) {
    return page.evaluate(async id => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('aviarium')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        const rows = await new Promise((resolve, reject) => {
          const transaction = database.transaction('sessions', 'readonly')
          const request = transaction.objectStore('sessions').getAll()
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        return rows.find(row => row.data?.game === 'sudoku' && row.data?.level === id)?.data
      } catch {
        return undefined
      } finally {
        database.close()
      }
    }, levelId)
  }

  function cooldownRemaining(save, now = Date.now()) {
    return save.hintCooldownPausedAt !== undefined
      ? Math.max(0, (save.hintCooldownUntil ?? 0) - save.hintCooldownPausedAt)
      : Math.max(0, (save.hintCooldownUntil ?? 0) - now)
  }

  async function waitForSaveFor(levelId, predicate, label) {
    const deadline = Date.now() + 20_000
    while (Date.now() < deadline) {
      const save = await readLocalSave(levelId)
      if (save && predicate(save)) return save
      await delay(100)
    }
    throw new Error('Timed out waiting for ' + label)
  }
  async function latestSudokuSession() {
    return page.evaluate(async () => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('aviarium')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        const rows = await new Promise((resolve, reject) => {
          const transaction = database.transaction('sessions', 'readonly')
          const request = transaction.objectStore('sessions').getAll()
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        return rows.filter(row => row.data?.game === 'sudoku')
          .sort((left, right) => (right.updated ?? 0) - (left.updated ?? 0))[0]
      } catch {
        return undefined
      } finally {
        database.close()
      }
    })
  }
  async function readSessionById(id) {
    return page.evaluate(async sessionId => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('aviarium')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        return await new Promise((resolve, reject) => {
          const request = database.transaction('sessions', 'readonly').objectStore('sessions').get(sessionId)
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
      } catch {
        return undefined
      } finally {
        database.close()
      }
    }, id)
  }
  async function waitForSession(id, predicate, label) {
    const deadline = Date.now() + 20_000
    while (Date.now() < deadline) {
      const session = await readSessionById(id)
      if (session?.data && predicate(session.data)) return session.data
      await delay(100)
    }
    throw new Error('Timed out waiting for ' + label)
  }
  async function waitForLatestSession(predicate, label) {
    const deadline = Date.now() + 20_000
    while (Date.now() < deadline) {
      const session = await latestSudokuSession()
      if (session?.data && predicate(session.data)) return session
      await delay(100)
    }
    throw new Error('Timed out waiting for ' + label)
  }

  async function waitForSave(predicate, label) {
    return waitForSaveFor(hintLevelId, predicate, label)
  }

  async function waitForHintReady(locator, label) {
    const deadline = Date.now() + 25_000
    while (Date.now() < deadline) {
      if (await locator.getAttribute('aria-disabled') !== 'true') return
      await delay(150)
    }
    throw new Error('Timed out waiting for ' + label)
  }
  async function waitForCooldownExpiry(save) {
    const remaining = Math.max(0, (save.hintCooldownUntil ?? 0) - Date.now())
    if (remaining > 0) await page.waitForTimeout(remaining + 300)
  }

  function assertSameBox(before, after, label) {
    for (const key of ['x', 'y', 'width', 'height'])
      assert.ok(Math.abs(before[key] - after[key]) < 0.6,
        label + ': ' + key + ' changed (' + JSON.stringify(before) + ' -> ' + JSON.stringify(after) + ')')
  }

  async function elementBox(locator) {
    return locator.evaluate(element => {
      const rect = element.getBoundingClientRect()
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    })
  }
  // Page-relative box for elements inside the opaque runtime iframe as well as
  // for platform-owned elements (the hint panel now lives in the host document).
  async function pageElementBox(locator) {
    const box = await locator.boundingBox()
    assert.ok(box, 'element must have a page box')
    return { x: box.x, y: box.y, width: box.width, height: box.height }
  }

  async function rowGroups(locator) {
    return locator.evaluateAll(elements => {
      const rows = []
      for (const element of elements) {
        const rect = element.getBoundingClientRect()
        let row = rows.find(item => Math.abs(item.y - rect.y) < 2)
        if (!row) {
          row = { y: rect.y, items: [] }
          rows.push(row)
        }
        row.items.push({ text: element.innerText.trim(), x: rect.x, width: rect.width, height: rect.height })
      }
      return rows.sort((a, b) => a.y - b.y).map(row => ({
        y: row.y, items: row.items.sort((a, b) => a.x - b.x),
      }))
    })
  }

  async function assertMenuBackHitArea() {
    const back = page.locator('.game-menu-back')
    await back.waitFor()
    const box = await back.boundingBox()
    assert.ok(box)
    const missed = await page.evaluate(({ x, y, width, height }) => {
      const points = []
      for (let column = 1; column <= 9; column += 1) {
        for (let row = 1; row <= 5; row += 1) {
          const px = x + width * column / 10
          const py = y + height * row / 6
          const hit = document.elementFromPoint(px, py)
          if (!hit?.closest('.game-menu-back')) points.push({ px, py, tag: hit?.tagName, cls: hit?.className })
        }
      }
      return points
    }, box)
    assert.deepEqual(missed, [], 'the shared game-menu Back owns its complete intended hit area')
    await back.focus()
    assert.equal(await back.evaluate(element => document.activeElement === element), true,
      'the shared game-menu Back remains keyboard accessible')
  }

  // Dependent Quick Play choices are filtered, and stale saved combinations resolve.
  await page.goto(origin + '/games/sudoku', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Sudoku', level: 1 }).waitFor()
  await assertMenuBackHitArea()
  await page.evaluate(profile => {
    localStorage.setItem('aviarium:sudoku-size:' + profile, '6')
    localStorage.setItem('aviarium:sudoku-difficulty:' + profile, 'Hard')
  }, user.id)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Sudoku', level: 1 }).waitFor()
  assert.match(await page.getByRole('combobox', { name: 'Variation' }).innerText(), /Mini Sudoku/)
  assert.match(await page.getByRole('combobox', { name: 'Difficulty' }).innerText(), /Medium/)
  await page.getByRole('combobox', { name: 'Difficulty' }).click()
  assert.deepEqual((await page.getByRole('option').allInnerTexts()).map(text => text.trim()), ['Easy', 'Medium'])
  await page.getByRole('option', { name: 'Medium', exact: true }).click()
  await page.getByRole('combobox', { name: 'Variation' }).click()
  await page.getByRole('option', { name: 'Classic', exact: true }).click()
  await page.getByRole('combobox', { name: 'Difficulty' }).click()
  await page.getByRole('option', { name: 'Hard', exact: true }).click()
  await page.getByRole('combobox', { name: 'Variation' }).click()
  await page.getByRole('option', { name: 'Mini Sudoku', exact: true }).click()
  assert.match(await page.getByRole('combobox', { name: 'Difficulty' }).innerText(), /Medium/)
  await page.getByRole('combobox', { name: 'Difficulty' }).click()
  assert.deepEqual((await page.getByRole('option').allInnerTexts()).map(text => text.trim()), ['Easy', 'Medium'])
  await page.getByRole('option', { name: 'Medium', exact: true }).click()
  await page.waitForTimeout(250)
  assert.equal(await page.evaluate(profile => localStorage.getItem('aviarium:sudoku-size:' + profile), user.id), '6')
  assert.equal(await page.evaluate(profile => localStorage.getItem('aviarium:sudoku-difficulty:' + profile), user.id), 'Medium')

  // Quick Play is generated in the cartridge worker, not by a server call.
  let frame = await startQuickPlay({ variation: 'Mini', difficulty: 'Medium' })
  assert.match(await frame.locator('.sudoku-play').innerText(), /Mini Sudoku/)
  assert.equal(await frame.locator('.cds-gameplay-header h1').innerText(), 'Sudoku')
  assert.match(await frame.locator('.cds-gameplay-header-subtitle').innerText(), /Quick Play · Medium · Mini Sudoku/)
  assert.match(await frame.locator('.cds-gameplay-header-time').innerText(), /\d+:\d{2}/)
  assert.equal(await frame.locator('.sudoku-number.cds-button--primary').count(), 6)
  assert.equal(await frame.locator('.sudoku-tool.cds-button--primary').count(), 0)
  assert.equal(await frame.locator('.board').getAttribute('data-size'), '6')
  assert.equal(await frame.locator('.board button').count(), 36)
  const miniNumberRows = await rowGroups(frame.locator('.number-pad .sudoku-number'))
  assert.deepEqual(miniNumberRows.map(row => row.items.map(item => item.text)), [['1', '2', '3'], ['4', '5', '6']])
  assert.ok(miniNumberRows.flatMap(row => row.items).every(item => item.height >= 44))
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Start puzzle', exact: true }).waitFor()
  await page.waitForTimeout(400)
  frame = await startQuickPlay({ variation: 'Classic', difficulty: 'Medium' })
  assert.match(await frame.locator('.sudoku-play').innerText(), /Quick Play/)
  assert.equal(await frame.locator('.cds-gameplay-header h1').innerText(), 'Sudoku')
  assert.equal(await frame.locator('.cds-gameplay-header-subtitle').innerText(), 'Quick Play · Medium')
  assert.equal(await frame.locator('.sudoku-number.cds-button--primary').count(), 9)
  assert.equal(await frame.locator('.sudoku-tool.cds-button--primary').count(), 0)
  assert.equal(await frame.locator('.board button').count(), 81)
  const classicNumberRows = await rowGroups(frame.locator('.number-pad .sudoku-number'))
  assert.deepEqual(classicNumberRows.map(row => row.items.map(item => item.text)),
    [['1', '2', '3', '4', '5'], ['6', '7', '8', '9']])
  assert.ok(classicNumberRows[1].items[0].x > classicNumberRows[0].items[0].x,
    'the four-cell standard row is centered beneath the five-cell row')
  const toolRows = await rowGroups(frame.locator('.tools .cds-button'))
  assert.deepEqual(toolRows.map(row => row.items.map(item => item.text)),
    [['Undo', 'Redo', 'Notes'], ['Auto notes', 'Erase', 'Hint']])
  const toolItems = toolRows.flatMap(row => row.items)
  assert.equal(toolItems.length, 6)
  const toolWidths = toolItems.map(item => item.width)
  const toolHeights = toolItems.map(item => item.height)
  assert.ok(Math.max(...toolWidths) - Math.min(...toolWidths) <= 1,
    'the six secondary actions have equal-width grid cells within one CSS pixel')
  assert.ok(Math.max(...toolHeights) - Math.min(...toolHeights) <= 1,
    'the six secondary actions have equal-height grid cells within one CSS pixel')
  assert.ok(toolItems.every(item => item.height >= 44 && item.width >= 44))
  const autoNotesLines = await frame.locator('.tools .cds-button').filter({ hasText: 'Auto notes' }).evaluate(element => {
    const text = [...element.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
    if (!text) return 0
    const range = document.createRange()
    range.selectNodeContents(text)
    return new Set([...range.getClientRects()].map(rect => Math.round(rect.y))).size
  })
  assert.equal(autoNotesLines, 1, 'Auto notes stays on one line')
  const controlStyles = await frame.locator('.sudoku-number').first().evaluate(element => {
    const number = getComputedStyle(element)
    const tool = getComputedStyle(document.querySelector('.sudoku-tool'))
    const title = getComputedStyle(document.querySelector('.cds-gameplay-header h1'))
    return {
      numberRadius: number.borderTopLeftRadius, toolRadius: tool.borderTopLeftRadius,
      toolMinHeight: tool.minHeight, titleLeft: document.querySelector('.cds-gameplay-header h1').getBoundingClientRect().left,
      hintBottom: document.querySelector('.cds-hint-trigger').getBoundingClientRect().bottom,
      viewportHeight: innerHeight, titleSize: title.fontSize,
    }
  })
  assert.equal(controlStyles.numberRadius, '12px')
  assert.equal(controlStyles.toolRadius, '12px')
  assert.equal(controlStyles.toolMinHeight, '44px')
  assert.ok(controlStyles.titleLeft <= 1, 'the runtime adds no left padding around the gameplay title')
  assert.ok(controlStyles.hintBottom <= controlStyles.viewportHeight, 'the Hint control is not clipped by the cartridge viewport')
  const notes = frame.getByRole('button', { name: 'Notes', exact: true })
  const notesIdle = await notes.evaluate(element => getComputedStyle(element).backgroundColor)
  await notes.tap()
  assert.equal(await notes.getAttribute('aria-pressed'), 'true')
  await page.waitForTimeout(250)
  assert.notEqual(await notes.evaluate(element => getComputedStyle(element).backgroundColor), notesIdle,
    'toggle controls expose a distinguishable shared active state')
  await notes.tap()
  assert.equal(await notes.getAttribute('aria-pressed'), 'false')
  assert.deepEqual(quickPlayRequests, [], 'Quick Play generation stays in the isolated runtime worker')

  // Platform Reset clears the board and preserves the attempt.
  const boardCells = frame.locator('.board button')
  const firstBlankIndex = await boardCells.evaluateAll(buttons =>
    buttons.findIndex(button => button.getAttribute('aria-label')?.endsWith(', empty')))
  assert.ok(firstBlankIndex >= 0)
  const firstBlank = boardCells.nth(firstBlankIndex)
  await firstBlank.tap()
  const availableDigit = frame.locator('.number-pad button:not([disabled])').first()
  const placedDigit = (await availableDigit.innerText()).trim()
  await availableDigit.tap()
  await frame.waitForFunction(({ index, value }) => {
    const cell = document.querySelectorAll('.board button')[index]
    return cell?.textContent?.trim() === value
  }, { index: firstBlankIndex, value: placedDigit })
  assert.equal((await firstBlank.textContent()).trim(), placedDigit)
  await confirmReset()
  await frame.waitForFunction(index => {
    const cell = document.querySelectorAll('.board button')[index]
    return cell?.getAttribute('aria-label')?.endsWith(', empty')
  }, firstBlankIndex)
  assert.equal((await firstBlank.textContent()).trim(), '')

  // Platform Pause hides the runtime and Resume continues the same attempt.
  await page.getByRole('button', { name: 'Pause', exact: true }).tap()
  await page.getByRole('heading', { name: 'Game paused' }).waitFor()
  await page.waitForFunction(() => document.querySelector('.cartridge-frame-host')?.getAttribute('data-hidden') === 'true')
  assert.equal(await page.locator('.cartridge-frame-host').getAttribute('data-hidden'), 'true')
  await page.getByRole('button', { name: 'Resume game' }).tap()
  await page.locator('.cartridge-pause').waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.querySelector('.cartridge-frame-host')?.getAttribute('data-hidden') === 'false')
  assert.equal(await page.locator('.cartridge-frame-host').getAttribute('data-hidden'), 'false')

  // Play Seed validates shared codes automatically, then prepares the level in the worker.
  await page.goto(origin + '/games/sudoku/seed', { waitUntil: 'domcontentloaded' })
  assert.equal(await page.getByRole('button', { name: 'Load seed' }).count(), 0)
  assert.equal(await page.locator('.seed-board-settings').count(), 0)
  assert.equal(await page.locator('.seed-board-fields').count(), 0)
  await page.getByLabel('Seed code').fill('AVS1.broken')
  await page.getByText('This seed code is invalid.').waitFor()
  const wrongGame = 'AVS1.' + Buffer.from(JSON.stringify({
    game: 'zip', version: 1, seed: 'wrong-game', board: {}, options: {},
  })).toString('base64url')
  await page.getByLabel('Seed code').fill(wrongGame)
  await page.getByText('This seed code is for a different game.').waitFor()
  const invalidOptions = 'AVS1.' + Buffer.from(JSON.stringify({
    game: 'sudoku', version: 2, seed: 'bad-options', board: { difficulty: 'Easy', size: 5 }, options: {},
  })).toString('base64url')
  await page.getByLabel('Seed code').fill(invalidOptions)
  await page.getByText('This seed code uses a board setting this game cannot generate.').waitFor()
  const miniHard = formatSeedCode({
    game: 'sudoku', version: 2, seed: 'mini-hard', board: { difficulty: 'Hard', size: 6 }, options: {},
  })
  await page.getByLabel('Seed code').fill(miniHard)
  await page.getByText('This seed code uses a board setting this game cannot generate.').waitFor()
  const unsupportedVersion = formatSeedCode({
    game: 'sudoku', version: 1, seed: 'old-seed', board: { difficulty: 'Medium' }, options: {},
  })
  await page.getByLabel('Seed code').fill(unsupportedVersion)
  await page.getByText('This seed code uses an unsupported version.').waitFor({ timeout: 10_000 })
  assert.equal(await page.getByText('Play options', { exact: true }).count(), 0)
  // A fixed pre-Phase-4 shared code still prepares and replays its historical board.
  await page.getByLabel('Seed code').fill(legacySharedCode)
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
  await page.locator('.seed-result').waitFor()
  assert.match(await page.locator('.seed-result').innerText(), /Sudoku[\s\S]*Classic[\s\S]*Hard/)
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  assert.equal((await frame.locator('.board button').allTextContents())
    .map(digit => digit.trim() || '0').join(''), legacySharedGrid,
    'a previously shared Classic code restores its original board')
  await page.goto(origin + '/games/sudoku/seed', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Seed code').waitFor()
  await page.getByLabel('Seed code').fill(hintCode)
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
  await page.locator('.seed-result').waitFor()
  assert.match(await page.locator('.seed-result').innerText(), /Sudoku[\s\S]*Classic[\s\S]*Medium/)
  // Re-entering the same normalized code must prepare again rather than stick in a stale state.
  await page.getByLabel('Seed code').fill('  ' + hintCode + '  ')
  await page.locator('.seed-result').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
  assert.equal(await readLocalSave(hintLevelId), undefined,
    'preparing a Play Seed does not create an attempt before Start')
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  assert.equal((await frame.locator('.board button').allTextContents())
    .map(digit => digit.trim() || '0').join(''), hintGrid, 'the shared code restores the exact seed board')

  // The platform-owned hint panel overlays the gameplay top bar and header,
  // keeps the board and controls fixed, and navigates revealed stages without
  // re-spending hints.
  const hintTrigger = frame.locator('.cds-hint-trigger')
  // Runtime-relative boxes keep the stationary checks independent of any host
  // page scroll; page boxes are used for cross-document panel coverage.
  const boardBox = await elementBox(frame.locator('.board'))
  const idleHintBox = await elementBox(hintTrigger)
  const controlsBox = await elementBox(frame.locator('.play-controls'))
  const topbarBox = await pageElementBox(page.locator('.cartridge-topbar'))
  const headerBox = await pageElementBox(frame.locator('.sudoku-header-region'))
  const idleHintBackground = await hintTrigger.evaluate(element => getComputedStyle(element).backgroundColor)
  await frame.getByRole('button', { name: 'Auto notes', exact: true }).tap()
  await frame.locator('.cell-notes').first().waitFor()
  // Add a manual note to the hint target as well as using automatic notes.
  await frame.getByRole('button', { name: 'Notes', exact: true }).tap()
  await frame.locator('.board button').nth(hintValueUpdate.index).tap()
  await frame.getByRole('button', { name: '9', exact: true }).tap()
  await frame.getByRole('button', { name: 'Notes', exact: true }).tap()
  await frame.locator('.board button').first().tap()
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await page.locator('.cds-hint-panel').getAttribute('role'), 'dialog')
  assert.equal(await page.locator('.cds-hint-panel').getAttribute('aria-modal'), 'false')
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'Hidden single')
  assert.equal(await page.locator('.cds-hint-icon, .lucide-lightbulb').count(), 0, 'the panel has no lightbulb icon')
  assert.equal(await page.locator('.cds-hint-dots .cds-hint-dot').count(), 3)
  assert.equal(await page.locator('.cds-hint-grip').count(), 0, 'the hint panel has no drag handle')
  assert.equal(await page.locator('.cds-hint-count').count(), 0, 'the hint panel has no used counter')
  assert.equal(await page.locator('.cds-hint-stage').count(), 0, 'stage progress is shown as dots, not a numeric pill')
  assert.equal(await page.locator('.cds-hint-progress').count(), 0, 'the old progression control is gone')
  assert.equal(await frame.locator('.cds-hint-trigger-time').count(), 0, 'the trigger has no visible countdown')
  assert.equal((await hintTrigger.innerText()).trim(), 'Hint')
  assert.equal(await hintTrigger.getAttribute('aria-expanded'), 'true')
  assert.equal(await hintTrigger.getAttribute('aria-disabled'), 'true')
  await page.waitForTimeout(250)
  assert.notEqual(await hintTrigger.evaluate(element => getComputedStyle(element).backgroundColor), idleHintBackground,
    'the Hint button shows the active style while its panel is open')
  assert.equal(await frame.locator('.sudoku-header-region').evaluate(element => getComputedStyle(element).visibility), 'hidden')
  assert.equal(await frame.locator('.sudoku-header-region').getAttribute('aria-hidden'), 'true')
  await page.waitForFunction(() => Boolean(document.activeElement?.closest('.cds-hint-panel')))
  assertSameBox(boardBox, await elementBox(frame.locator('.board')), 'board after opening the hint')
  assertSameBox(controlsBox, await elementBox(frame.locator('.play-controls')), 'controls after opening the hint')
  const panelBox = await pageElementBox(page.locator('.cds-hint-panel'))
  const navBox = await pageElementBox(page.locator('.cds-hint-nav'))
  const boardPageBox = await pageElementBox(frame.locator('.board'))
  const controlsPageBox = await pageElementBox(frame.locator('.play-controls'))
  assert.ok(panelBox.y + panelBox.height <= Math.min(boardPageBox.y, controlsPageBox.y) + 0.6,
    'the hint panel never overlaps the board or gameplay controls')
  const stageLabel = async () => (await page.locator('.cds-hint-nav .visually-hidden').textContent())?.replace(/\s+/g, ' ').trim()
  const nextHint = page.locator('.cds-hint-next')
  const previousHint = page.locator('.cds-hint-previous')
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  assert.equal(await nextHint.getAttribute('aria-disabled'), 'true')
  assert.equal(await previousHint.getAttribute('aria-disabled'), 'true')
  assert.equal(await page.locator('.cds-hint-ring').count(), 1)
  assert.match(await nextHint.getAttribute('aria-label'), /Hint available in \d+s/)
  assert.equal(await page.locator('.cds-hint-progress-time').count(), 0)
  assert.equal(await page.locator('.cds-hint-card, .cds-hint-track, .cds-hint-viewport, .cds-hint-top, .lucide-lock').count(), 0,
    'the rejected carousel and padlock presentation is gone')
  assert.equal(await page.locator('.cds-hint-nav').count(), 1, 'the compact navigation row is present')
  assert.equal(await page.locator('.cds-hint-panel-head .cds-hint-panel-close').count(), 1,
    'the dedicated close control is in the title row')
  assert.equal(await previousHint.getAttribute('aria-hidden'), 'true', 'no previous arrow is shown at the first stage')
  assert.match(await previousHint.getAttribute('class'), /is-hidden/)
  assert.equal(await nextHint.getAttribute('aria-hidden'), null, 'the forward arrow is shown for the next stage')
  const dotsBox = await elementBox(page.locator('.cds-hint-dots'))
  // The panel covers the top bar and the runtime header, and those covered
  // controls become temporarily inaccessible while the board stays usable.
  assert.ok(panelBox.y <= topbarBox.y + 0.6, 'the hint panel starts at the platform top bar')
  assert.ok(panelBox.x <= topbarBox.x + 0.6 && panelBox.x + panelBox.width >= topbarBox.x + topbarBox.width - 0.6,
    'the hint panel spans the top bar')
  assert.ok(panelBox.y + panelBox.height >= headerBox.y + headerBox.height - 0.6,
    'the hint panel extends over the gameplay header')
  assert.equal(await page.locator('.cartridge-topbar').getAttribute('inert'), '', 'the covered top bar is inert')
  assert.equal(await page.locator('.cartridge-topbar').getAttribute('aria-hidden'), 'true')
  assert.equal(await page.locator('.cds-hint-panel-close').evaluate(element => {
    const close = element.getBoundingClientRect()
    const panel = element.closest('.cds-hint-panel').getBoundingClientRect()
    return panel.right - close.right < 16 && close.top - panel.top < 16
  }), true, 'the close control sits in the upper-right corner')
  const titleAndBody = await page.locator('.cds-hint-panel-heading').evaluate(element => {
    const title = element.querySelector('h2')
    const body = element.querySelector('.cds-hint-panel-body')
    const style = node => getComputedStyle(node)
    return {
      titleWeight: Number(style(title).fontWeight), bodyWeight: Number(style(body).fontWeight),
      titleDisplay: style(title).display, bodyDisplay: style(body).display,
      titleTop: title.getBoundingClientRect().top, bodyTop: body.getBoundingClientRect().top,
      dash: element.querySelector('.cds-hint-dash')?.textContent?.trim(),
    }
  })
  assert.ok(titleAndBody.titleWeight >= 700 && titleAndBody.bodyWeight < 500,
    'the technique title is bold and the explanation is normal weight')
  assert.equal(titleAndBody.titleDisplay, 'inline')
  assert.equal(titleAndBody.bodyDisplay, 'inline')
  assert.ok(Math.abs(titleAndBody.titleTop - titleAndBody.bodyTop) < 6,
    'the title and explanation start on the same inline line')
  assert.equal(titleAndBody.dash, '–')

  // At 200% accessibility text (both platform and runtime) the panel stays
  // readable; it scrolls internally when the copy needs more room, keeps the
  // close/navigation controls reachable and never covers the board or controls.
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await frame.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await page.waitForTimeout(400)
  const enlargedHint = await page.evaluate(() => {
    const content = document.querySelector('.cds-hint-panel-content')
    return { overflowY: getComputedStyle(content).overflowY, scrollHeight: content.scrollHeight, clientHeight: content.clientHeight }
  })
  const enlargedPanel = await pageElementBox(page.locator('.cds-hint-panel'))
  const enlargedBoard = await pageElementBox(frame.locator('.board'))
  const enlargedControls = await pageElementBox(frame.locator('.play-controls'))
  assert.equal(enlargedHint.overflowY, 'auto')
  assert.ok(enlargedHint.scrollHeight >= enlargedHint.clientHeight,
    'larger accessibility text stays inside the scrollable hint content')
  assert.ok(enlargedPanel.y + enlargedPanel.height <= Math.min(enlargedBoard.y, enlargedControls.y) + 0.6,
    'the larger-text panel still clears the board and controls')
  const enlargedControlsFit = await page.evaluate(() => {
    const close = document.querySelector('.cds-hint-panel-close')?.getBoundingClientRect()
    const next = document.querySelector('.cds-hint-next')?.getBoundingClientRect()
    const panel = document.querySelector('.cds-hint-panel')?.getBoundingClientRect()
    return Boolean(close && next && panel && close.top >= panel.top - 0.6 && close.right <= panel.right + 0.6 &&
      next.top >= panel.top - 0.6 && next.bottom <= panel.bottom + 0.6)
  })
  assert.equal(enlargedControlsFit, true, 'close and navigation stay inside the panel at 200% text')
  // Shorter landscape space forces the explanation to scroll internally while
  // navigation, dismissal and the playable area remain usable at 200% text.
  await page.setViewportSize({ width: 812, height: 375 })
  await page.waitForTimeout(700)
  const landscapeHint = await page.evaluate(() => {
    const panel = document.querySelector('.cds-hint-panel')
    const content = document.querySelector('.cds-hint-panel-content')
    const close = document.querySelector('.cds-hint-panel-close')
    const next = document.querySelector('.cds-hint-next')
    if (!panel || !content || !close || !next) return undefined
    const panelRect = panel.getBoundingClientRect()
    const closeBefore = close.getBoundingClientRect()
    const scrollable = panel.scrollHeight > panel.clientHeight
    panel.scrollTop = panel.scrollHeight
    const nextAfter = next.getBoundingClientRect()
    const panelAfter = panel.getBoundingClientRect()
    return {
      compact: panel.classList.contains('is-compact'),
      panelOverflowY: getComputedStyle(panel).overflowY,
      contentOverflowY: getComputedStyle(content).overflowY,
      scrollable,
      closeUpperRight: closeBefore.top >= panelRect.top - 0.6 && closeBefore.right <= panelRect.right + 0.6,
      nextReachable: nextAfter.top >= panelAfter.top - 0.6 && nextAfter.bottom <= panelAfter.bottom + 0.6,
    }
  })
  const landscapePanel = await pageElementBox(page.locator('.cds-hint-panel'))
  const landscapeBoard = await pageElementBox(frame.locator('.board'))
  const landscapeControls = await pageElementBox(frame.locator('.play-controls'))
  assert.equal(landscapeHint.compact, true, 'very short hint slots switch to whole-panel scrolling')
  assert.equal(landscapeHint.panelOverflowY, 'auto')
  assert.equal(landscapeHint.scrollable, true, 'the whole panel scrolls when the short landscape slot cannot fit close, copy and navigation')
  assert.equal(landscapeHint.closeUpperRight, true, 'close stays at the upper-right in the compact panel')
  assert.equal(landscapeHint.nextReachable, true, 'navigation is reachable inside the compact panel without being clipped')
  assert.ok(landscapePanel.y + landscapePanel.height <= Math.min(landscapeBoard.y, landscapeControls.y) + 0.6,
    'the short landscape panel clears the playable content')
  await page.setViewportSize({ width: 393, height: 852 })
  await page.waitForTimeout(700)
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })
  await frame.evaluate(() => { document.documentElement.style.fontSize = '' })
  await page.waitForTimeout(400)
  assertSameBox(boardBox, await elementBox(frame.locator('.board')), 'board after restoring text size')
  assertSameBox(controlsBox, await elementBox(frame.locator('.play-controls')), 'controls after restoring text size')

  // Escape closes only the hint, whether focus is in the gameplay iframe or the
  // platform panel; reopening keeps the viewed stage and its cost.
  await frame.locator('.board button').first().press('Escape')
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  assert.equal(await frame.locator('.sudoku-header-region').evaluate(element => getComputedStyle(element).visibility), 'visible')
  assert.equal(await page.locator('.cartridge-stage iframe.cartridge-frame').count(), 1,
    'Escape closes the hint without leaving the game')
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => element.inert), false,
    'closing the hint restores the top bar')
  assert.equal(await page.locator('.cartridge-topbar').getAttribute('aria-hidden'), null)
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  await page.keyboard.press('Escape')
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  assert.equal(await page.locator('.cartridge-stage iframe.cartridge-frame').count(), 1,
    'Escape from the platform panel closes only the hint')
  await page.waitForFunction(() => document.activeElement?.tagName === 'IFRAME')
  await frame.waitForFunction(() => document.activeElement?.classList.contains('cds-hint-trigger'))
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  const saveStage1 = await waitForSave(save => save.hintsUsed === 1, 'stage 1 hint accounting')
  assert.ok(saveStage1.hintCooldownUntil > Date.now(), 'stage one starts its own cooldown')
  const stage1Until = saveStage1.hintCooldownUntil
  assert.equal(await page.locator('.cds-hint-ring').count(), 1)
  const ringBefore = await page.locator('.cds-hint-ring-progress').getAttribute('stroke-dashoffset')
  const labelBefore = await nextHint.getAttribute('aria-label')
  await page.waitForTimeout(1200)
  assert.notEqual(await page.locator('.cds-hint-ring-progress').getAttribute('stroke-dashoffset'), ringBefore,
    'the circular cooldown ring depletes while cooling without a numeric label')
  assert.notEqual(await nextHint.getAttribute('aria-label'), labelBefore, 'the cooldown label updates accessibly')
  assert.equal(await hintTrigger.locator('.cds-hint-trigger-time').count(), 0)

  // The forward arrow shakes while the current stage is still cooling.
  await nextHint.click({ force: true })
  await page.locator('.cds-hint-next.is-shaking').waitFor({ timeout: 1500 })
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  // While the panel is open the Hint button always draws attention to it,
  // never shakes, and never advances progression.
  await hintTrigger.click({ force: true })
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await frame.locator('.cds-hint-trigger.is-shaking').count(), 0)
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  assert.equal((await waitForSave(save => save.hintsUsed === 1, 'stage 1 feedback accounting')).hintsUsed, 1)

  // Dismissing preserves the hint and cooldown; reopening does not advance it.
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  assert.equal(await frame.locator('.sudoku-header-region').evaluate(element => getComputedStyle(element).visibility), 'visible')
  assert.equal(await hintTrigger.getAttribute('aria-expanded'), 'false')
  assert.equal(await hintTrigger.getAttribute('aria-disabled'), null, 'a dismissed hint can be reopened during cooldown')
  assert.match(await hintTrigger.getAttribute('aria-label'), /Hint, step 1 of 3/)
  assert.equal(await frame.locator('.cds-hint-trigger-fill').count(), 1,
    'the closed Hint button carries the remaining cooldown fill')
  assert.ok(Number.parseFloat(await frame.locator('.cds-hint-trigger-fill')
    .evaluate(element => element.style.width)) > 0, 'the closed-trigger cooldown fill is visible')
  assertSameBox(idleHintBox, await elementBox(hintTrigger), 'the cooldown fill does not change Hint dimensions')
  const saveDismissed = await waitForSave(save => save.hintsUsed === 1, 'dismissed hint accounting')
  assert.equal(saveDismissed.hintCooldownUntil, stage1Until, 'dismissing does not restart the cooldown')
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  assert.equal((await waitForSave(save => save.hintsUsed === 1, 'reopened hint accounting')).hintsUsed, 1)

  // Pause freezes the stage cooldown and leaves the hint available after resume.
  // The top bar is covered while the hint is open, so pause arrives through the
  // platform's visibility lifecycle; the host hides the panel, then restores it.
  const cooldownSeconds = async () => Number((await nextHint.getAttribute('aria-label'))?.match(/(\d+)s/)?.[1])
  const beforePause = await cooldownSeconds()
  assert.ok(beforePause > 0)
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => element.inert), true,
    'the Pause control is covered and inert while the hint panel is open')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.getByRole('heading', { name: 'Game paused' }).waitFor()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  await page.waitForTimeout(3500)
  await page.evaluate(() => { delete document.hidden })
  await page.getByRole('button', { name: 'Resume game' }).tap()
  await page.locator('.cartridge-pause').waitFor({ state: 'detached' })
  await page.locator('.cds-hint-panel').waitFor()
  await page.waitForFunction(() => /Hint available in \d+s/.test(
    document.querySelector('.cds-hint-next')?.getAttribute('aria-label') ?? ''))
  const afterPause = await cooldownSeconds()
  assert.ok(afterPause >= beforePause - 1,
    'pause must not consume the hint cooldown (' + beforePause + 's -> ' + afterPause + 's)')
  assert.ok(afterPause < beforePause + 3, 'the cooldown remains bounded')

  // An unrelated move leaves a still-valid hint, its stage and its cooldown intact.
  // Wait for the post-resume checkpoint: the previous save still has the
  // pre-pause deadline, and comparing the move against that stale baseline
  // would make the paused time look like a cooldown reset.
  const beforeMoveSave = await waitForSave(save => save.hintsUsed === 1 &&
    save.hintCooldownPausedAt === undefined && save.hintCooldownUntil !== stage1Until,
    'post-resume hint accounting')
  await frame.locator('.board button').nth(unrelatedIndex).press(String(unrelatedValue))
  await frame.waitForFunction(({ index, value }) => {
    const buttons = document.querySelectorAll('.board button')
    return buttons[index]?.textContent?.trim() === String(value)
  }, { index: unrelatedIndex, value: unrelatedValue })
  const saveAfterMove = await waitForSave(save => save.board?.entries?.[unrelatedIndex] === unrelatedValue,
    'unrelated move save')
  assert.equal(saveAfterMove.hintsUsed, 1)
  assert.equal(saveAfterMove.hintCooldownUntil, beforeMoveSave.hintCooldownUntil,
    'an unrelated move does not reset the hint cooldown')
  await page.locator('.cds-hint-panel').waitFor()
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  assertSameBox(boardBox, await elementBox(frame.locator('.board')), 'board after an unrelated move')
  assertSameBox(controlsBox, await elementBox(frame.locator('.play-controls')), 'controls after an unrelated move')
  assertSameBox(navBox, await elementBox(page.locator('.cds-hint-nav')), 'hint navigation row after an unrelated move')

  // Once stage one cools, the arrow reveals stage two; its highlight targets a note-bearing cell.
  await waitForHintReady(nextHint, 'stage 1 cooldown')
  assert.equal(await hintTrigger.getAttribute('aria-disabled'), null)
  await hintTrigger.click()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await frame.locator('.cds-hint-trigger.is-shaking').count(), 0)
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  assert.equal((await waitForSave(save => save.hintsUsed === 1, 'panel-open ready accounting')).hintsUsed, 1)
  await nextHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  const saveStage2 = await waitForSave(save => save.hintsUsed === 2, 'stage 2 hint accounting')
  assert.ok(saveStage2.hintCooldownUntil > stage1Until, 'stage two starts its own cooldown')
  assert.equal(await nextHint.getAttribute('aria-disabled'), 'true', 'stage two starts cooling down')
  assert.match(await page.locator('.cds-hint-panel-heading').getAttribute('class'), /is-entering-next/,
    'the explanation transitions subtly when moving forward')
  assertSameBox(dotsBox, await elementBox(page.locator('.cds-hint-dots')),
    'the stage indicators stay centered when the previous arrow appears')
  assert.ok(await frame.locator('.cell.hinted').count() > 0, 'stage two highlights the relevant cells')
  const hintedTarget = frame.locator('.board button').nth(hintValueUpdate.index)
  assert.match(await hintedTarget.getAttribute('class'), /\bhinted\b/)
  assert.ok(await hintedTarget.locator('.cell-notes').count(), 'the hint target keeps its pencil marks')
  const hintTargetStyle = await hintedTarget.evaluate(element => {
    const before = getComputedStyle(element, '::before'), after = getComputedStyle(element, '::after')
    return {
      background: getComputedStyle(element).backgroundColor, beforeBorder: before.borderTopStyle,
      beforeWidth: before.borderTopWidth, afterBorder: after.borderTopStyle,
    }
  })
  assert.equal(hintTargetStyle.beforeBorder, 'solid', 'the hint outline is solid at the cell perimeter')
  assert.equal(hintTargetStyle.beforeWidth, '2px')
  assert.notEqual(hintTargetStyle.background, 'rgba(0, 0, 0, 0)', 'the hint target has a contrasting cell background')
  assert.notEqual(hintTargetStyle.afterBorder, 'solid', 'no dashed line runs through candidate positions')
  assertSameBox(navBox, await elementBox(page.locator('.cds-hint-nav')), 'hint navigation row at stage two')

  // Revisiting a revealed stage is free even while cooling.
  await previousHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('1 of 3'))
  assert.equal(await frame.locator('.cell.hinted').count(), 0, 'stage one has no target highlight')
  assert.match(await page.locator('.cds-hint-panel-heading').getAttribute('class'), /is-entering-previous/,
    'the explanation transitions subtly when moving back')
  assert.equal(await nextHint.getAttribute('aria-disabled'), null,
    'the forward arrow navigates to an already-revealed stage during cooldown')
  await nextHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.equal((await waitForSave(save => save.hintsUsed === 2, 'navigation accounting')).hintsUsed, 2)
  assert.equal(await hintTrigger.getAttribute('aria-label'), 'Hint, step 2 of 3')
  assertSameBox(navBox, await elementBox(page.locator('.cds-hint-nav')), 'hint navigation row after revisiting')

  // Keyboard navigation uses the same revealed-only path.
  const panel = page.locator('.cds-hint-panel')
  await panel.focus()
  await panel.press('ArrowLeft')
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('1 of 3'))
  await panel.press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.equal((await waitForSave(save => save.hintsUsed === 2, 'keyboard navigation accounting')).hintsUsed, 2)

  // Horizontal swipes only move between revealed stages and never unlock stage three.
  const swipeHint = async direction => {
    await panel.dispatchEvent('pointerdown', { clientX: direction > 0 ? 150 : 250, clientY: 100,
      pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 })
    await panel.dispatchEvent('pointerup', { clientX: direction > 0 ? 230 : 170, clientY: 100,
      pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 })
    await delay(300)
  }
  await swipeHint(1)
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('1 of 3'))
  await swipeHint(-1)
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  await swipeHint(-1)
  assert.equal(await stageLabel(), 'Hint, step 2 of 3', 'a swipe cannot reveal stage three')
  assert.equal(await page.locator('.cds-hint-dot.is-revealed').count(), 2)
  assert.equal((await waitForSave(save => save.hintsUsed === 2, 'swipe accounting')).hintsUsed, 2)

  // A swipe toward the unavailable stage never unlocks it or spends a hint.
  await panel.dispatchEvent('pointerdown', { clientX: 250, clientY: 100,
    pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0 })
  await panel.dispatchEvent('pointerup', { clientX: 100, clientY: 100,
    pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0 })
  await delay(200)
  assert.equal(await stageLabel(), 'Hint, step 2 of 3', 'a swipe cannot unlock stage three')
  assert.equal((await waitForSave(save => save.hintsUsed === 2, 'swipe accounting')).hintsUsed, 2)

  // The forward arrow still shakes while stage two is cooling.
  await nextHint.click({ force: true })
  await page.locator('.cds-hint-next.is-shaking').waitFor({ timeout: 1500 })
  assert.equal(await stageLabel(), 'Hint, step 2 of 3')
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  assert.match(await hintTrigger.getAttribute('aria-label'), /Hint, step 2 of 3/)
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.equal((await waitForSave(save => save.hintsUsed === 2, 'stage 2 reopen accounting')).hintsUsed, 2)

  // Stage three reveals the answer without a progression action and adds one hint use.
  await waitForHintReady(nextHint, 'stage 2 cooldown')
  await nextHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('3 of 3'))
  const saveStage3 = await waitForSave(save => save.hintsUsed === 3, 'stage 3 hint accounting')
  assert.ok(saveStage3.hintCooldownUntil > saveStage2.hintCooldownUntil, 'stage three starts its own cooldown')
  assert.equal(await page.locator('.cds-hint-apply').count(), 0, 'a value hint is not applied automatically')
  assert.equal(await nextHint.getAttribute('aria-hidden'), 'true', 'no forward arrow is shown at the final stage')
  assert.match(await nextHint.getAttribute('class'), /is-hidden/)
  assertSameBox(dotsBox, await elementBox(page.locator('.cds-hint-dots')),
    'hiding the final forward arrow keeps the stage indicators centered')
  assert.match(await page.locator('.cds-hint-panel-body').innerText(), /row 3, column 1/i)
  assert.match(await page.locator('.cds-hint-panel-body').innerText(), /4/)
  assertSameBox(navBox, await elementBox(page.locator('.cds-hint-nav')), 'hint navigation row at stage three')
  assertSameBox(boardBox, await elementBox(frame.locator('.board')), 'board after stage three')
  assertSameBox(controlsBox, await elementBox(frame.locator('.play-controls')), 'controls after stage three')
  assert.equal(await frame.locator('.cell.hinted').count() > 0, true, 'stage three keeps the target highlight')

  // Revisit all revealed stages without spending another hint.
  await previousHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  await previousHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('1 of 3'))
  await nextHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  await nextHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('3 of 3'))
  const saveRevisited = await waitForSave(save => save.hintsUsed === 3, 'revisit accounting')
  assert.equal(saveRevisited.hintsUsed, 3)
  assert.equal(saveRevisited.hintCooldownUntil, saveStage3.hintCooldownUntil,
    'revisiting stages does not restart the cooldown')
  assertSameBox(navBox, await elementBox(page.locator('.cds-hint-nav')), 'hint navigation row after revisiting all stages')

  // Reopening the final stage does not add usage.
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  assert.match(await hintTrigger.getAttribute('aria-label'), /Hint, step 3 of 3/)
  assert.equal(await frame.locator('.cds-hint-trigger-fill').count(), 1,
    'the closed Hint button keeps showing the final-stage cooldown')
  assert.ok(Number.parseFloat(await frame.locator('.cds-hint-trigger-fill')
    .evaluate(element => element.style.width)) > 0)
  assertSameBox(idleHintBox, await elementBox(hintTrigger), 'the final-stage cooldown fill keeps Hint dimensions')
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.waitForFunction(() => Boolean(document.activeElement?.closest('.cds-hint-panel')))
  assert.equal(await page.locator('.cds-hint-progress').count(), 0)
  const cooldownBeforeApply = (await waitForSave(save => save.hintState?.open === true && save.hintsUsed === 3,
    'reopened final hint save')).hintCooldownUntil
  const hintPanelBeforeMove = (await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' ').trim()

  // Wrong moves and their undo never close, replace or re-cooldown the open
  // hint; pressing Hint only highlights the existing panel.
  await hintedTarget.press(String(wrongDigit))
  await frame.waitForFunction(({ index, digit }) => {
    const cells = document.querySelectorAll('.cell')
    return cells[index]?.textContent?.trim() === String(digit)
  }, { index: hintValueUpdate.index, digit: wrongDigit })
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'a wrong move keeps the hint open')
  assert.equal(await frame.locator('.sudoku-header-region').evaluate(element => getComputedStyle(element).visibility), 'hidden')
  assert.equal((await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' ').trim(), hintPanelBeforeMove,
    'a wrong move adds no correctness feedback')
  const saveWrongMove = await waitForSave(save => save.board?.entries?.[hintValueUpdate.index] === wrongDigit &&
    save.hintState?.open === true, 'wrong move keeps hint save')
  assert.equal(saveWrongMove.hintsUsed, 3)
  assert.equal(saveWrongMove.hintState?.stage, 3)
  assert.equal(saveWrongMove.hintCooldownUntil, cooldownBeforeApply, 'a wrong move does not restart the cooldown')
  await hintTrigger.click()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await frame.locator('.cds-hint-trigger.is-shaking').count(), 0)
  assert.equal(await stageLabel(), 'Hint, step 3 of 3')
  await frame.getByRole('button', { name: 'Undo', exact: true }).click()
  // The cell returns to empty; earlier auto/manual notes on it are restored too,
  // so check the accessible value rather than an empty textContent.
  await frame.waitForFunction(index => {
    const cells = document.querySelectorAll('.cell')
    return cells[index]?.getAttribute('aria-label')?.includes('empty')
  }, hintValueUpdate.index)
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'undo keeps the hint open')
  assert.equal((await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' ').trim(), hintPanelBeforeMove)
  const saveUndoMove = await waitForSave(save => save.board?.entries?.[hintValueUpdate.index] === 0 &&
    save.hintState?.open === true, 'undo keeps hint save')
  assert.equal(saveUndoMove.hintsUsed, 3)
  assert.equal(saveUndoMove.hintCooldownUntil, cooldownBeforeApply, 'undo does not restart the cooldown')

  // Performing the suggested move resolves the hint silently: the panel stays
  // open, adds no success feedback and leaves the cooldown untouched until the
  // player explicitly dismisses it.
  await hintedTarget.press(String(hintValueUpdate.filledValue))
  await frame.waitForFunction(({ index, value }) => {
    const cells = document.querySelectorAll('.cell')
    return cells[index]?.textContent?.trim() === String(value)
  }, { index: hintValueUpdate.index, value: hintValueUpdate.filledValue })
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'applying the placement keeps the hint open')
  assert.equal(await frame.locator('.sudoku-header-region').evaluate(element => getComputedStyle(element).visibility), 'hidden')
  assert.equal((await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' ').trim(), hintPanelBeforeMove,
    'applying the placement adds no success feedback')
  const saveResolved = await waitForSave(save => save.board?.entries?.[hintValueUpdate.index] === hintValueUpdate.filledValue &&
    save.hintState?.open === true, 'resolved open hint save')
  assert.equal(saveResolved.hintsUsed, 3)
  assert.equal(saveResolved.hintState?.stage, 3)
  const resolvedUntil = saveResolved.hintCooldownUntil
  assert.equal(resolvedUntil, cooldownBeforeApply, 'applying the placement does not start or reset the cooldown')
  // The player explicitly closes the resolved hint. The original deduction is
  // kept stored with no correctness feedback. Once the cooldown has elapsed, the
  // next Hint press evaluates it as fully applied, clears it and requests a new
  // hint instead of reopening stale advice.
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  assert.equal(await frame.locator('.sudoku-header-region').evaluate(element => getComputedStyle(element).visibility), 'visible')
  const saveAfterResolvedDismiss = await waitForSave(save => save.hintState?.open === false &&
    save.hintState?.stage === 3, 'dismissed resolved hint save')
  assert.equal(saveAfterResolvedDismiss.hintsUsed, 3)
  assert.equal(saveAfterResolvedDismiss.hintCooldownUntil, resolvedUntil, 'dismissing a resolved hint keeps the cooldown')
  assert.match(await hintTrigger.getAttribute('aria-label'), /Hint, step 3 of 3/)
  assert.equal(await hintTrigger.getAttribute('aria-disabled'), null, 'the closed trigger gives no correctness feedback')
  assertSameBox(boardBox, await elementBox(frame.locator('.board')), 'board after resolving the hint')
  assertSameBox(controlsBox, await elementBox(frame.locator('.play-controls')), 'controls after resolving the hint')
  await waitForCooldownExpiry(saveAfterResolvedDismiss)
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await stageLabel(), 'Hint, step 1 of 3', 'a fully applied hint is replaced by a new request')
  const saveNewHint = await waitForSave(save => save.hintsUsed === 4 && save.hintState?.stage === 1,
    'new hint after resolution accounting')
  assert.equal(saveNewHint.hintState?.open, true)
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })

  // Share opens the platform sheet with a reusable code.
  await page.getByRole('button', { name: 'Share', exact: true }).tap()
  await page.locator('.platform-modal').waitFor()
  await page.waitForFunction(() => Boolean(document.activeElement?.closest('.platform-modal')))
  const shareBackdrop = await page.locator('.platform-modal').evaluate(element => {
    const rect = element.getBoundingClientRect()
    const backdrop = getComputedStyle(element, '::backdrop')
    const topbar = document.querySelector('.cartridge-topbar')
    const button = topbar?.querySelector('button')
    const buttonRect = button?.getBoundingClientRect()
    const topbarInert = topbar?.inert
    const modal = element
    const topAtTopbar = buttonRect ? document.elementFromPoint(buttonRect.left + buttonRect.width / 2,
      buttonRect.top + buttonRect.height / 2) : null
    const card = element.querySelector('.platform-modal-card')
    return {
      width: rect.width, height: rect.height, viewportWidth: innerWidth, viewportHeight: innerHeight,
      backdropColor: backdrop.backgroundColor, topbarInert,
      topbarCovered: Boolean(topAtTopbar?.closest('.platform-modal')),
      cardInside: Boolean(card && document.activeElement && card.contains(document.activeElement)),
      cardVisible: Boolean(card && card.getBoundingClientRect().width > 0),
      modalOpened: modal.hasAttribute('open'), ariaModal: modal.getAttribute('aria-modal'),
      topbarCoverMouse: topAtTopbar?.closest('.platform-modal') !== null,
    }
  })
  assert.equal(shareBackdrop.modalOpened, true)
  assert.equal(shareBackdrop.ariaModal, 'true')
  assert.ok(shareBackdrop.width >= shareBackdrop.viewportWidth - 1 && shareBackdrop.height >= shareBackdrop.viewportHeight - 1,
    'the share modal covers the whole application viewport')
  assert.notEqual(shareBackdrop.backdropColor, 'rgba(0, 0, 0, 0)', 'the share modal has a visible backdrop')
  assert.equal(shareBackdrop.topbarInert, true, 'the gameplay top bar is inactive behind the share dialog')
  assert.equal(shareBackdrop.topbarCovered, true, 'the backdrop covers the gameplay top bar')
  assert.equal(shareBackdrop.cardInside, true, 'the share dialog receives focus')
  assert.equal(shareBackdrop.cardVisible, true, 'the share dialog card is visible above the backdrop')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  assert.equal(await page.locator('.platform-modal').evaluate(element =>
    Boolean(element.contains(document.activeElement))), true, 'focus stays inside the share modal')
  const sharedCode = (await page.locator('.cartridge-share-code').innerText()).trim()
  assert.match(sharedCode, /^AVS1\./)
  await page.keyboard.press('Escape')
  await page.locator('.platform-modal').waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => document.querySelector('.cartridge-topbar')?.inert), false,
    'Escape closes the share modal and releases the top bar')
  await page.waitForFunction(() => document.activeElement?.tagName === 'IFRAME')
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'IFRAME',
    'the gameplay frame regains focus after the share modal')
  await page.getByRole('button', { name: 'Share', exact: true }).tap()
  await page.locator('.platform-modal').waitFor()
  await page.locator('.platform-modal').getByRole('button', { name: 'Close', exact: true }).click()
  await page.goto(origin + '/games/sudoku/seed?code=' + encodeURIComponent(sharedCode), { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  assert.equal((await frame.locator('.board button').allTextContents())
    .map(digit => digit.trim() || '0').join(''), hintGrid, 'a shared code replays the same board')
  // A wrong move leaves the open hint unchanged. Closing it preserves the
  // original deduction; pressing Hint later evaluates it against the current
  // board. The contradictory placement makes the old deduction no longer
  // relevant, so the next request reports the conflict instead of reopening it.
  const replayTrigger = frame.locator('.cds-hint-trigger')
  await replayTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  const replayPanelText = (await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' ').trim()
  await frame.locator('.board button').nth(hintValueUpdate.index).press(String(wrongDigit))
  await frame.waitForFunction(({ index, digit }) => {
    const cells = document.querySelectorAll('.cell')
    return cells[index]?.textContent?.trim() === String(digit)
  }, { index: hintValueUpdate.index, digit: wrongDigit })
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'a wrong move keeps the hint open')
  assert.equal(await frame.locator('.sudoku-header-region').evaluate(element => getComputedStyle(element).visibility), 'hidden')
  assert.equal((await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' ').trim(), replayPanelText,
    'a wrong move adds no correctness feedback')
  await replayTrigger.click()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await frame.locator('.cds-hint-trigger.is-shaking').count(), 0)
  assert.equal(await page.locator('.cds-hint-panel').count(), 1)
  assert.equal((await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' ').trim(), replayPanelText)
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  assert.equal(await frame.locator('.sudoku-header-region').evaluate(element => getComputedStyle(element).visibility), 'visible')
  // Shared seeds reuse the level id and may create/overwrite session rows, so
  // follow the latest Sudoku row (identified by its IndexedDB key) from here on.
  const replaySession = await waitForLatestSession(save =>
    save.board?.entries?.[hintValueUpdate.index] === wrongDigit &&
    save.hintState?.open === false && save.hintState?.stage === 1,
    'replayed dismissed no-longer-relevant hint save')
  const replaySessionId = replaySession.id
  let replaySave = replaySession.data
  const replayHintsUsed = replaySave.hintsUsed
  assert.equal(replaySave.hintState?.stage, 1)
  assert.equal(replaySave.hintState?.revealed, 1, 'a wrong move preserves the original progression')
  const replayCooldown = replaySave.hintCooldownUntil
  assert.equal(replaySave.hintsUsed, replayHintsUsed)
  // When the fresh stage-one cooldown still runs, pressing Hint evaluates the
  // no-longer-relevant deduction, clears the stored hint and gives cooldown
  // feedback rather than reopening stale advice or charging a hint. If the
  // cooldown already elapsed, the same press requests the new hint directly.
  if (cooldownRemaining(replaySave) > 1500) {
    await replayTrigger.click()
    await frame.locator('.cds-hint-trigger.is-shaking').waitFor({ timeout: 1500 })
    assert.equal(await page.locator('.cds-hint-panel').count(), 0)
    replaySave = await waitForSession(replaySessionId, save => save.hintState === undefined,
      'replayed evaluated invalid hint save')
    assert.equal(replaySave.hintsUsed, replayHintsUsed, 'evaluating a no-longer-relevant hint does not charge another hint')
    assert.equal(replaySave.hintCooldownUntil, replayCooldown, 'evaluation respects the remaining cooldown')
    assert.match(await replayTrigger.getAttribute('aria-label'), /Hint available in \d+s/)
    assert.equal(await replayTrigger.getAttribute('aria-disabled'), 'true')
    assert.equal(await frame.locator('.cds-hint-trigger-fill').count(), 1)
    await waitForHintReady(replayTrigger, 'replayed post-evaluation cooldown')
  } else {
    await waitForCooldownExpiry(replaySave)
  }
  // The new request evaluates against the current board and reports the
  // conflict instead of reopening the old advice.
  await replayTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'Resolve the conflict',
    'a no-longer-relevant deduction is replaced by a new hint request')
  assert.match((await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' '),
    /Check the highlighted conflict before requesting a hint\./)
  replaySave = await waitForSession(replaySessionId, save => save.hintState === undefined &&
    save.board?.entries?.[hintValueUpdate.index] === wrongDigit, 'replayed evaluated conflict hint save')
  assert.equal(replaySave.hintsUsed, replayHintsUsed, 'the conflict evaluation does not charge a hint')
  assert.equal(replaySave.hintCooldownUntil, replayCooldown, 'the conflict evaluation does not restart the cooldown')
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })

  // Auto Solve is test-only, completes the run and opens the shared result sheet.
  const boardBeforeComplete = await elementBox(frame.locator('.board'))
  const controlsBeforeComplete = await elementBox(frame.locator('.play-controls'))
  await page.getByRole('button', { name: /Auto solve/ }).click()
  await page.getByRole('heading', { name: 'Puzzle solved!' }).waitFor({ timeout: 15_000 })
  assert.equal(await page.locator('.result-sheet-overlay').count(), 1)
  await page.locator('.result-sheet-details[data-open="true"]').waitFor({ timeout: 10_000 })
  assert.match(await page.locator('body').innerText(), /hints used/i)
  await page.locator('.result-leaderboard').waitFor({ timeout: 10_000 })
  assert.equal(await frame.locator('.play-controls').count(), 1,
    'completed Sudoku keeps the gameplay controls rendered')
  assertSameBox(boardBeforeComplete, await elementBox(frame.locator('.board')), 'completed board position and size')
  assertSameBox(controlsBeforeComplete, await elementBox(frame.locator('.play-controls')),
    'completed gameplay control position and size')
  assert.equal(await frame.locator('.play-controls button').evaluateAll(buttons => buttons.every(button => button.disabled)),
    true, 'every Sudoku control is inactive after completion')
  assert.equal(await frame.locator('.board button').evaluateAll(buttons => buttons.every(button => button.disabled)),
    true, 'the completed board is not keyboard-actionable')
  await page.getByRole('button', { name: 'Back to menu' }).click()
  await page.getByRole('heading', { name: 'Sudoku', level: 1 }).waitFor({ timeout: 10_000 })

  // Pack levels come from the server and progress to the next stop.
  await page.goto(origin + '/games/sudoku/packs', { waitUntil: 'networkidle' })
  await page.getByRole('link', { name: 'Open Budgies pack' }).click()
  await page.getByRole('button', { name: 'Follow the trail' }).click()
  await page.locator('.pack-trail [aria-current=step]').getByRole('heading', { name: 'Garden Perch' }).waitFor()
  await page.locator('.pack-trail [aria-current=step]').getByRole('button', { name: /^(Play|Resume|Replay) Garden Perch$/ }).click()
  frame = await runtimeFrame()
  assert.match(await frame.locator('.sudoku-play').innerText(), /Garden Perch/)
  await page.getByRole('button', { name: /Auto solve/ }).click()
  await page.getByRole('heading', { name: 'Puzzle solved!' }).waitFor({ timeout: 15_000 })
  await page.getByRole('button', { name: 'To pack', exact: true }).click()
  await page.locator('.pack-trail [aria-current=step]').getByRole('heading', { name: 'Eucalyptus Grove' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Play Eucalyptus Grove', exact: true }).isEnabled(), true)
  assert.equal(await page.getByRole('button', { name: 'Replay Garden Perch', exact: true }).isEnabled(), true)

  // Personal gameplay settings live in one platform-owned per-game surface.
  // New attempts capture the current values; existing attempts keep theirs.
  const existingHintSave = await readLocalSave(hintLevelId)
  assert.equal(existingHintSave?.playOptions?.hints, true, 'the hint attempt captured its original settings')
  await page.goto(origin + '/games/sudoku/settings', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Game settings' }).waitFor()
  const settingsSwitches = page.locator('.game-settings-row input[role="switch"]')
  assert.equal(await settingsSwitches.count(), 5)
  assert.ok(await settingsSwitches.evaluateAll(inputs => inputs.every(input => input.checked)))
  assert.match(await page.locator('.game-settings-game').innerText(), /Sudoku/)
  const hintsOffResponse = waitForHintsPatch(false)
  await page.getByRole('switch', { name: 'Hints', exact: true }).uncheck()
  await hintsOffResponse
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Game settings' }).waitFor()
  assert.equal(await page.getByRole('switch', { name: 'Hints', exact: true }).isChecked(), false,
    'game settings persist and reload')
  await page.goto(origin + '/games/sudoku', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor()
  assert.equal(await page.locator('.quick-play-option-switch').count(), 0,
    'Quick Play no longer carries personal gameplay switches')
  const continueRows = page.getByRole('region', { name: 'Continue' }).getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'Resume', exact: true }) })
    .filter({ hasText: 'Sudoku' })
  assert.ok(await continueRows.count() > 0, 'an unfinished earlier attempt is available to resume')
  await continueRows.first().getByRole('button', { name: 'Resume' }).click()
  frame = await runtimeFrame()
  assert.equal(await frame.locator('.cds-hint-trigger').count(), 1,
    'an existing attempt keeps the settings it captured')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor()
  frame = await startQuickPlay()
  assert.equal(await frame.locator('.cds-hint-trigger').count(), 0,
    'a new attempt captures the current disabled Hints setting')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor()
  await page.goto(origin + '/games/sudoku/seed', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Seed code').fill(hintCode)
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  assert.equal(await frame.locator('.cds-hint-trigger').count(), 0,
    'Play Seed uses the receiving player settings, not the sender options in the code')
  // A failed package preparation is bounded, explains itself and can be retried.
  // Go offline before removing the package cache so the still-mounted game
  // runtime cannot repopulate it while the test prepares the failure.
  const retryCode = formatSeedCode({
    game: 'sudoku', version: quickPlayVersion, seed: 'retry-' + randomUUID(),
    board: { difficulty: 'Medium' }, options: {},
  })
  await context.setOffline(true)
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-offline'))
  await page.evaluate(async () => {
    for (const name of await caches.keys()) if (name.startsWith('aviarium-game-sudoku-')) await caches.delete(name)
  })
  await page.goto(origin + '/games/sudoku/seed', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Play a seed' }).waitFor()
  await page.getByLabel('Seed code').fill(retryCode)
  await page.getByText('The game could not prepare this puzzle.').waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Try again' }).waitFor()
  await context.setOffline(false)
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-offline'))
  await page.getByRole('button', { name: 'Try again' }).click()
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  const retryHandle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
    { state: 'attached', timeout: 30_000 })
  const retryFrame = await retryHandle.contentFrame()
  assert.ok(retryFrame)
  await retryFrame.locator('.sudoku-play').waitFor({ timeout: 30_000 })

  // A hint is game-owned attempt state. Open/dismissed panel, revealed/viewed
  // stages, usage and remaining cooldown survive a full app close and offline
  // reopening, without charging or resetting anything.
  await page.goto(origin + '/games/sudoku/settings', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Game settings' }).waitFor()
  const hintsOnResponse = waitForHintsPatch(true)
  await page.getByRole('switch', { name: 'Hints', exact: true }).check()
  await hintsOnResponse
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Game settings' }).waitFor()
  assert.equal(await page.getByRole('switch', { name: 'Hints', exact: true }).isChecked(), true)
  await page.goto(origin + '/games/sudoku/seed', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Seed code').fill(persistCode)
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  const persistTrigger = frame.locator('.cds-hint-trigger')
  await persistTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  assert.equal((await page.locator('.cds-hint-nav .visually-hidden').textContent())?.trim(), 'Hint, step 1 of 3')
  const persistNext = page.locator('.cds-hint-next')
  await waitForHintReady(persistNext, 'persisted stage one cooldown')
  await persistNext.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  const stageTwoSave = await waitForSaveFor(persistLevelId, save =>
    save.hintsUsed === 2 && save.hintState?.stage === 2 && save.hintState?.revealed === 2, 'persist stage two save')
  assert.equal(stageTwoSave.hintState?.open, true)
  assert.ok(stageTwoSave.hintState?.originEntries instanceof Array)
  const persistCooldown = stageTwoSave.hintCooldownUntil
  const stageTwoRemaining = cooldownRemaining(stageTwoSave)
  await page.locator('.cds-hint-previous').click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('1 of 3'))
  const openHintSave = await waitForSaveFor(persistLevelId, save =>
    save.hintState?.stage === 1 && save.hintState?.revealed === 2 && save.hintState?.open === true, 'persisted open hint save')
  assert.equal(openHintSave.hintsUsed, 2)
  assert.equal(openHintSave.hintCooldownUntil, persistCooldown, 'viewing a stage does not reset the cooldown')
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))

  async function reopenPersistedAttempt() {
    await context.setOffline(true)
    page = await context.newPage()
    watchPage(page)
    await page.goto(origin + '/games/sudoku', { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'Sudoku', level: 1 }).waitFor({ timeout: 20_000 })
    const row = page.getByRole('region', { name: 'Continue' }).getByRole('listitem')
      .filter({ has: page.getByRole('button', { name: 'Resume', exact: true }) })
      .filter({ hasText: 'Sudoku' }).first()
    await row.getByRole('button', { name: 'Resume' }).click()
    frame = await runtimeFrame()
  }

  await page.close()
  await reopenPersistedAttempt()
  await page.locator('.cds-hint-panel').waitFor()
  assert.equal((await page.locator('.cds-hint-nav .visually-hidden').textContent())?.trim(), 'Hint, step 1 of 3',
    'the open panel and viewed stage are restored')
  const reopenedSave = await waitForSaveFor(persistLevelId, save =>
    save.hintState?.stage === 1 && save.hintState?.revealed === 2 && save.hintState?.open === true, 'reopened hint save')
  assert.equal(reopenedSave.hintsUsed, 2)
  // The platform freezes the cooldown while the app is gone, so the wall-clock
  // deadline may move; the remaining time must not reset to a full stage.
  const reopenedRemaining = cooldownRemaining(reopenedSave)
  assert.ok(reopenedRemaining <= stageTwoRemaining + 500, 'reopening does not reset the cooldown')
  await page.locator('.cds-hint-next').click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.ok(await frame.locator('.cell.hinted').count() > 0,
    'a previously unlocked location stage is immediately available after restart')
  const revisitedSave = await waitForSaveFor(persistLevelId, save => save.hintState?.stage === 2, 'revisited hint save')
  assert.equal(revisitedSave.hintsUsed, 2, 'revisiting the unlocked stage does not spend another hint')
  assert.ok(cooldownRemaining(revisitedSave) <= reopenedRemaining + 500,
    'revisiting does not restart the cooldown')

  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  const dismissedSave = await waitForSaveFor(persistLevelId, save => save.hintState?.open === false, 'dismissed hint save')
  assert.equal(dismissedSave.hintState?.stage, 2)
  assert.equal(dismissedSave.hintsUsed, 2)
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await page.close()
  await reopenPersistedAttempt()
  assert.equal(await page.locator('.cds-hint-panel').count(), 0, 'a dismissed panel stays dismissed after restart')
  await frame.locator('.cds-hint-trigger').click()
  await page.locator('.cds-hint-panel').waitFor()
  assert.equal((await page.locator('.cds-hint-nav .visually-hidden').textContent())?.trim(), 'Hint, step 2 of 3',
    'reopening restores the previously viewed stage')
  assert.equal(await frame.locator('.cell.hinted').count() > 0, true,
    'reopening restores the unlocked stage highlighting')
  const afterReopenSave = await waitForSaveFor(persistLevelId, save => save.hintState?.open === true, 'reopened dismissed hint save')
  assert.equal(afterReopenSave.hintsUsed, 2, 'reopening a dismissed hint does not spend another hint')
  assert.ok(cooldownRemaining(afterReopenSave) <= reopenedRemaining + 500,
    'reopening a dismissed hint does not restart the cooldown')
  await context.setOffline(false)
  assert.deepEqual(errors, [])
  console.log('Passed Sudoku runtime worker generation, controls, pause-aware hints, seed review, settings, retry, result and packs.')
} finally {
  await browser?.close()
  if (app.exitCode === null && app.signalCode === null) {
    const exited = once(app, 'exit')
    app.kill('SIGTERM')
    await exited
  }
  await db?.end()
}
