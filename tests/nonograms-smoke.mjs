import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import { chromium } from 'playwright'
import { formatSeedCode } from '../dist/packages/game-sdk/src/seed-code.js'
import { quickNonogram } from '../dist/packages/nonograms/src/contracts.js'

const database = process.env.AVIARIUM_NONOGRAMS_TEST_DATABASE_URL
if (!database) throw new Error('Set AVIARIUM_NONOGRAMS_TEST_DATABASE_URL.')
const port = process.env.AVIARIUM_NONOGRAMS_TEST_PORT || '4401'
const origin = 'http://127.0.0.1:' + port
const app = spawn(process.execPath, ['dist/apps/server/src/app.js'], {
  env: {
    ...process.env, DATABASE_URL: database, HOST: '127.0.0.1', PORT: port, PUBLIC_ORIGIN: origin,
    TEST_ENVIRONMENT: 'true', LOGIN_ENABLED: 'false', TZ: 'UTC',
  },
  stdio: 'inherit',
})
const digest = value => createHash('sha256').update(value).digest('hex')

// ---------------------------------------------------------------------------
// Deterministic fixtures (historical code payloads mirror the domain fixtures).
// ---------------------------------------------------------------------------
const V1_CLASSIC = {
  code: 'AVS1.eyJnYW1lIjoibm9ub2dyYW1zIiwidmVyc2lvbiI6MSwic2VlZCI6IjExMTExMTExLTExMTEtNDExMS04MTExLTExMTExMTExMTExMSIsImJvYXJkIjp7ImRpZmZpY3VsdHkiOiJFYXN5Iiwic2l6ZSI6NSwidmFyaWF0aW9uIjoiY2xhc3NpYyJ9LCJvcHRpb25zIjp7Im5vbm9ncmFtSGludHMiOnRydWUsIm5vbm9ncmFtVGltZXIiOnRydWV9fQ',
  id: 'nonograms-quick-03c320aa59fc2c59ee6b2381b8e34473',
  title: 'Random puzzle', difficulty: 'Easy', generatorVersion: 1, color: false,
  content: {
    rows: [[1, 1, 1], [5], [1, 1], [1], [3, 1]],
    columns: [[3, 1], [1, 2], [2, 1], [1], [3, 1]],
  },
}
const V1_COLOR = {
  code: 'AVS1.eyJnYW1lIjoibm9ub2dyYW1zIiwidmVyc2lvbiI6MSwic2VlZCI6IjMzMzMzMzMzLTMzMzMtNDMzMy04MzMzLTMzMzMzMzMzMzMzMyIsImJvYXJkIjp7ImRpZmZpY3VsdHkiOiJFYXN5Iiwic2l6ZSI6NSwidmFyaWF0aW9uIjoiY29sb3IifSwib3B0aW9ucyI6eyJub25vZ3JhbUhpbnRzIjp0cnVlLCJub25vZ3JhbVRpbWVyIjp0cnVlfX0',
  id: 'nonograms-quick-e027970cd25b23746c67ff5ac4ef9548',
  title: 'Color', difficulty: 'Easy', generatorVersion: 1, color: true,
  content: {
    colors: ['blue', 'orange'],
    rows: [
      [], [],
      [{ length: 2, color: 'blue' }],
      [{ length: 1, color: 'orange' }],
      [{ length: 2, color: 'orange' }, { length: 1, color: 'orange' }],
    ],
    columns: [
      [{ length: 1, color: 'blue' }, { length: 1, color: 'orange' }],
      [{ length: 1, color: 'blue' }, { length: 1, color: 'orange' }],
      [], [],
      [{ length: 2, color: 'orange' }],
    ],
  },
}
const V2_EASY = {
  code: 'AVS1.eyJnYW1lIjoibm9ub2dyYW1zIiwidmVyc2lvbiI6Miwic2VlZCI6IjIyMjIyMjIyLTIyMjItNDIyMi04MjIyLTIyMjIyMjIyMjIyMiIsImJvYXJkIjp7ImRpZmZpY3VsdHkiOiJFYXN5In0sIm9wdGlvbnMiOnsibm9ub2dyYW1IaW50cyI6dHJ1ZSwibm9ub2dyYW1UaW1lciI6dHJ1ZX19',
  id: 'nonograms-quick-0bb95c3c6d50a6c47cdecdce6242a30f',
  title: 'Classic', difficulty: 'Easy', generatorVersion: 2, color: false,
  content: {
    rows: [[5], [1, 1], [2, 1], [1, 2], [1, 3]],
    columns: [[1, 2], [3], [1, 3], [1, 2], [3, 1]],
  },
}
const V2_MEDIUM = {
  seed: '44444444-4444-4444-8444-444444444444', difficulty: 'Medium',
  id: 'nonograms-quick-e1551f64f1cd4c10be27bc19b95c064e',
}
const V1_HARD = {
  seed: '77777777-7777-4777-8777-777777777777', size: 5, difficulty: 'Hard',
  id: 'nonograms-quick-354ab5d42746f4bf05240f63b0bee4f7',
}
const codes = {
  persist: formatSeedCode({ game: 'nonograms', version: 2, seed: V2_MEDIUM.seed,
    board: { difficulty: V2_MEDIUM.difficulty }, options: { nonogramHints: true, nonogramTimer: true } }),
  history: formatSeedCode({ game: 'nonograms', version: 1, seed: V1_HARD.seed,
    board: { size: V1_HARD.size, difficulty: V1_HARD.difficulty, variation: 'classic' },
    options: { nonogramHints: true, nonogramTimer: true } }),
}
const freshSeed = () => randomUUID()
async function freshFixture(difficulty = 'Easy') {
  return knownFixture(freshSeed(), difficulty)
}
async function knownFixture(seed, difficulty = 'Easy') {
  const level = await quickNonogram({ seed, difficulty, version: 2 })
  assert.ok(level, 'the test seed generates a Nonogram')
  const code = formatSeedCode({ game: 'nonograms', version: 2, seed, board: { difficulty },
    options: { nonogramHints: true, nonogramTimer: true } })
  return { seed, difficulty, id: level.id, content: level.content, code }
}

// Test-only built-in packs in the disposable database. Built-in/generated
// puzzles are all line-deduction solvable, so the `none` and `conflict`
// ephemeral hints and the `hints:false`, `hideClueConflicts` and `timeTrial`
// pack rules need a fixture that reaches those states.
const fixturePacks = [
  {
    id: 'smoke-nono-hintless', title: 'Smoke Hintless', chapterId: 'hintless', chapterTitle: 'Hintless',
    levelId: 'smoke-hintless', levelTitle: 'One Line', rules: { inOrder: false, hints: false },
    content: { rows: [[5], [0], [0], [0], [0]], columns: [[1], [1], [1], [1], [1]] },
  },
  {
    id: 'smoke-nono-nohint', title: 'Smoke No-hint', chapterId: 'nohint', chapterTitle: 'No hint',
    levelId: 'smoke-nohint', levelTitle: 'Permutation', rules: { inOrder: false },
    content: { rows: [[1], [1], [1], [1], [1]], columns: [[1], [1], [1], [1], [1]] },
  },
  {
    id: 'smoke-nono-rules', title: 'Smoke Rules', chapterId: 'rules', chapterTitle: 'Rules',
    levelId: 'smoke-rules', levelTitle: 'One Line',
    rules: { inOrder: false, hideClueConflicts: true, timeTrial: true },
    content: { rows: [[5], [0], [0], [0], [0]], columns: [[1], [1], [1], [1], [1]] },
  },
]
function fixtureDocument(pack) {
  return {
    format: 2, game: 'nonograms', title: pack.title, description: 'Test-only fixture pack.',
    chapters: [{
      id: pack.chapterId, title: pack.chapterTitle, description: '', theme: 'default', rules: pack.rules,
      puzzles: [{
        levelId: pack.levelId, title: pack.levelTitle, levelRevision: 1, ruleset: 1, content: pack.content,
      }],
    }],
  }
}

let browser
let db
try {
  for (let attempt = 0; ; attempt++) {
    if ((await fetch(origin + '/health/ready').catch(() => undefined))?.ok) break
    if (app.exitCode !== null || app.signalCode !== null || attempt >= 60)
      throw new Error('The Nonograms test server did not start.')
    await delay(200)
  }

  db = new pg.Client({ connectionString: database })
  await db.connect()
  const token = randomUUID()
  let user
  for (let attempt = 0; ; attempt += 1) {
    try {
      ({ rows: [user] } = await db.query(
        "INSERT INTO users(issuer,subject,name,role) VALUES ('aviarium:test',$1,'Nonogram Tester','user') RETURNING id",
        [token]))
      break
    } catch (error) {
      if (error?.code !== '42P01' || attempt >= 40) throw error
      await delay(200)
    }
  }
  await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
    [digest(token), user.id])
  const flatToken = randomUUID()
  let flatUser
  ({ rows: [flatUser] } = await db.query(
    "INSERT INTO users(issuer,subject,name,role) VALUES ('aviarium:test',$1,'Flat Pref Player','user') RETURNING id",
    [flatToken]))
  await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
    [digest(flatToken), flatUser.id])

  for (const pack of fixturePacks) {
    const data = fixtureDocument(pack)
    await db.query('DELETE FROM pack_revisions WHERE pack_id=$1', [pack.id])
    await db.query('DELETE FROM packs WHERE id=$1', [pack.id])
    await db.query("INSERT INTO packs(id,owner_id,draft,published_revision,game_id,visible) VALUES($1,$2,$3,1,'nonograms',true)",
      [pack.id, user.id, data])
    await db.query('INSERT INTO pack_revisions(pack_id,revision,data) VALUES($1,1,$2)', [pack.id, data])
    await db.query('DELETE FROM published_levels WHERE id=$1', [pack.levelId])
    await db.query(`INSERT INTO published_levels(id,revision,ruleset,title,grid,difficulty,source,author_id,
      validation,catalog_visible,pack,game_id,content)
      VALUES($1,1,1,$2,NULL,NULL,'Creator',$3,'unique',false,$4,'nonograms',$5)`,
    [pack.levelId, pack.levelTitle, user.id,
      JSON.stringify({ id: pack.id, revision: 1, stop: 1, chapter: pack.chapterId }),
      JSON.stringify(pack.content)])
  }

  const persistLevel = await quickNonogram({ seed: V2_MEDIUM.seed, difficulty: V2_MEDIUM.difficulty, version: 2 })
  assert.ok(persistLevel && persistLevel.id === V2_MEDIUM.id, 'the persistence fixture is stable')
  const historyLevel = await quickNonogram({
    seed: V1_HARD.seed, size: V1_HARD.size, difficulty: V1_HARD.difficulty, variation: 'classic', version: 1,
  })
  assert.ok(historyLevel && historyLevel.id === V1_HARD.id, 'the historical fixture is stable')

  browser = await chromium.launch({ executablePath: process.env.AVIARIUM_CHROMIUM })
  const context = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 393, height: 852 },
    isMobile: true, hasTouch: true })
  await context.addCookies([{ name: 'aviarium-test', value: token, url: origin }])
  let page = await context.newPage()
  const errors = []
  const quickPlayRequests = []
  const preferencePatches = []
  function watchPage(target) {
    target.on('pageerror', error => errors.push(error.message))
    target.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/games/nonograms/quick-play')
        quickPlayRequests.push(request.url())
      if (request.method() === 'PATCH' && request.url().endsWith('/api/preferences'))
        preferencePatches.push(request.postData() ?? '')
    })
  }
  watchPage(page)

  // The Library card image has a distinct tinted backdrop at 1 and 2 columns
  // in light mode (the old cream tint matched the card background).
  await page.emulateMedia({ colorScheme: 'light' })
  for (const width of [393, 760]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(origin + '/', { waitUntil: 'domcontentloaded' })
    const nonogramCard = page.locator('.game-card').filter({
      has: page.getByRole('heading', { name: 'Nonograms', exact: true }),
    })
    await nonogramCard.waitFor({ timeout: 20_000 })
    const colors = await nonogramCard.evaluate(element => {
      const image = element.querySelector('.game-card-image')
      return { card: getComputedStyle(element).backgroundColor, image: getComputedStyle(image).backgroundColor }
    })
    assert.equal(colors.image, 'rgb(216, 230, 239)',
      `the Nonogram library card keeps a tinted backdrop at ${width}px`)
    assert.notEqual(colors.image, colors.card, 'the card image backdrop differs from the card body')
  }
  await page.emulateMedia({ colorScheme: null })
  await page.setViewportSize({ width: 393, height: 852 })

  // -------------------------------------------------------------------------
  // Shared helpers.
  // -------------------------------------------------------------------------
  async function runtimeFrame(exclude) {
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline) {
      const handles = await page.locator('.cartridge-stage iframe.cartridge-frame').elementHandles().catch(() => [])
      for (const handle of handles) {
        const frame = await handle.contentFrame().catch(() => null)
        if (!frame || frame === exclude || frame.isDetached()) continue
        try {
          await frame.locator('.nonogram-play').waitFor({ timeout: 800 })
          return frame
        } catch { /* The frame is still preparing. */ }
      }
      await delay(100)
    }
    throw new Error('The Nonograms runtime frame is unavailable.')
  }
  async function goMenu() {
    await page.goto(origin + '/games/nonograms', { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 20_000 })
  }
  async function choose(label, option) {
    await page.getByRole('combobox', { name: label, exact: true }).click()
    await page.getByRole('option', { name: option, exact: true }).click()
    await page.waitForTimeout(120)
  }
  async function comboboxLabels() {
    return page.getByRole('combobox').evaluateAll(elements =>
      elements.map(element => element.closest('label')?.querySelector('span')?.textContent?.trim() ?? ''))
  }
  async function comboboxValue(label) {
    const box = page.getByRole('combobox', { name: label, exact: true })
    return (await box.innerText()).trim()
  }
  async function setShowBeta(value) {
    await page.getByRole('button', { name: 'Account menu' }).first().click()
    await page.getByRole('button', { name: 'Account settings', exact: true }).click()
    const toggle = page.getByRole('switch', { name: 'Show beta games' })
    await toggle.waitFor()
    if ((await toggle.isChecked()) !== value) {
      const patched = page.waitForResponse(response => response.url().endsWith('/api/preferences') &&
        response.request().method() === 'PATCH')
      await toggle.setChecked(value)
      await patched
      await page.waitForTimeout(250)
    }
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await page.waitForTimeout(250)
  }
  async function startQuickPlay({ variation, difficulty, size } = {}) {
    await goMenu()
    if (variation) {
      const box = page.getByRole('combobox', { name: 'Variation', exact: true })
      if (await box.count() && (await box.innerText()).trim() !== variation) await choose('Variation', variation)
    }
    if (difficulty) {
      const box = page.getByRole('combobox', { name: 'Difficulty', exact: true })
      if ((await box.innerText()).trim() !== difficulty) await choose('Difficulty', difficulty)
    }
    if (size) {
      const box = page.getByRole('combobox', { name: 'Grid size', exact: true })
      await box.waitFor()
      if ((await box.innerText()).trim() !== String(size)) await choose('Grid size', String(size))
    }
    await page.getByRole('button', { name: 'Start puzzle', exact: true }).click()
    return runtimeFrame()
  }
  async function seedStart(code) {
    await page.goto(origin + '/games/nonograms/seed', { waitUntil: 'domcontentloaded' })
    await page.getByLabel('Seed code').waitFor()
    await page.getByLabel('Seed code').fill(code)
    await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Start puzzle' }).click()
    return runtimeFrame()
  }
  async function openPack(packTitle, levelTitle) {
    await page.goto(origin + '/games/nonograms/packs', { waitUntil: 'domcontentloaded' })
    const link = page.getByRole('link', { name: 'Open ' + packTitle + ' pack' })
    await link.waitFor({ timeout: 20_000 })
    await link.click()
    await page.getByRole('button', { name: 'Follow the trail' }).click()
    const play = page.locator('.pack-trail [aria-current=step]')
      .getByRole('button', { name: new RegExp('^(Play|Resume|Replay) ' + levelTitle + '$') })
    await play.waitFor({ timeout: 20_000 })
    await play.click()
    return runtimeFrame()
  }
  async function backToMenu() {
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 20_000 })
  }
  async function confirmReset() {
    await page.getByRole('button', { name: 'Reset', exact: true }).tap()
    await page.locator('.platform-modal').waitFor({ timeout: 5000 })
    await page.locator('.platform-modal').getByRole('button', { name: 'Reset', exact: true }).click()
    await page.locator('.platform-modal').waitFor({ state: 'detached', timeout: 5000 })
  }
  // The platform hint panel covers the gameplay top bar while it is open, so
  // pause through the platform's visibility lifecycle (auto-pause on a hidden
  // document). The host hides the panel while paused and remounts it on resume.
  async function pauseGame() {
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.getByRole('heading', { name: 'Game paused' }).waitFor({ timeout: 5000 })
  }
  async function resumeGame() {
    await page.evaluate(() => { delete document.hidden })
    await page.getByRole('button', { name: 'Resume game' }).tap()
    await page.locator('.cartridge-pause').waitFor({ state: 'detached', timeout: 5000 })
  }
  async function readLocalSessions() {
    return page.evaluate(async () => {
      const request = indexedDB.open('aviarium')
      const database = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        const rows = await new Promise((resolve, reject) => {
          const read = database.transaction('sessions', 'readonly').objectStore('sessions').getAll()
          read.onsuccess = () => resolve(read.result)
          read.onerror = () => reject(read.error)
        })
        return rows
      } catch {
        return []
      } finally {
        database.close()
      }
    })
  }
  async function readLocalSession(levelId) {
    const rows = await readLocalSessions()
    return rows.filter(row => row.data?.game === 'nonograms' && row.data?.level === levelId)
      .sort((left, right) => (right.updated ?? 0) - (left.updated ?? 0))[0]
  }
  async function readLocalSave(levelId) {
    return (await readLocalSession(levelId))?.data
  }
  async function readLocalLevels() {
    return page.evaluate(async () => {
      const request = indexedDB.open('aviarium')
      const database = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        const rows = await new Promise((resolve, reject) => {
          const read = database.transaction('levels', 'readonly').objectStore('levels').getAll()
          read.onsuccess = () => resolve(read.result)
          read.onerror = () => reject(read.error)
        })
        return rows
      } catch {
        return []
      } finally {
        database.close()
      }
    })
  }
  async function waitForLevel(predicate, label) {
    const deadline = Date.now() + 25_000
    while (Date.now() < deadline) {
      const levels = await readLocalLevels()
      const found = levels.find(item => predicate(item.level))
      if (found) return found.level
      await delay(100)
    }
    throw new Error('Timed out waiting for ' + label)
  }
  async function waitForSave(levelId, predicate, label) {
    const deadline = Date.now() + 25_000
    while (Date.now() < deadline) {
      const row = await readLocalSession(levelId)
      if (row?.data && predicate(row.data, row)) return row
      await delay(100)
    }
    throw new Error('Timed out waiting for ' + label)
  }
  async function waitForNewSession(previousIds, predicate, label) {
    const deadline = Date.now() + 25_000
    while (Date.now() < deadline) {
      const rows = (await readLocalSessions()).filter(row => row.data?.game === 'nonograms' &&
        !previousIds.has(row.id))
      const row = rows.find(item => predicate(item.data, item))
      if (row) return row
      await delay(100)
    }
    throw new Error('Timed out waiting for ' + label)
  }
  async function waitForHintReady(locator, label) {
    const deadline = Date.now() + 25_000
    while (Date.now() < deadline) {
      if (await locator.getAttribute('aria-disabled') !== 'true') return
      await delay(150)
    }
    throw new Error('Timed out waiting for ' + label)
  }
  function cooldownRemaining(save, now = Date.now()) {
    return save.hintCooldownPausedAt !== undefined
      ? Math.max(0, (save.hintCooldownUntil ?? 0) - save.hintCooldownPausedAt)
      : Math.max(0, (save.hintCooldownUntil ?? 0) - now)
  }
  async function waitForCooldownExpiry(save) {
    const remaining = cooldownRemaining(save)
    if (remaining > 0) await page.waitForTimeout(remaining + 300)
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
  // The host panel focuses itself on open/resume; after an ordinary dismissal
  // the host returns focus to the gameplay iframe and the runtime focuses Hint.
  async function waitForPanelFocus() {
    await page.waitForFunction(() => Boolean(document.activeElement?.closest('.cds-hint-panel')))
  }
  async function waitForTriggerFocus(frame) {
    await page.waitForFunction(() => document.activeElement?.tagName === 'IFRAME')
    await frame.waitForFunction(() => document.activeElement?.classList.contains('cds-hint-trigger'))
  }
  function assertSameBox(before, after, label) {
    for (const key of ['x', 'y', 'width', 'height'])
      assert.ok(Math.abs(before[key] - after[key]) < 0.6,
        label + ': ' + key + ' changed (' + JSON.stringify(before) + ' -> ' + JSON.stringify(after) + ')')
  }
  async function gameFitsInFrame(frame, label, selector = '.nonogram-board') {
    await frame.evaluate(() => new Promise(resolve => setTimeout(resolve, 160)))
    const bounds = await frame.evaluate(boardSelector => {
      const controls = document.querySelector('.play-controls')?.getBoundingClientRect()
      const board = document.querySelector(boardSelector)?.getBoundingClientRect()
      return {
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
        viewportWidth: innerWidth, viewportHeight: innerHeight,
        controlsBottom: controls?.bottom ?? Infinity, boardBottom: board?.bottom ?? Infinity,
        boardWidth: board?.width ?? 0, boardHeight: board?.height ?? 0,
      }
    }, selector)
    assert.ok(bounds.scrollWidth <= bounds.viewportWidth, label + ': no horizontal scrolling')
    assert.ok(bounds.scrollHeight <= bounds.viewportHeight, label + ': no vertical scrolling')
    assert.ok(bounds.controlsBottom <= bounds.viewportHeight, label + ': controls stay inside the viewport')
    assert.ok(bounds.boardBottom <= bounds.viewportHeight, label + ': board stays inside the viewport')
    assert.ok(bounds.boardWidth > 60 && bounds.boardHeight > 60, label + ': board remains usable')
  }
  async function pendingPreferenceKeys() {
    return page.evaluate(async () => {
      const request = indexedDB.open('aviarium')
      const database = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        return await new Promise((resolve, reject) => {
          const read = database.transaction('prefs', 'readonly').objectStore('prefs').getAll()
          read.onsuccess = () => resolve(read.result.flatMap(row => Object.keys(row.pending ?? {})))
          read.onerror = () => reject(read.error)
        })
      } finally {
        database.close()
      }
    })
  }
  async function headerTime(frame) {
    return ((await frame.locator('.cds-gameplay-header-time').textContent()) ?? '').replace(/\s+/g, ' ').trim()
  }
  async function frameClues(frame) {
    return {
      rows: await frame.locator('.nonogram-row-clue').evaluateAll(elements =>
        elements.map(element => element.innerText.replace(/\s+/g, ' ').trim())),
      columns: await frame.locator('.nonogram-column-clues > div').evaluateAll(elements =>
        elements.map(element => element.innerText.replace(/\s+/g, ' ').trim())),
    }
  }
  async function openShareModal() {
    await page.getByRole('button', { name: 'Share', exact: true }).tap()
    await page.locator('.platform-modal').waitFor({ timeout: 5000 })
    await page.waitForFunction(() => document.activeElement?.closest('.platform-modal'))
    const code = (await page.locator('.cartridge-share-code').innerText()).trim()
    return code
  }
  async function closeShareModal() {
    await page.keyboard.press('Escape')
    await page.locator('.platform-modal').waitFor({ state: 'detached', timeout: 5000 })
    await page.waitForFunction(() => document.activeElement?.tagName === 'IFRAME')
  }
  async function readResult() {
    await page.getByRole('heading', { name: 'Puzzle solved!' }).waitFor({ timeout: 15_000 })
    await page.locator('.result-sheet-details[data-open="true"]').waitFor({ timeout: 12_000 })
    const overlay = page.locator('.result-sheet-overlay')
    return {
      overlay,
      text: await overlay.innerText(),
      metrics: await overlay.locator('.result-metrics > div').evaluateAll(rows => rows.map(row => ({
        label: row.querySelector('dt')?.textContent?.trim(),
        value: row.querySelector('dd')?.textContent?.trim(),
      }))),
    }
  }
  async function api(path, { method = 'GET', body, headers = {}, expected = 200 } = {}) {
    const response = await fetch(origin + path, {
      method,
      headers: { Origin: origin, Cookie: 'aviarium-test=' + token, ...headers,
        ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const value = await response.json()
    assert.equal(response.status, expected, path + ' returned ' + JSON.stringify(value))
    return value
  }
  async function waitForBoardRow(key, predicate, label) {
    const deadline = Date.now() + 20_000
    let board
    while (Date.now() < deadline) {
      board = await api('/api/leaderboards/games/nonograms/boards/' + encodeURIComponent(key))
      const row = board.top?.find(item => item.you)
      if (row && predicate(row, board)) return { row, board }
      await delay(250)
    }
    throw new Error('Timed out waiting for leaderboard ' + key + ' (' + label + '): ' + JSON.stringify(board))
  }
  // The panel lives in the host document now, so swipes target the page locator.
  function swipeHint(panel, direction) {
    return (async () => {
      await panel.dispatchEvent('pointerdown', { clientX: direction > 0 ? 150 : 250, clientY: 100,
        pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 })
      await panel.dispatchEvent('pointerup', { clientX: direction > 0 ? 230 : 170, clientY: 100,
        pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 })
      await delay(300)
    })()
  }

  // -------------------------------------------------------------------------
  // 1. Quick Play: beta and conditional fields, worker generation, save keys.
  // -------------------------------------------------------------------------
  console.info('Nonograms smoke: Quick Play beta and conditional fields')
  await goMenu()
  await setShowBeta(true)
  await page.evaluate(id => {
    localStorage.setItem('aviarium:nonograms-variation:' + id, 'color')
    localStorage.setItem('aviarium:nonograms-difficulty:' + id, 'Extreme')
    localStorage.setItem('aviarium:nonograms-size:' + id, '5')
  }, user.id)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor()
  // The legacy saved Color + Extreme combination resolves to Color + Hard (the
  // nearest valid lower difficulty) and Grid size is shown for Color.
  await page.getByRole('combobox', { name: 'Variation', exact: true }).waitFor()
  assert.equal(await comboboxValue('Variation'), 'Color')
  assert.equal(await comboboxValue('Difficulty'), 'Hard')
  assert.equal(await comboboxValue('Grid size'), '5')
  assert.deepEqual(await comboboxLabels(), ['Variation', 'Difficulty', 'Grid size'])
  await page.getByRole('combobox', { name: 'Variation' }).click()
  assert.deepEqual((await page.getByRole('option').allInnerTexts()).map(text => text.trim()), ['Classic', 'Color'])
  await page.getByRole('option', { name: 'Classic', exact: true }).click()
  await page.waitForTimeout(200)
  // Classic hides the grid-size control entirely (difficulty owns the size).
  assert.deepEqual(await comboboxLabels(), ['Variation', 'Difficulty'])
  assert.equal(await comboboxValue('Variation'), 'Classic')
  assert.equal(await comboboxValue('Difficulty'), 'Hard')
  await page.getByRole('combobox', { name: 'Difficulty' }).click()
  assert.deepEqual((await page.getByRole('option').allInnerTexts()).map(text => text.trim()),
    ['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'])
  await page.getByRole('option', { name: 'Hard', exact: true }).click()
  await page.waitForTimeout(150)
  // Choose a deterministic Color configuration: Easy, 5x5.
  await choose('Variation', 'Color')
  assert.deepEqual(await comboboxLabels(), ['Variation', 'Difficulty', 'Grid size'])
  await choose('Difficulty', 'Easy')
  await choose('Grid size', '5')
  const keysBeforeColor = (await readLocalLevels()).map(item => item.key)
  let frame = await startQuickPlay({ variation: 'Color', difficulty: 'Easy', size: 5 })
  assert.match(await frame.locator('.nonogram-play').getAttribute('class'), /cds-gameplay-page/)
  assert.equal(await frame.locator('.cds-gameplay-header h1').innerText(), 'Nonograms')
  assert.equal(await frame.locator('.cds-gameplay-header-subtitle').innerText(), 'Quick Play · Easy · 5 × 5 · 2 colors')
  assert.equal(await frame.locator('.nonogram-board').getAttribute('data-color'), 'true')
  assert.equal(await frame.locator('.nonogram-cell').count(), 25)
  assert.equal(await frame.locator('.nonogram-palette .nonogram-color').count(), 2)
  assert.equal(await frame.locator('.nonogram-palette .nonogram-blank-choice').count(), 1)
  assert.equal(await frame.locator('.nonogram-play').getAttribute('data-color-board'), 'true')
  const colorLevel = await waitForLevel(level => !keysBeforeColor.includes(level.id + ':' + level.revision) &&
    level.generatorVersion === 1 && level.title === 'Color', 'generated Color level')
  assert.deepEqual(colorLevel.content.colors, ['blue', 'orange'])
  assert.equal(colorLevel.content.rows.length, 5)
  assert.equal(colorLevel.difficulty, 'Easy')
  assert.equal(quickPlayRequests.length, 0, 'Color Quick Play generates in the runtime worker, not the server')

  // Auto Solve opens the shared result sheet, records the Color leaderboard and
  // offers New game, which generates a fresh v1 Color board.
  const colorBoardBox = await pageElementBox(frame.locator('.nonogram-board'))
  const colorControlsBox = await pageElementBox(frame.locator('.play-controls'))
  await page.getByRole('button', { name: /Auto solve/ }).click()
  let result = await readResult()
  assert.equal(await result.overlay.count(), 1)
  assert.match(result.text, /Puzzle solved!/)
  assert.deepEqual(result.metrics, [{ label: 'Hints used', value: '0' }])
  await page.locator('.result-leaderboard').waitFor({ timeout: 10_000 })
  assertSameBox(colorBoardBox, await pageElementBox(frame.locator('.nonogram-board')), 'completed Color board')
  assertSameBox(colorControlsBox, await pageElementBox(frame.locator('.play-controls')), 'completed Color controls')
  assert.equal(await frame.locator('.nonogram-cell').evaluateAll(buttons => buttons.every(button => button.disabled)), true,
    'every completed cell is inactive')
  assert.equal(await frame.locator('.play-controls button').evaluateAll(buttons => buttons.every(button => button.disabled)),
    true, 'every completed control is inactive')
  const colorSave = (await waitForSave(colorLevel.id, save => save.completed, 'completed Color save')).data
  assert.ok(colorSave.elapsedMs >= 0)
  const colorBoard = await waitForBoardRow('quick:color:5:Easy', row => row.level?.id === colorLevel.id,
    'Color Quick Play leaderboard')
  assert.equal(colorBoard.row.value, colorSave.elapsedMs, 'the Color board records the run time')
  assert.equal(colorBoard.row.seedCode, null, 'Nonogram leaderboard rows carry no seed chip')
  assert.equal(colorBoard.board.board.variation, 'color')
  assert.equal(colorBoard.board.board.size, 5)
  assert.equal(colorBoard.board.board.difficulty, 'Easy')
  const legacyColor = (await db.query(`SELECT id FROM leaderboard_results
    WHERE game_id='nonograms' AND board_key='quick:color:5:Easy' AND status='active'
    ORDER BY recorded_at DESC LIMIT 1`)).rows[0]
  assert.ok(legacyColor)
  await db.query(`UPDATE leaderboard_results
    SET board_meta='{"size":5,"difficulty":"Easy","color":1}'::jsonb WHERE id=$1`, [legacyColor.id])
  await db.query(readFileSync('apps/server/migrations/043-leaderboard-variations.sql', 'utf8'))
  const migratedColor = (await db.query('SELECT board_meta FROM leaderboard_results WHERE id=$1',
    [legacyColor.id])).rows[0].board_meta
  assert.equal(migratedColor.variation, 'color')
  assert.equal(migratedColor.variationLabel, 'Color')
  assert.equal(migratedColor.color, undefined)
  const colorLevelKeys = (await readLocalLevels()).map(item => item.key)
  await page.getByRole('button', { name: 'New game', exact: true }).click()
  frame = await runtimeFrame(frame)
  assert.equal(await frame.locator('.cds-gameplay-header-subtitle').innerText(), 'Quick Play · Easy · 5 × 5 · 2 colors')
  const nextColorLevel = await waitForLevel(level => !colorLevelKeys.includes(level.id + ':' + level.revision) &&
    level.generatorVersion === 1 && level.title === 'Color', 'new Color level')
  assert.equal(nextColorLevel.content.rows.length, 5)
  assert.equal(nextColorLevel.difficulty, 'Easy')
  await backToMenu()

  // Beta off hides Variation, Grid size and Painted Aviary; the remembered
  // hidden Color choice survives and re-enabling beta restores it.
  await page.evaluate(id => {
    localStorage.setItem('aviarium:nonograms-variation:' + id, 'color')
    localStorage.setItem('aviarium:nonograms-difficulty:' + id, 'Hard')
    localStorage.setItem('aviarium:nonograms-size:' + id, '5')
  }, user.id)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor()
  await page.waitForTimeout(900)
  assert.deepEqual(await comboboxLabels(), ['Variation', 'Difficulty', 'Grid size'])
  assert.equal(await comboboxValue('Variation'), 'Color')
  assert.equal(await comboboxValue('Difficulty'), 'Hard')
  assert.equal(await comboboxValue('Grid size'), '5')
  // Toggle Show beta games off: the form updates live and remembers hidden choices.
  await setShowBeta(false)
  await page.waitForFunction(() => !document.querySelector('.game-menu-page')?.innerText.includes('Variation'))
  assert.deepEqual(await comboboxLabels(), ['Difficulty'])
  assert.equal(await comboboxValue('Difficulty'), 'Hard')
  assert.equal((await page.evaluate(id => localStorage.getItem('aviarium:nonograms-variation:' + id), user.id)), 'color',
    'hidden choices are remembered, not overwritten')
  assert.equal((await page.evaluate(id => localStorage.getItem('aviarium:nonograms-size:' + id), user.id)), '5')
  // Re-enabling beta restores the remembered Color + 5 choices.
  await setShowBeta(true)
  await page.waitForFunction(() => document.querySelector('.game-menu-page')?.innerText.includes('Variation'))
  assert.deepEqual(await comboboxLabels(), ['Variation', 'Difficulty', 'Grid size'])
  assert.equal(await comboboxValue('Variation'), 'Color')
  assert.equal(await comboboxValue('Difficulty'), 'Hard')
  assert.equal(await comboboxValue('Grid size'), '5')
  // Beta off again; Painted Aviary is hidden while beta games are off.
  await setShowBeta(false)
  await page.waitForFunction(() => !document.querySelector('.game-menu-page')?.innerText.includes('Variation'))
  await page.goto(origin + '/games/nonograms/packs', { waitUntil: 'domcontentloaded' })
  await page.getByRole('link', { name: 'Open Sulphur-crested Cockatoos pack' }).waitFor()
  assert.equal(await page.getByRole('link', { name: 'Open Painted Aviary pack' }).count(), 0,
    'the beta Color pack is hidden while beta games are off')
  await goMenu()
  assert.equal(await page.getByRole('combobox', { name: 'Variation' }).count(), 0)
  await choose('Difficulty', 'Hard')
  // Size 5 is remembered in the hidden field but must not affect Classic v2 generation.
  const keysBeforeClassic = (await readLocalLevels()).map(item => item.key)
  frame = await startQuickPlay({ difficulty: 'Hard' })
  assert.match(await frame.locator('.nonogram-play').getAttribute('class'), /nonogram-play/)
  assert.equal(await frame.locator('.nonogram-board').getAttribute('data-color'), null)
  const classicHard = await waitForLevel(level => !keysBeforeClassic.includes(level.id + ':' + level.revision) &&
    level.generatorVersion === 2 && level.title === 'Classic', 'generated Classic Hard level')
  assert.equal(classicHard.difficulty, 'Hard')
  assert.ok([10, 15].includes(classicHard.content.rows.length),
    'Classic generation ignores the remembered hidden Grid size 5 (Hard is 10 or 15)')
  assert.match(await frame.locator('.cds-gameplay-header-subtitle').innerText(),
    new RegExp('Quick Play · Hard · ' + classicHard.content.rows.length + ' × ' + classicHard.content.rows.length))
  assert.equal(quickPlayRequests.length, 0, 'Classic Quick Play also generates in the runtime worker')
  // Share opens the platform modal with a reusable v2 Classic code.
  const sharedHardCode = await openShareModal()
  assert.match(sharedHardCode, /^AVS1\./)
  const sharedPayload = JSON.parse(Buffer.from(sharedHardCode.slice(5), 'base64url').toString())
  assert.deepEqual(sharedPayload, {
    game: 'nonograms', version: 2, seed: classicHard.seed,
    board: { difficulty: 'Hard' }, options: { nonogramHints: true, nonogramTimer: true },
  })
  assert.equal(await page.locator('.platform-modal').evaluate(element => element.getAttribute('aria-modal')), 'true')
  assert.equal(await page.evaluate(() => document.querySelector('.cartridge-topbar')?.inert), true,
    'the gameplay top bar is inert behind the share dialog')
  await closeShareModal()
  // A shared Quick Play code replays the exact same level through Play Seed.
  await page.goto(origin + '/games/nonograms/seed', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Seed code').fill(sharedHardCode)
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 30_000 })
  assert.match(await page.locator('.seed-result').innerText(), /Classic[\s\S]*Hard/)
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  const sharedLevel = (await readLocalLevels()).find(item => item.level.id === classicHard.id)?.level
  assert.ok(sharedLevel, 'the shared code replays the same level')
  assert.deepEqual(sharedLevel.content, classicHard.content)
  // Complete the Classic Hard attempt.
  await page.getByRole('button', { name: /Auto solve/ }).click()
  result = await readResult()
  assert.deepEqual(result.metrics, [{ label: 'Hints used', value: '0' }])
  assert.equal(await result.overlay.getByRole('button', { name: 'New game', exact: true }).count(), 1)
  await page.getByRole('button', { name: 'Back to menu', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 15_000 })
  const classicHardSave = (await waitForSave(classicHard.id, save => save.completed, 'completed Classic Hard save')).data
  const hardBoard = await waitForBoardRow('quick:hard', row => row.level?.id === classicHard.id,
    'Classic Quick Play leaderboard')
  assert.equal(hardBoard.row.value, classicHardSave.elapsedMs)
  assert.equal(hardBoard.board.board.difficulty, 'Hard')
  // Re-enabling beta restores the remembered Color + 5 choice.
  await setShowBeta(true)
  assert.equal(await page.getByRole('combobox', { name: 'Variation' }).count(), 1)
  assert.equal(await comboboxValue('Variation'), 'Color')
  assert.equal(await comboboxValue('Grid size'), '5')
  await page.goto(origin + '/games/nonograms/packs', { waitUntil: 'domcontentloaded' })
  await page.getByRole('link', { name: 'Open Painted Aviary pack' }).waitFor()

  // -------------------------------------------------------------------------
  // 2. How to play: auto-sized isolated guide demo.
  // -------------------------------------------------------------------------
  console.info('Nonograms smoke: guide demo')
  await goMenu()
  await page.getByRole('link', { name: 'How to play', exact: true }).click()
  await page.getByRole('heading', { name: 'How to play Nonograms' }).waitFor()
  const guideHandle = await page.waitForSelector('.cartridge-guide-example[data-demo="goal"] iframe.cartridge-frame',
    { state: 'attached', timeout: 20_000 })
  const guideFrame = await guideHandle.contentFrame()
  assert.ok(guideFrame)
  await guideFrame.locator('.nonogram-guide-runtime').waitFor({ timeout: 20_000 })
  await page.waitForTimeout(300)
  const guideExample = page.locator('.cartridge-guide-example[data-demo="goal"]')
  assert.equal(await guideExample.getAttribute('data-ready'), 'true')
  const guideSizing = await guideExample.evaluate(element => {
    const frame = element.querySelector('.cartridge-guide-frame')
    const iframe = element.querySelector('iframe')
    return {
      frameOverflow: frame ? getComputedStyle(frame).overflowY : null,
      iframeHeight: iframe?.getBoundingClientRect().height ?? 0,
      exampleHeight: element.getBoundingClientRect().height,
    }
  })
  const guideDocument = await guideFrame.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
    bodyOverflow: getComputedStyle(document.body).overflowY,
    runtimeHeight: document.querySelector('.nonogram-guide-runtime')?.getBoundingClientRect().height ?? 0,
  }))
  assert.equal(guideSizing.frameOverflow, 'visible', 'the guide example wrapper does not clip or scroll')
  assert.equal(guideDocument.bodyOverflow, 'visible')
  assert.ok(guideDocument.scrollHeight <= guideDocument.clientHeight + 1, 'the guide example has no nested scroll')
  assert.ok(guideSizing.iframeHeight >= guideDocument.runtimeHeight - 2,
    'the host auto-sizes the guide example to its content')
  assert.ok(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight),
    'the main guide page scrolls normally')
  const guideRow = guideFrame.getByRole('group', { name: 'Row 1, clues 2, 1', exact: true })
  const guideSquare = column => guideRow.getByRole('button', { name: new RegExp('^Column ' + column + ',') })
  await guideSquare(5).tap()
  await guideFrame.getByText('Check the underlined column clues.', { exact: false }).waitFor()
  assert.equal(await guideFrame.locator('.guide-column-clue[data-conflict="true"]').count(), 1)
  await guideFrame.getByRole('button', { name: 'Erase', exact: true }).tap()
  await guideSquare(5).tap()
  await guideFrame.getByRole('button', { name: 'Mark blank', exact: true }).tap()
  assert.equal(await guideFrame.getByRole('button', { name: 'Mark blank', exact: true }).getAttribute('aria-pressed'), 'true')
  await guideSquare(3).tap()
  assert.match(await guideSquare(3).getAttribute('aria-label'), /marked blank$/)
  await guideFrame.getByRole('button', { name: 'Fill', exact: true }).tap()
  assert.equal(await guideFrame.getByRole('button', { name: 'Fill', exact: true }).getAttribute('aria-pressed'), 'true')
  await guideRow.evaluate(element => element.scrollIntoView({ block: 'center' }))
  const guideBox = async column => {
    const local = await guideSquare(column).evaluate(element => {
      const rect = element.getBoundingClientRect()
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    })
    const frameBox = await page.locator('.cartridge-guide-example[data-demo="goal"] iframe.cartridge-frame').boundingBox()
    return [frameBox.x + local.x, frameBox.y + local.y]
  }
  const [guideX1, guideY] = await guideBox(1)
  const [guideX3] = await guideBox(3)
  await page.mouse.move(guideX1, guideY)
  await page.mouse.down()
  await page.mouse.move(guideX3, guideY, { steps: 6 })
  await page.mouse.up()
  assert.match(await guideSquare(1).getAttribute('aria-label'), /filled$/)
  assert.match(await guideSquare(2).getAttribute('aria-label'), /filled$/)
  assert.match(await guideSquare(3).getAttribute('aria-label'), /marked blank$/,
    'Fill preserves a marked blank square while dragging across it')
  await guideSquare(4).press('Space')
  await guideFrame.getByText('Picture complete! The filled squares match all the clues.').waitFor()
  await guideFrame.getByRole('button', { name: 'Reset example' }).tap()
  assert.equal(await guideRow.getByRole('button', { name: /unmarked$/ }).count(), 5)
  await page.getByRole('link', { name: 'Back to menu' }).tap()
  await page.getByRole('heading', { name: 'Nonograms', exact: true, level: 1 }).waitFor()

  // -------------------------------------------------------------------------
  // 3. Packs: Sulphur-crested Cockatoos (hints, completion, progression, resume).
  // -------------------------------------------------------------------------
  console.info('Nonograms smoke: Cockatoo pack hints, completion and progression')
  frame = await openPack('Sulphur-crested Cockatoos', 'Cockatoo Egg')
  assert.match(await frame.locator('.nonogram-play').getAttribute('class'), /pack-play pack-cockatoos/)
  assert.equal(await frame.locator('.cds-gameplay-header h1').innerText(), 'Nonograms')
  assert.equal(await frame.locator('.cds-gameplay-header-subtitle').innerText(),
    'Sulphur-crested Cockatoos · Cockatoo Egg · 5 × 5')
  assert.equal(await frame.locator('.pack-play-art').count(), 1)
  assert.equal(await frame.locator('.nonogram-cell').count(), 25)
  assert.equal(await frame.locator('.cds-gameplay-header-time').count(), 1)
  // Shared page shell, header and control variants.
  assert.match(await frame.locator('.nonogram-play').getAttribute('class'), /cds-gameplay-page/)
  assert.equal(await frame.locator('.cds-gameplay-header').count(), 1)
  assert.equal(await frame.locator('.tools .cds-button').count(), 5)
  // No unsolicited in-play feedback text.
  assert.equal(await frame.locator('.nonogram-play [role="status"]').count(), 0)
  assert.equal(await frame.locator('.guide-feedback').count(), 0)
  assert.equal(await frame.locator('.play-controls').innerText().then(text => /check|conflict|hint/i.test(
    text.replace(/Fill|Mark blank|Erase|Undo|Hint/g, ''))), false)
  await gameFitsInFrame(frame, 'Nonogram pack phone portrait 393x852')
  for (const [width, height, label] of [[812, 375, 'phone landscape 812x375'], [375, 812, 'phone portrait 375x812'],
    [1280, 900, 'desktop 1280x900']]) {
    await page.setViewportSize({ width, height })
    await gameFitsInFrame(frame, 'Nonogram pack ' + label)
  }
  await page.setViewportSize({ width: 393, height: 852 })
  const cells = frame.locator('.nonogram-cell')
  const cellCenter = async index => {
    const local = await cells.nth(index).evaluate(element => {
      const rect = element.getBoundingClientRect()
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    })
    const frameBox = await page.locator('.cartridge-stage iframe.cartridge-frame').boundingBox()
    return [frameBox.x + local.x, frameBox.y + local.y]
  }
  // Tool toggles expose shared aria-pressed state.
  const tool = name => frame.locator('.tools').getByRole('button', { name, exact: true })
  assert.equal(await tool('Fill').getAttribute('aria-pressed'), 'true')
  await tool('Mark blank').tap()
  assert.equal(await tool('Mark blank').getAttribute('aria-pressed'), 'true')
  assert.equal(await tool('Fill').getAttribute('aria-pressed'), 'false')
  await tool('Erase').tap()
  assert.equal(await tool('Erase').getAttribute('aria-pressed'), 'true')
  await tool('Fill').tap()
  assert.equal(await tool('Fill').getAttribute('aria-pressed'), 'true')
  // Mark semantics: Fill and Mark blank preserve each other's marks; Erase clears.
  await cells.nth(0).tap()
  assert.equal(await cells.nth(0).getAttribute('data-mark'), '1')
  await tool('Mark blank').tap()
  await cells.nth(0).tap()
  assert.equal(await cells.nth(0).getAttribute('data-mark'), '1', 'Mark blank preserves a filled square')
  await cells.nth(1).tap()
  assert.equal(await cells.nth(1).getAttribute('data-mark'), '2')
  await tool('Fill').tap()
  await cells.nth(1).tap()
  assert.equal(await cells.nth(1).getAttribute('data-mark'), '2', 'Fill preserves a blank mark')
  await tool('Erase').tap()
  await cells.nth(1).tap()
  assert.equal(await cells.nth(1).getAttribute('data-mark'), '0')
  // Pointer drag paints intermediate cells as one undoable stroke.
  await tool('Fill').tap()
  const [dragX1, dragY] = await cellCenter(15)
  const [dragX2] = await cellCenter(19)
  await page.mouse.move(dragX1, dragY)
  await page.mouse.down()
  await page.mouse.move(dragX2, dragY, { steps: 8 })
  await page.mouse.up()
  assert.deepEqual(await cells.evaluateAll(items => items.slice(15, 20).map(item => item.dataset.mark)),
    ['1', '1', '1', '1', '1'])
  assert.equal(await frame.locator('.nonogram-row-clue').nth(3).getAttribute('data-complete'), 'true')
  await tool('Undo').tap()
  assert.deepEqual(await cells.evaluateAll(items => items.slice(15, 20).map(item => item.dataset.mark)),
    ['0', '0', '0', '0', '0'])
  // Keyboard arrows move roving focus; Space/X/Delete apply the current tool.
  await cells.nth(0).focus()
  await cells.nth(0).press('ArrowRight')
  assert.equal(await frame.evaluate(() => document.activeElement?.dataset?.cell), '1')
  await frame.locator('.nonogram-cell[data-cell="1"]').press('Space')
  assert.equal(await cells.nth(1).getAttribute('data-mark'), '1')
  await frame.locator('.nonogram-cell[data-cell="1"]').press('x')
  assert.equal(await cells.nth(1).getAttribute('data-mark'), '1', 'X preserves a filled square')
  await frame.locator('.nonogram-cell[data-cell="1"]').press('Delete')
  assert.equal(await cells.nth(1).getAttribute('data-mark'), '0')
  await frame.locator('.nonogram-cell[data-cell="1"]').press('x')
  assert.equal(await cells.nth(1).getAttribute('data-mark'), '2')
  await frame.locator('.nonogram-cell[data-cell="1"]').press('Space')
  assert.equal(await cells.nth(1).getAttribute('data-mark'), '2', 'Space preserves a blank mark')
  await frame.locator('.nonogram-cell[data-cell="1"]').press('Delete')
  await cells.nth(2).click({ button: 'right' })
  assert.equal(await cells.nth(2).getAttribute('data-mark'), '2', 'right click marks a blank')
  // Clear the board with the platform Reset before the hint flow.
  await confirmReset()
  await frame.waitForFunction(() => [...document.querySelectorAll('.nonogram-cell')]
    .every(cell => cell.dataset.mark === '0'))
  // Hints: a full-line deduction on row 4, closed and shared-panel semantics.
  // The trigger stays in the runtime iframe; the platform owns the panel over
  // the top bar and header while the board and controls remain interactive.
  const hintTrigger = frame.locator('.cds-hint-trigger')
  const boardBox = await pageElementBox(frame.locator('.nonogram-board'))
  const idleHintBox = await elementBox(hintTrigger)
  const controlsBox = await pageElementBox(frame.locator('.play-controls'))
  const topbarBox = await pageElementBox(page.locator('.cartridge-topbar'))
  const headerBox = await pageElementBox(frame.locator('.nonogram-header-region'))
  const idleHintBackground = await hintTrigger.evaluate(element => getComputedStyle(element).backgroundColor)
  const eggLevelId = 'nonograms-egg'
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor({ timeout: 5000 })
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  const panelText = async () => (await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' ').trim()
  const stageLabel = async () => (await page.locator('.cds-hint-nav .visually-hidden').textContent())?.replace(/\s+/g, ' ').trim()
  assert.equal(await page.locator('.cds-hint-panel').getAttribute('role'), 'dialog')
  assert.equal(await page.locator('.cds-hint-panel').getAttribute('aria-modal'), 'false')
  assert.equal(await page.locator('#platform-hint-panel').count(), 1, 'the platform hosts the hint panel')
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'Full line')
  assert.match(await panelText(), /Look at row 4\. Its clues fill the entire line, so every square is filled\./)
  assert.equal(await page.locator('.cds-hint-panel .cds-hint-icon, .cds-hint-panel .lucide-lightbulb').count(), 0,
    'the hint panel has no lightbulb icon')
  assert.equal(await frame.locator('.nonogram-cell[data-hint-line="true"]').count(), 5, 'stage one highlights the line')
  assert.equal(await frame.locator('.nonogram-cell[data-hint-cell="true"]').count(), 0, 'stage one does not reveal forced squares')
  assert.equal(await frame.locator('.nonogram-cell[data-hint-target="true"]').count(), 0)
  assert.equal(await frame.locator('.nonogram-cell[data-hint-line="true"]').evaluateAll(items =>
    items.map(item => item.dataset.cell).join(',')), '15,16,17,18,19')
  assert.equal(await page.locator('.cds-hint-dots .cds-hint-dot').count(), 3)
  assert.equal(await page.locator('.cds-hint-grip').count(), 0, 'the hint panel has no drag handle')
  assert.equal(await frame.locator('.cds-hint-trigger-time').count(), 0, 'the trigger has no numeric countdown')
  assert.equal(await page.locator('.cds-hint-card, .cds-hint-track, .cds-hint-viewport, .lucide-lock').count(), 0)
  assert.equal(await hintTrigger.getAttribute('aria-expanded'), 'true')
  assert.equal(await hintTrigger.getAttribute('aria-disabled'), 'true')
  await page.waitForTimeout(250)
  assert.notEqual(await hintTrigger.evaluate(element => getComputedStyle(element).backgroundColor), idleHintBackground,
    'the Hint button shows the active style while its panel is open')
  assert.equal(await frame.locator('.nonogram-header-region').evaluate(element => getComputedStyle(element).visibility), 'hidden')
  assert.equal(await frame.locator('.nonogram-header-region').getAttribute('aria-hidden'), 'true')
  assert.equal(await frame.locator('.nonogram-header-region').evaluate(element => element.inert), true,
    'the covered gameplay header is inert')
  await waitForPanelFocus()
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'platform-hint-panel',
    'the platform panel takes focus when it opens')
  assert.equal(await page.locator('.cartridge-frame-host').evaluate(element => element.inert), false,
    'the board and controls stay interactive while the non-modal hint is open')
  assertSameBox(boardBox, await pageElementBox(frame.locator('.nonogram-board')), 'board after opening the hint')
  assertSameBox(controlsBox, await pageElementBox(frame.locator('.play-controls')), 'controls after opening the hint')
  const panelBox = await pageElementBox(page.locator('.cds-hint-panel'))
  const navBox = await pageElementBox(page.locator('.cds-hint-nav'))
  assert.ok(panelBox.y + panelBox.height <= Math.min(boardBox.y, controlsBox.y) + 0.6,
    'the hint panel never overlaps the board or gameplay controls')
  // The panel covers and inerts the platform top bar and the runtime header, and
  // the title/explanation read as one inline sentence with an upper-right close.
  assert.ok(panelBox.y <= topbarBox.y + 0.6, 'the hint panel starts at the platform top bar')
  assert.ok(panelBox.x <= topbarBox.x + 0.6 && panelBox.x + panelBox.width >= topbarBox.x + topbarBox.width - 0.6,
    'the hint panel spans the top bar')
  assert.ok(panelBox.y + panelBox.height >= headerBox.y + headerBox.height - 0.6,
    'the hint panel extends over the gameplay header')
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => element.inert), true,
    'the covered top bar is inert')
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
  const nextHint = page.locator('.cds-hint-next')
  const previousHint = page.locator('.cds-hint-previous')
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  assert.equal(await nextHint.getAttribute('aria-disabled'), 'true')
  assert.equal(await previousHint.getAttribute('aria-disabled'), 'true')
  assert.equal(await page.locator('.cds-hint-ring').count(), 1)
  assert.match(await nextHint.getAttribute('aria-label'), /Hint available in \d+s/)
  assert.equal(await page.locator('.cds-hint-panel-head .cds-hint-panel-close').count(), 1)
  assert.equal(await previousHint.getAttribute('aria-hidden'), 'true')
  assert.equal(await nextHint.getAttribute('aria-hidden'), null)
  const dotsBox = await elementBox(page.locator('.cds-hint-dots'))

  // At 200% accessibility text in both the platform and runtime documents the
  // platform slot grows with the top bar and header, so the copy may fit here;
  // the content must stay an internal scroll container whose full copy is
  // reachable when it overflows, close/navigation must stay reachable, and the
  // panel must clear the stationary board and controls.
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await frame.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await page.waitForTimeout(450)
  const enlarged = await page.evaluate(() => {
    const panel = document.querySelector('.cds-hint-panel')
    const content = document.querySelector('.cds-hint-panel-content')
    const close = document.querySelector('.cds-hint-panel-close').getBoundingClientRect()
    const next = document.querySelector('.cds-hint-next').getBoundingClientRect()
    const before = content.scrollTop
    content.scrollTop = content.scrollHeight
    const reachedBottom = content.scrollTop + content.clientHeight >= content.scrollHeight - 1
    const scrolled = content.scrollTop > 0
    content.scrollTop = before
    return {
      overflowY: getComputedStyle(content).overflowY,
      scrollHeight: content.scrollHeight, clientHeight: content.clientHeight,
      scrollWidth: content.scrollWidth, clientWidth: content.clientWidth,
      panelScrolls: panel.scrollHeight > panel.clientHeight + 1,
      reachedBottom, scrolled,
      closeVisible: close.width > 0 && close.top >= 0 && close.bottom <= innerHeight,
      nextVisible: next.width > 0 && next.top >= 0 && next.bottom <= innerHeight,
    }
  })
  const enlargedPanel = await pageElementBox(page.locator('.cds-hint-panel'))
  const enlargedBoard = await pageElementBox(frame.locator('.nonogram-board'))
  const enlargedControls = await pageElementBox(frame.locator('.play-controls'))
  assert.equal(enlarged.overflowY, 'auto', 'the hint content is an internal scroll container')
  assert.equal(enlarged.panelScrolls, false, 'the panel itself does not scroll; its content area does')
  assert.equal(enlarged.reachedBottom, true, 'the hint content scrolls internally to its end when it overflows')
  assert.ok(enlarged.scrollHeight <= enlarged.clientHeight + 1 || enlarged.scrolled,
    'text larger than the panel scrolls inside the content rather than being clipped')
  assert.ok(enlarged.scrollWidth <= enlarged.clientWidth + 1, 'larger accessibility text does not overflow horizontally')
  assert.equal(enlarged.closeVisible, true, 'the hint close control stays reachable at 200% text')
  assert.equal(enlarged.nextVisible, true, 'the hint navigation stays reachable at 200% text')
  assert.ok(enlargedPanel.y + enlargedPanel.height <= Math.min(enlargedBoard.y, enlargedControls.y) + 0.6,
    'the larger-text panel still clears the board and controls')
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })
  await frame.evaluate(() => { document.documentElement.style.fontSize = '' })
  await page.waitForTimeout(450)
  assertSameBox(boardBox, await pageElementBox(frame.locator('.nonogram-board')), 'board after restoring text size')
  assertSameBox(controlsBox, await pageElementBox(frame.locator('.play-controls')), 'controls after restoring text size')

  // Escape from the gameplay iframe closes only the hint (never Back), restores
  // the top bar and header, and returns focus to the gameplay Hint trigger.
  await frame.locator('.nonogram-cell').first().press('Escape')
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  assert.equal(await frame.locator('.nonogram-header-region').evaluate(element => getComputedStyle(element).visibility), 'visible')
  assert.equal(await frame.locator('.nonogram-header-region').evaluate(element => element.inert), false,
    'closing the hint restores the gameplay header')
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => element.inert), false,
    'closing the hint restores the top bar')
  assert.equal(await page.locator('.cartridge-topbar').getAttribute('aria-hidden'), null)
  assert.equal(await page.locator('.cartridge-stage iframe.cartridge-frame').count(), 1,
    'Escape closes the hint without leaving the game')
  await waitForTriggerFocus(frame)
  // Escape from the platform panel itself likewise dismisses only the hint.
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  await waitForPanelFocus()
  await page.keyboard.press('Escape')
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  assert.equal(await page.locator('.cartridge-stage iframe.cartridge-frame').count(), 1,
    'Escape from the platform panel closes only the hint')
  assert.equal(await frame.locator('.nonogram-header-region').evaluate(element => getComputedStyle(element).visibility), 'visible')
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => element.inert), false,
    'Escape from the platform panel restores the top bar')
  assert.equal(await page.locator('.cartridge-topbar').getAttribute('aria-hidden'), null)
  await waitForTriggerFocus(frame)
  // Reopen during cooldown; the panel is free and the hint keeps its stage and cost.
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  let save = (await waitForSave(eggLevelId, value => value.hintsUsed === 1, 'stage 1 hint accounting')).data
  assert.ok(save.hintCooldownUntil > Date.now(), 'stage one starts its own cooldown')
  assert.equal(save.hintState?.stage, 1)
  assert.equal(save.hintState?.revealed, 1)
  assert.equal(save.hintState?.open, true)
  const stage1Until = save.hintCooldownUntil
  // The forward arrow shakes while the current stage is still cooling.
  await nextHint.click({ force: true })
  await page.locator('.cds-hint-next.is-shaking').waitFor({ timeout: 1500 })
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  // While open the Hint button glows, never shakes and never advances.
  await hintTrigger.click({ force: true })
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await frame.locator('.cds-hint-trigger.is-shaking').count(), 0)
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  assert.equal((await waitForSave(eggLevelId, value => value.hintsUsed === 1, 'open-panel feedback accounting')).data.hintsUsed, 1)
  // An unrelated move keeps the still-valid hint open and its cooldown intact.
  await cells.nth(0).tap()
  save = (await waitForSave(eggLevelId, value => value.board[0] === 1, 'unrelated move save')).data
  assert.equal(save.hintsUsed, 1)
  assert.equal(save.hintCooldownUntil, stage1Until, 'an unrelated move does not reset the hint cooldown')
  assert.equal(save.hintState?.open, true)
  assert.equal(save.hintState?.stage, 1)
  await page.locator('.cds-hint-panel').waitFor()
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  assertSameBox(boardBox, await pageElementBox(frame.locator('.nonogram-board')), 'board after an unrelated move')
  assertSameBox(controlsBox, await pageElementBox(frame.locator('.play-controls')), 'controls after an unrelated move')
  await tool('Undo').tap()
  await frame.waitForFunction(() => document.querySelector('.nonogram-cell')?.dataset.mark === '0')
  assert.equal((await waitForSave(eggLevelId, value => value.board[0] === 0, 'undo save')).data.hintsUsed, 1)
  await page.locator('.cds-hint-panel').waitFor()
  // Pause freezes the stage cooldown and the timer; resume continues both.
  const clockSeconds = text => {
    const match = /(\d+):(\d{2})/.exec(text)
    return match ? Number(match[1]) * 60 + Number(match[2]) : NaN
  }
  const beforePause = cooldownRemaining((await waitForSave(eggLevelId, value => value.hintsUsed === 1, 'pre-pause save')).data)
  const timeBefore = await headerTime(frame)
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => element.inert), true,
    'the Pause control is covered and inert while the hint panel is open')
  await pauseGame()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.querySelector('.cartridge-frame-host')?.getAttribute('data-hidden') === 'true')
  await frame.waitForFunction(() => document.querySelector('.nonogram-play')?.dataset.paused === 'true')
  assert.equal(await page.locator('.cartridge-frame-host').getAttribute('data-hidden'), 'true')
  assert.equal(await frame.locator('.nonogram-play').getAttribute('data-paused'), 'true')
  const pausedSave = (await waitForSave(eggLevelId, value => value.hintCooldownPausedAt !== undefined,
    'paused hint cooldown save')).data
  const pausedRemaining = cooldownRemaining(pausedSave)
  const pausedTimeA = await headerTime(frame)
  await page.waitForTimeout(2500)
  assert.equal(cooldownRemaining((await waitForSave(eggLevelId, value => value.hintCooldownPausedAt !== undefined,
    'paused cooldown recheck')).data), pausedRemaining, 'pause freezes the hint cooldown')
  assert.equal(await headerTime(frame), pausedTimeA,
    'pause freezes the active timer')
  await resumeGame()
  // The host remounts the panel after resume and the panel takes focus back.
  await page.locator('.cds-hint-panel').waitFor()
  await waitForPanelFocus()
  await page.waitForFunction(() => /Hint available in \d+s/.test(
    document.querySelector('.cds-hint-next')?.getAttribute('aria-label') ?? ''))
  save = (await waitForSave(eggLevelId, value => value.hintCooldownPausedAt === undefined &&
    value.hintCooldownUntil !== stage1Until, 'resumed hint cooldown save')).data
  const resumedUntil = save.hintCooldownUntil
  const afterResume = cooldownRemaining(save)
  assert.ok(afterResume >= beforePause - 1200, 'resume does not consume the paused hint cooldown (' +
    Math.round(beforePause) + 'ms -> ' + Math.round(afterResume) + 'ms)')
  assert.ok(afterResume < beforePause + 800, 'resume keeps the remaining cooldown bounded')
  assert.ok(afterResume < 7950, 'resume does not reset the cooldown to a fresh stage')
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  const timeAfter = await headerTime(frame)
  assert.ok(clockSeconds(timeAfter) - clockSeconds(timeBefore) <= 2,
    'the paused interval does not advance the active timer (' + timeBefore + ' -> ' + timeAfter + ')')
  // Dismissing preserves the hint and cooldown; reopening does not advance it.
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  await waitForTriggerFocus(frame)
  assert.equal(await frame.locator('.nonogram-header-region').evaluate(element => getComputedStyle(element).visibility), 'visible')
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => element.inert), false,
    'dismissing the hint restores the top bar')
  assert.equal(await page.locator('.cartridge-topbar').getAttribute('aria-hidden'), null)
  assert.equal(await hintTrigger.getAttribute('aria-expanded'), 'false')
  assert.equal(await hintTrigger.getAttribute('aria-disabled'), null, 'a dismissed hint can be reopened during cooldown')
  assert.match(await hintTrigger.getAttribute('aria-label'), /Hint, step 1 of 3/)
  assert.equal(await frame.locator('.cds-hint-trigger-fill').count(), 1,
    'the closed Hint button carries the remaining cooldown fill')
  assert.ok(Number.parseFloat(await frame.locator('.cds-hint-trigger-fill')
    .evaluate(element => element.style.width)) > 0, 'the closed-trigger cooldown fill is visible')
  assertSameBox(idleHintBox, await elementBox(hintTrigger), 'the cooldown fill does not change Hint dimensions')
  const dismissedSave = (await waitForSave(eggLevelId, value => value.hintState?.open === false,
    'dismissed hint save')).data
  assert.equal(dismissedSave.hintsUsed, 1)
  assert.equal(dismissedSave.hintCooldownUntil, resumedUntil, 'dismissing does not restart the cooldown')
  assert.ok(cooldownRemaining(dismissedSave) <= afterResume + 800, 'dismissing keeps the remaining cooldown')
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')

  // Once stage one cools, the arrow reveals stage two (the forced squares).
  await waitForHintReady(nextHint, 'stage 1 cooldown')
  // The runtime's 100ms cooldown tick can lag the platform panel's countdown;
  // wait for the game-owned trigger as well before asserting its state.
  await waitForHintReady(hintTrigger, 'stage 1 cooldown trigger')
  assert.equal(await hintTrigger.getAttribute('aria-disabled'), null)
  await hintTrigger.click()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await frame.locator('.cds-hint-trigger.is-shaking').count(), 0)
  assert.equal(await stageLabel(), 'Hint, step 1 of 3')
  assert.equal((await waitForSave(eggLevelId, value => value.hintsUsed === 1, 'ready panel accounting')).data.hintsUsed, 1)
  await nextHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'The forced squares')
  assert.match(await panelText(), /The highlighted squares in row 4 are forced\. Every remaining placement agrees about them\./)
  save = (await waitForSave(eggLevelId, value => value.hintState?.stage === 2, 'stage 2 hint save')).data
  assert.equal(save.hintsUsed, 1, 'advancing a stage does not spend another hint')
  assert.equal(save.hintState?.revealed, 2)
  assert.ok(save.hintCooldownUntil > stage1Until, 'stage two starts its own cooldown')
  assert.equal(await nextHint.getAttribute('aria-disabled'), 'true', 'stage two starts cooling down')
  assert.equal(await frame.locator('.nonogram-cell[data-hint-cell="true"]').count(), 5, 'stage two highlights the forced squares')
  assert.equal(await frame.locator('.nonogram-cell[data-hint-line="true"]').count(), 5)
  assert.match(await page.locator('.cds-hint-panel-heading').getAttribute('class'), /is-entering-next/)
  assertSameBox(dotsBox, await elementBox(page.locator('.cds-hint-dots')),
    'the stage indicators stay centered when the previous arrow appears')
  const stage2Until = save.hintCooldownUntil

  // On a short 393x600 viewport at 200% text in both documents the platform slot
  // may fit the panel; its content must still be internally scrollable/reachable,
  // close and navigation must stay inside the viewport, and the panel must clear
  // the board and controls.
  await page.setViewportSize({ width: 393, height: 600 })
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await frame.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await page.waitForTimeout(450)
  const compactHint = await page.evaluate(() => {
    const content = document.querySelector('.cds-hint-panel-content')
    const panel = document.querySelector('.cds-hint-panel').getBoundingClientRect()
    const close = document.querySelector('.cds-hint-panel-close').getBoundingClientRect()
    const next = document.querySelector('.cds-hint-next').getBoundingClientRect()
    const before = content.scrollTop
    content.scrollTop = content.scrollHeight
    const reachedBottom = content.scrollTop + content.clientHeight >= content.scrollHeight - 1
    content.scrollTop = before
    return {
      overflowY: getComputedStyle(content).overflowY,
      reachedBottom,
      panelScrolls: document.querySelector('.cds-hint-panel').scrollHeight >
        document.querySelector('.cds-hint-panel').clientHeight + 1,
      panelInViewport: panel.top >= -0.6 && panel.bottom <= innerHeight + 0.6,
      closeVisible: close.width > 0 && close.top >= 0 && close.bottom <= innerHeight,
      nextVisible: next.width > 0 && next.top >= 0 && next.bottom <= innerHeight,
    }
  })
  const compactPanel = await pageElementBox(page.locator('.cds-hint-panel'))
  const compactBoard = await pageElementBox(frame.locator('.nonogram-board'))
  const compactControls = await pageElementBox(frame.locator('.play-controls'))
  assert.equal(compactHint.overflowY, 'auto', 'the short-viewport hint content keeps its internal scroll container')
  assert.equal(compactHint.panelScrolls, false, 'the short-viewport panel itself does not scroll')
  assert.equal(compactHint.reachedBottom, true, 'the hint copy stays reachable by internal scrolling on a short viewport')
  assert.equal(compactHint.panelInViewport, true, 'the short-viewport hint panel is not clipped by the viewport')
  assert.equal(compactHint.closeVisible, true, 'the hint close control stays reachable on a short viewport')
  assert.equal(compactHint.nextVisible, true, 'the hint navigation stays reachable on a short viewport')
  assert.ok(compactPanel.y + compactPanel.height <= Math.min(compactBoard.y, compactControls.y) + 0.6,
    'the short-viewport hint panel still clears the board and controls')
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })
  await frame.evaluate(() => { document.documentElement.style.fontSize = '' })
  await page.setViewportSize({ width: 393, height: 852 })
  await page.waitForTimeout(450)
  assertSameBox(boardBox, await pageElementBox(frame.locator('.nonogram-board')), 'board after the short-viewport hint check')
  assertSameBox(controlsBox, await pageElementBox(frame.locator('.play-controls')), 'controls after the short-viewport hint check')

  // Revisiting a revealed stage is free even while cooling.
  await previousHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('1 of 3'))
  assert.equal(await frame.locator('.nonogram-cell[data-hint-cell="true"]').count(), 0,
    'stage one has no forced-square highlight')
  assert.match(await page.locator('.cds-hint-panel-heading').getAttribute('class'), /is-entering-previous/)
  assert.equal(await nextHint.getAttribute('aria-disabled'), null,
    'the forward arrow navigates to an already-revealed stage during cooldown')
  await nextHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.equal((await waitForSave(eggLevelId, value => value.hintsUsed === 1, 'revisit accounting')).data.hintsUsed, 1)
  assert.equal(await hintTrigger.getAttribute('aria-label'), 'Hint, step 2 of 3')
  assertSameBox(navBox, await elementBox(page.locator('.cds-hint-nav')), 'hint navigation row after revisiting')
  // Keyboard and swipe navigation revisit revealed stages only.
  const panel = page.locator('.cds-hint-panel')
  await panel.focus()
  await panel.press('ArrowLeft')
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('1 of 3'))
  await panel.press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.equal((await waitForSave(eggLevelId, value => value.hintsUsed === 1, 'keyboard navigation accounting')).data.hintsUsed, 1)
  await swipeHint(panel, 1)
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('1 of 3'))
  await swipeHint(panel, -1)
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  await swipeHint(panel, -1)
  assert.equal(await stageLabel(), 'Hint, step 2 of 3', 'a swipe cannot reveal stage three')
  assert.equal(await page.locator('.cds-hint-dot.is-revealed').count(), 2)
  assert.equal((await waitForSave(eggLevelId, value => value.hintsUsed === 1, 'swipe accounting')).data.hintsUsed, 1)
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
  assert.equal((await waitForSave(eggLevelId, value => value.hintsUsed === 1, 'stage 2 reopen accounting')).data.hintsUsed, 1)

  // Stage three names the square and adds no usage; the player marks it.
  await waitForHintReady(nextHint, 'stage 2 cooldown')
  await nextHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('3 of 3'))
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'The deduction')
  assert.match(await panelText(), /Fill row 4, column 1\./)
  assert.equal(await frame.locator('.nonogram-cell[data-hint-target="true"]').count(), 1)
  assert.equal(await frame.locator('.nonogram-cell[data-hint-target="true"]').getAttribute('data-cell'), '15')
  assert.equal(await page.locator('.cds-hint-panel .cds-hint-apply, .cds-hint-panel button:has-text("Apply")').count(), 0,
    'the hint names the square but offers no apply/solve button')
  assert.equal(await frame.locator('.cds-hint-apply, button:has-text("Apply")').count(), 0,
    'the runtime offers no apply/solve button behind the hint either')
  assert.equal(await nextHint.getAttribute('aria-hidden'), 'true', 'no forward arrow is shown at the final stage')
  assert.equal(await page.locator('.cds-hint-dots .cds-hint-dot').count(), 3)
  assertSameBox(dotsBox, await elementBox(page.locator('.cds-hint-dots')),
    'hiding the final forward arrow keeps the stage indicators centered')
  assertSameBox(navBox, await elementBox(page.locator('.cds-hint-nav')), 'hint navigation row at stage three')
  save = (await waitForSave(eggLevelId, value => value.hintState?.stage === 3, 'stage 3 hint save')).data
  assert.equal(save.hintsUsed, 1, 'stage three adds no hint use')
  assert.equal(save.hintState?.revealed, 3)
  assert.ok(save.hintCooldownUntil > stage2Until, 'stage three starts its own cooldown')
  // Revisit all revealed stages without spending another hint.
  await previousHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  await previousHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('1 of 3'))
  await nextHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  await nextHint.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('3 of 3'))
  const revisitedSave = (await waitForSave(eggLevelId, value => value.hintsUsed === 1, 'revisit accounting')).data
  assert.equal(revisitedSave.hintCooldownUntil, save.hintCooldownUntil, 'revisiting stages does not restart the cooldown')
  // The player applies the deduction themselves in parts. The hint must stay
  // open, keep its progression and cooldown, and add no success feedback.
  const panelBeforeMove = await panelText()
  await frame.getByRole('button', { name: 'Fill', exact: true }).tap()
  await frame.locator('.nonogram-cell').nth(15).tap()
  await frame.locator('.nonogram-cell').nth(16).tap()
  await frame.waitForFunction(() => document.querySelectorAll('.nonogram-cell')[16]?.dataset.mark === '1')
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'partial application keeps the hint open')
  assert.equal(await stageLabel(), 'Hint, step 3 of 3')
  assert.equal(await panelText(), panelBeforeMove, 'partial application adds no success feedback')
  save = (await waitForSave(eggLevelId, value => value.board[15] === 1 && value.board[16] === 1,
    'partial application save')).data
  assert.equal(save.hintsUsed, 1)
  assert.equal(save.hintState?.open, true)
  assert.equal(save.hintState?.stage, 3)
  assert.equal(save.hintCooldownUntil, revisitedSave.hintCooldownUntil, 'applying keeps the cooldown')

  // Pressing Hint while the panel is open only highlights the existing panel.
  await hintTrigger.click()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await frame.locator('.cds-hint-trigger.is-shaking').count(), 0)
  assert.equal(await page.locator('.cds-hint-panel').count(), 1)
  assert.equal(await stageLabel(), 'Hint, step 3 of 3')
  assert.equal(await panelText(), panelBeforeMove, 'pressing Hint does not change the open deduction')
  save = (await waitForSave(eggLevelId, value => value.hintsUsed === 1, 'open Hint press accounting')).data
  assert.equal(save.hintCooldownUntil, revisitedSave.hintCooldownUntil)

  // A wrong mark and its undo also leave the open hint untouched.
  await frame.getByRole('button', { name: 'Mark blank', exact: true }).tap()
  await frame.locator('.nonogram-cell').nth(17).tap()
  await frame.waitForFunction(() => document.querySelectorAll('.nonogram-cell')[17]?.dataset.mark === '2')
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'a wrong mark does not close the open hint')
  assert.equal(await panelText(), panelBeforeMove, 'a wrong mark adds no correctness feedback')
  save = (await waitForSave(eggLevelId, value => value.board[17] === 2, 'wrong open mark save')).data
  assert.equal(save.hintsUsed, 1)
  assert.equal(save.hintState?.open, true)
  assert.equal(save.hintState?.stage, 3, 'a wrong mark preserves the original hint and progression')
  assert.equal(save.hintCooldownUntil, revisitedSave.hintCooldownUntil, 'a wrong mark does not restart the cooldown')
  await tool('Undo').tap()
  await frame.waitForFunction(() => document.querySelectorAll('.nonogram-cell')[17]?.dataset.mark === '0')
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'undo does not close the open hint')
  assert.equal(await stageLabel(), 'Hint, step 3 of 3')
  assert.equal(await panelText(), panelBeforeMove)
  save = (await waitForSave(eggLevelId, value => value.board[17] === 0 && value.hintState?.open === true,
    'open undo save')).data
  assert.equal(save.hintsUsed, 1)
  assert.equal(save.hintCooldownUntil, revisitedSave.hintCooldownUntil)
  await frame.getByRole('button', { name: 'Fill', exact: true }).tap()

  // Explicitly dismissing an unresolved hint preserves progression; reopening is free.
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  assert.equal(await frame.locator('.nonogram-header-region').evaluate(element => getComputedStyle(element).visibility), 'visible')
  save = (await waitForSave(eggLevelId, value => value.hintState?.open === false, 'dismissed pending hint save')).data
  assert.equal(save.hintState?.stage, 3, 'dismissing keeps the viewed progression')
  assert.equal(save.hintsUsed, 1, 'dismissing does not charge another hint')
  assert.equal(save.hintCooldownUntil, revisitedSave.hintCooldownUntil, 'dismissing does not restart the cooldown')
  assert.match(await hintTrigger.getAttribute('aria-label'), /Hint, step 3 of 3/)
  assert.equal(await hintTrigger.getAttribute('aria-disabled'), null, 'a dismissed hint can be reopened during cooldown')

  // Moves and an undo while the hint is dismissed do not modify or drop it.
  await frame.locator('.nonogram-cell').nth(0).tap()
  await frame.waitForFunction(() => document.querySelectorAll('.nonogram-cell')[0]?.dataset.mark === '1')
  save = (await waitForSave(eggLevelId, value => value.board[0] === 1, 'dismissed unrelated move save')).data
  assert.equal(save.hintState?.open, false)
  assert.equal(save.hintState?.stage, 3)
  assert.equal(save.hintCooldownUntil, revisitedSave.hintCooldownUntil)
  assert.equal(await page.locator('.cds-hint-panel').count(), 0)
  await tool('Undo').tap()
  await frame.waitForFunction(() => document.querySelectorAll('.nonogram-cell')[0]?.dataset.mark === '0')
  save = (await waitForSave(eggLevelId, value => value.board[0] === 0 && value.hintState?.open === false,
    'dismissed undo save')).data
  assert.equal(save.hintState?.stage, 3)
  assert.equal(save.hintsUsed, 1)
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await stageLabel(), 'Hint, step 3 of 3', 'reopening preserves the revealed progression')
  save = (await waitForSave(eggLevelId, value => value.hintState?.open === true && value.hintState?.stage === 3,
    'reopened pending hint save')).data
  assert.equal(save.hintsUsed, 1)
  assert.equal(save.hintCooldownUntil, revisitedSave.hintCooldownUntil)

  // Completing the forced squares resolves the hint silently; the panel stays
  // open and the player explicitly dismisses it.
  for (const index of [17, 18, 19]) await frame.locator('.nonogram-cell').nth(index).tap()
  await frame.waitForFunction(() => [15, 16, 17, 18, 19]
    .every(index => document.querySelectorAll('.nonogram-cell')[index]?.dataset.mark === '1'))
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'a fully applied deduction stays open')
  assert.equal(await panelText(), panelBeforeMove, 'completing the deduction adds no success feedback')
  assert.equal(await frame.locator('.nonogram-cell[data-hint-target="true"]').count(), 1,
    'the target highlight stays until the player dismisses the hint')
  assert.equal(await frame.locator('.nonogram-cell[data-hint-cell="true"]').count(), 5,
    'the forced-square highlights stay until the player dismisses the hint')
  save = (await waitForSave(eggLevelId, value => value.board[19] === 1 && value.hintState?.open === true,
    'resolved open hint save')).data
  assert.equal(save.hintsUsed, 1)
  assert.equal(save.hintState?.stage, 3)
  assert.equal(save.hintCooldownUntil, revisitedSave.hintCooldownUntil, 'applying does not start or reset the cooldown')

  // Closing a resolved hint keeps the original deduction stored (no correctness
  // feedback). The next Hint press evaluates it: fully applied, so it clears
  // and requests a new hint once the cooldown allows.
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  assert.equal(await frame.locator('.nonogram-header-region').evaluate(element => getComputedStyle(element).visibility), 'visible')
  save = (await waitForSave(eggLevelId, value => value.hintState?.open === false && value.hintState?.stage === 3,
    'dismissed resolved hint save')).data
  assert.equal(save.hintsUsed, 1)
  assert.equal(save.hintCooldownUntil, revisitedSave.hintCooldownUntil, 'dismissing resolved keeps the cooldown')
  assert.match(await hintTrigger.getAttribute('aria-label'), /Hint, step 3 of 3/)
  await waitForCooldownExpiry(save)
  await hintTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await stageLabel(), 'Hint, step 1 of 3', 'a fully applied hint is replaced by a fresh hint')
  save = (await waitForSave(eggLevelId, value => value.hintsUsed === 2 && value.hintState?.stage === 1,
    'fresh hint accounting')).data
  assert.equal(save.hintState?.open, true)
  // Dismiss this unresolved hint before Auto Solve; completion still clears it.
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })

  // Auto Solve: completed controls are disabled, the board stays put, the shared
  // result sheet shows the hint metric and the exact pack level leaderboard.
  const eggBoardBox = await pageElementBox(frame.locator('.nonogram-board'))
  const eggControlsBox = await pageElementBox(frame.locator('.play-controls'))
  await page.getByRole('button', { name: /Auto solve/ }).click()
  result = await readResult()
  assert.match(result.text, /Puzzle solved!/)
  assert.deepEqual(result.metrics, [{ label: 'Hints used', value: '2' }])
  await page.locator('.result-leaderboard').waitFor({ timeout: 10_000 })
  assert.equal(await result.overlay.getByRole('button', { name: 'To pack', exact: true }).count(), 1)
  assertSameBox(eggBoardBox, await pageElementBox(frame.locator('.nonogram-board')), 'completed pack board')
  assertSameBox(eggControlsBox, await pageElementBox(frame.locator('.play-controls')), 'completed pack controls')
  assert.equal(await frame.locator('.nonogram-cell').evaluateAll(buttons => buttons.every(button => button.disabled)), true)
  assert.equal(await frame.locator('.play-controls button').evaluateAll(buttons => buttons.every(button => button.disabled)), true)
  const eggSave = (await waitForSave(eggLevelId, value => value.completed, 'completed pack save')).data
  const eggBoard = await waitForBoardRow('level:nonograms-egg:1', row => row.level?.id === eggLevelId,
    'Cockatoo Egg leaderboard')
  assert.equal(eggBoard.row.value, eggSave.elapsedMs)
  assert.equal(eggBoard.board.board.difficulty, undefined)
  // To pack shows the solved stop and the unlocked next stop; the landscape
  // roadmap keeps the next puzzle reachable.
  await page.setViewportSize({ width: 812, height: 375 })
  await result.overlay.getByRole('button', { name: 'To pack', exact: true }).tap()
  await page.locator('#stop-1 .pack-mini-standings [data-you="true"]').waitFor({ timeout: 10_000 })
  assert.equal(await page.locator('#stop-1 h2').innerText(), '1. Cockatoo Egg')
  const nextStop = page.getByRole('button', { name: 'Play Nest Hollow', exact: true })
  await nextStop.waitFor()
  const until = (check, label) => (async () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await check()) return
      await page.waitForTimeout(200)
    }
    throw new Error('Timed out waiting for ' + label)
  })()
  await until(() => nextStop.evaluate(action => {
    const top = document.querySelector('.pack-screen-navigation')?.getBoundingClientRect().bottom ?? 0
    const bottom = Math.min(window.innerHeight, document.querySelector('.app-rail')?.getBoundingClientRect().top ?? innerHeight)
    const bounds = action.getBoundingClientRect()
    return !action.disabled && bounds.top >= top && bounds.bottom <= bottom
  }), 'the next puzzle in view after returning to the roadmap')
  assert.equal(await page.getByRole('button', { name: 'Replay Cockatoo Egg', exact: true }).isEnabled(), true)
  // Play the next stop, then return to a resumable trail.
  await nextStop.tap()
  frame = await runtimeFrame()
  assert.equal(await frame.locator('.cds-gameplay-header-subtitle').innerText(),
    'Sulphur-crested Cockatoos · Nest Hollow · 10 × 10')
  await frame.locator('.nonogram-cell').first().tap()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Resume Nest Hollow', exact: true }).waitFor({ timeout: 15_000 })
  await page.locator('#stop-1 .pack-mini-standings [data-you="true"]').waitFor({ timeout: 10_000 })
  await page.setViewportSize({ width: 393, height: 852 })

  // -------------------------------------------------------------------------
  // 4. Painted Aviary (beta Color pack): palette and Color-play rules.
  // -------------------------------------------------------------------------
  console.info('Nonograms smoke: Painted Aviary Color pack')
  frame = await openPack('Painted Aviary', 'Blue Egg')
  assert.equal(await frame.locator('.cds-gameplay-header-subtitle').innerText(),
    'Painted Aviary · Blue Egg · 5 × 5 · 3 colors')
  assert.equal(await frame.locator('.nonogram-play').getAttribute('data-color-board'), 'true')
  assert.equal(await frame.locator('.nonogram-palette .nonogram-color').count(), 3)
  assert.equal(await frame.locator('.nonogram-palette .nonogram-blank-choice').count(), 1)
  assert.equal(await frame.locator('.nonogram-blank-choice').evaluate(element =>
    element === element.parentElement?.firstElementChild), true, 'the blank choice comes before the colors')
  assert.deepEqual(await frame.locator('.nonogram-palette button').evaluateAll(buttons =>
    buttons.map(button => button.getAttribute('aria-label'))),
  ['Mark blank', 'Fill with Blue', 'Fill with Orange', 'Fill with Green'])
  assert.equal(await frame.locator('.nonogram-clue-box-empty').count(), 0, 'empty Color lines show no zero clue')
  assert.equal(await frame.locator('.nonogram-row-status').count(), 0)
  assert.equal(await frame.locator('.tools').getByRole('button', { name: 'Fill', exact: true }).count(), 0)
  // Blank is a palette choice and uses the same mark as Classic; keyboard 1-8 picks colors.
  await frame.getByRole('button', { name: 'Mark blank', exact: true }).tap()
  assert.equal(await frame.getByRole('button', { name: 'Mark blank', exact: true }).getAttribute('aria-pressed'), 'true')
  await frame.locator('.nonogram-cell').nth(0).tap()
  assert.equal(await frame.locator('.nonogram-cell').nth(0).getAttribute('data-mark'), '2')
  assert.equal(await frame.locator('.nonogram-cell').nth(0).innerText(), '×')
  await frame.getByRole('button', { name: 'Undo', exact: true }).tap()
  assert.equal(await frame.locator('.nonogram-cell').nth(0).getAttribute('data-mark'), '0')
  // Orange fills tinted clue boxes; a completed line darkens its clue boxes.
  await frame.getByRole('button', { name: 'Fill with Orange', exact: true }).tap()
  const firstColorBox = frame.locator('.nonogram-row-clue').first().locator('.nonogram-clue-box').first()
  const boxColor = () => firstColorBox.evaluate(element => getComputedStyle(element).backgroundColor)
  const unfilledBox = await boxColor()
  await frame.locator('.nonogram-cell').nth(2).click()
  assert.equal(await frame.locator('.nonogram-cell').nth(2).getAttribute('data-color'), 'orange')
  await frame.locator('.nonogram-cell').nth(3).click()
  assert.equal(await frame.locator('.nonogram-row-clue').first().getAttribute('data-complete'), 'true')
  assert.notEqual(await boxColor(), unfilledBox, 'a completed Color line darkens its number boxes')
  await frame.locator('.nonogram-cell').nth(0).click()
  assert.equal(await frame.locator('.nonogram-row-clue').first().getAttribute('data-conflict'), 'true')
  assert.match(await frame.locator('.nonogram-row-clue').first().evaluate(element => getComputedStyle(element).animationName),
    /nonogram-shake/, 'a conflicting Color line shakes briefly')
  await frame.getByRole('button', { name: 'Undo', exact: true }).tap()
  assert.equal(await frame.locator('.nonogram-row-clue').first().getAttribute('data-conflict'), 'false')
  // Keyboard color selection on a focused cell, including recoloring a filled square.
  await frame.locator('.nonogram-cell').nth(2).focus()
  await frame.locator('.nonogram-cell').nth(2).press('1')
  assert.equal(await frame.locator('.nonogram-cell').nth(2).getAttribute('data-color'), 'blue')
  await frame.locator('.nonogram-cell').nth(2).press('3')
  assert.equal(await frame.locator('.nonogram-cell').nth(2).getAttribute('data-color'), 'green',
    'palette shortcuts 1-8 follow the palette order')
  await frame.locator('.nonogram-cell').nth(2).press('8')
  assert.equal(await frame.locator('.nonogram-cell').nth(2).getAttribute('data-color'), 'green',
    'a shortcut without a palette colour does nothing')
  await frame.locator('.nonogram-cell').nth(2).press('2')
  assert.equal(await frame.locator('.nonogram-cell').nth(2).getAttribute('data-color'), 'orange',
    'a palette color replaces another color')
  await frame.locator('.nonogram-cell').nth(2).press('Delete')
  assert.equal(await frame.locator('.nonogram-cell').nth(2).getAttribute('data-mark'), '0')
  await gameFitsInFrame(frame, 'Color Nonogram phone portrait 393x852')
  // Complete the Color pack level through Auto Solve and check its result/leaderboard.
  await page.getByRole('button', { name: /Auto solve/ }).click()
  result = await readResult()
  assert.deepEqual(result.metrics, [{ label: 'Hints used', value: '0' }])
  assert.equal(await result.overlay.getByRole('button', { name: 'To pack', exact: true }).count(), 1)
  const blueEggSave = (await waitForSave('nonograms-color-1', value => value.completed, 'completed Blue Egg save')).data
  const blueEggBoard = await waitForBoardRow('level:nonograms-color-1:1', row => row.level?.id === 'nonograms-color-1',
    'Blue Egg leaderboard')
  assert.equal(blueEggBoard.row.value, blueEggSave.elapsedMs)
  assert.equal(blueEggBoard.board.board?.variation, undefined, 'pack level boards use level metadata, not palette metadata')
  await result.overlay.getByRole('button', { name: 'To pack', exact: true }).tap()
  await page.locator('#stop-1 .pack-mini-standings [data-you="true"]').waitFor({ timeout: 10_000 })

  // -------------------------------------------------------------------------
  // 5. Test-only fixture packs: hints:false, no-hint/conflict ephemeral hints,
  //    hideClueConflicts (timeTrial is checked with the timer setting off).
  // -------------------------------------------------------------------------
  console.info('Nonograms smoke: fixture pack rules and ephemeral hints')
  frame = await openPack('Smoke Hintless', 'One Line')
  assert.equal(await frame.locator('.cds-gameplay-header-subtitle').innerText(), 'Smoke Hintless · One Line · 5 × 5')
  assert.equal(await frame.locator('.cds-hint-trigger').count(), 0, 'the hints:false pack rule hides the Hint trigger')
  assert.equal(await frame.locator('.play-controls').innerText().then(text => /\bHint\b/.test(text)), false)
  await page.getByRole('button', { name: /Auto solve/ }).click()
  result = await readResult()
  assert.equal(result.metrics.some(metric => metric.label === 'Hints used'), false,
    'the hints:false pack rule omits the Hints used metric')
  assert.equal(await result.overlay.getByRole('button', { name: 'To pack', exact: true }).count(), 1)
  await result.overlay.getByRole('button', { name: 'To pack', exact: true }).tap()
  await page.locator('#stop-1 .pack-mini-standings [data-you="true"]').waitFor({ timeout: 10_000 })

  frame = await openPack('Smoke No-hint', 'Permutation')
  const nohintCells = frame.locator('.nonogram-cell')
  assert.equal(await nohintCells.count(), 25)
  assert.equal(await frame.locator('.nonogram-row-clue').first().innerText().then(text => text.trim()), '1')
  // A board where every line has multiple placements and none is forced has no hint.
  await frame.locator('.cds-hint-trigger').click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'No hint available')
  assert.match((await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' '),
    /No line can force a square from the current marks\. Check your blank marks or try a different line\./)
  assert.equal(await page.locator('.cds-hint-dots .cds-hint-dot').count(), 0, 'a none hint is not progressive')
  assert.equal(await page.locator('.cds-hint-ring').count(), 0)
  assert.equal(await page.locator('.cds-hint-next').count(), 0)
  assert.equal(await page.locator('.cds-hint-apply').count(), 0)
  assert.equal(await frame.locator('.cds-hint-trigger').getAttribute('aria-disabled'), null,
    'a none hint starts no cooldown')
  assert.equal(await readLocalSave('smoke-nohint'), undefined, 'none hints do not create usage or a save')
  await frame.locator('.nonogram-cell').first().press('Escape')
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  // A conflicting board reports the conflicting line instead of a deduction.
  await nohintCells.nth(0).tap()
  await nohintCells.nth(1).tap()
  await page.waitForTimeout(500)
  assert.equal(await frame.locator('.nonogram-row-clue').first().getAttribute('data-conflict'), 'true')
  await frame.locator('.cds-hint-trigger').click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'Resolve the conflict')
  assert.match((await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' '),
    /The marks in row 1 no longer fit its clues\. Undo a mark in the highlighted line\./)
  assert.equal(await frame.locator('.nonogram-cell[data-hint-cell="true"]').count(), 5)
  assert.equal(await frame.locator('.nonogram-cell[data-hint-line="true"]').count(), 5)
  assert.equal(await page.locator('.cds-hint-dots .cds-hint-dot').count(), 0)
  assert.equal(await page.locator('.cds-hint-ring').count(), 0)
  await page.waitForTimeout(500)
  const conflictSave = await readLocalSave('smoke-nohint')
  assert.ok(conflictSave, 'the conflicting marks are saved')
  assert.equal(conflictSave.hintsUsed, undefined, 'a conflict hint does not count as a hint use')
  assert.equal(conflictSave.hintCooldownUntil, undefined, 'a conflict hint starts no cooldown')
  assert.equal(conflictSave.hintState, undefined, 'a conflict hint is ephemeral')
  const conflictText = (await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' ').trim()
  // Like deduction hints, an open ephemeral message is left untouched by a move
  // (here an undo fixing the conflict) and by pressing Hint.
  await frame.getByRole('button', { name: 'Undo', exact: true }).tap()
  await frame.waitForFunction(() => document.querySelectorAll('.nonogram-cell')[1]?.dataset.mark === '0')
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'a move leaves the open conflict hint untouched')
  assert.equal((await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' ').trim(), conflictText)
  assert.equal(await frame.locator('.nonogram-cell[data-hint-line="true"]').count(), 5)
  await frame.locator('.cds-hint-trigger').click()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await frame.locator('.cds-hint-trigger.is-shaking').count(), 0)
  assert.equal(await page.locator('.cds-hint-panel').count(), 1)
  await frame.locator('.nonogram-cell').first().press('Escape')
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  // Closing discards the ephemeral message; the next Hint evaluates fresh (none).
  await frame.getByRole('button', { name: 'Undo', exact: true }).tap()
  await frame.waitForFunction(() => [...document.querySelectorAll('.nonogram-cell')].every(cell => cell.dataset.mark === '0'))
  await frame.locator('.cds-hint-trigger').click()
  await page.locator('.cds-hint-panel').waitFor()
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'No hint available')
  await frame.locator('.nonogram-cell').first().press('Escape')
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  // Ephemeral hints are not persisted across leaving and resuming the level.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Resume Permutation', exact: true }).waitFor({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Resume Permutation', exact: true }).click()
  frame = await runtimeFrame()
  await page.waitForTimeout(500)
  assert.equal(await page.locator('.cds-hint-panel').count(), 0, 'ephemeral hints are not restored')
  await frame.locator('.cds-hint-trigger').click()
  await page.locator('.cds-hint-panel').waitFor()
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'No hint available')
  await frame.locator('.nonogram-cell').first().press('Escape')
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })

  await page.goto(origin + '/games/nonograms/packs', { waitUntil: 'domcontentloaded' })
  await page.getByRole('link', { name: 'Open Painted Aviary pack' }).waitFor()

  // -------------------------------------------------------------------------
  // 6. Play Seed: validation, repeated preparation, historical v1/v2 codes,
  //    and sharing the replayed levels back to their historical payloads.
  // -------------------------------------------------------------------------
  console.info('Nonograms smoke: Play Seed validation and historical codes')
  await page.goto(origin + '/games/nonograms/seed', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Seed code').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Load seed' }).count(), 0)
  assert.equal(await page.locator('.seed-board-settings').count(), 0)
  assert.equal(await page.locator('.seed-board-fields').count(), 0)
  assert.equal(await page.getByText('Play options', { exact: true }).count(), 0)
  await page.getByLabel('Seed code').fill('AVS1.broken')
  await page.getByText('This seed code is invalid.').waitFor()
  const encodeCode = payload => 'AVS1.' + Buffer.from(JSON.stringify(payload)).toString('base64url')
  await page.getByLabel('Seed code').fill(encodeCode({ game: 'zip', version: 1, seed: 'wrong-game', board: {}, options: {} }))
  await page.getByText('This seed code is for a different game.').waitFor()
  await page.getByLabel('Seed code').fill(formatSeedCode({
    game: 'nonograms', version: 3, seed: 'unsupported-version', board: { difficulty: 'Medium' }, options: {},
  }))
  await page.getByText('This seed code uses an unsupported version.').waitFor({ timeout: 10_000 })
  await page.getByLabel('Seed code').fill(formatSeedCode({
    game: 'nonograms', version: 2, seed: '22222222-2222-4222-8222-222222222222',
    board: { difficulty: 'Easy', size: 5 }, options: {},
  }))
  await page.getByText('This seed code uses a board setting this game cannot generate.').waitFor()
  await page.getByLabel('Seed code').fill(formatSeedCode({
    game: 'nonograms', version: 1, seed: '11111111-1111-4111-8111-111111111111',
    board: { difficulty: 'Easy' }, options: {},
  }))
  await page.getByText('This seed code uses a board setting this game cannot generate.').waitFor()
  for (const fixture of [V1_CLASSIC, V1_COLOR, V2_EASY]) {
    await page.goto(origin + '/games/nonograms/seed', { waitUntil: 'domcontentloaded' })
    await page.getByLabel('Seed code').fill(fixture.code)
    if (fixture === V2_EASY) {
      // Re-entering the same normalized code must prepare again rather than stick.
      await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
      await page.locator('.seed-result').waitFor()
      await page.getByLabel('Seed code').fill('  ' + fixture.code + '  ')
      await page.locator('.seed-result').waitFor({ state: 'detached' })
      await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
    } else {
      await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
      await page.locator('.seed-result').waitFor()
    }
    assert.match(await page.locator('.seed-result').innerText(), new RegExp(fixture.title + '[\\s\\S]*' + fixture.difficulty))
    assert.equal(await readLocalSave(fixture.id), undefined, 'preparing a Play Seed creates no attempt before Start')
    await page.getByRole('button', { name: 'Start puzzle' }).click()
    frame = await runtimeFrame()
    assert.equal(await frame.locator('.nonogram-cell').count(), 25, fixture.title + ' replays a 5x5 board')
    assert.equal(await frame.locator('.nonogram-board').getAttribute('data-color'),
      fixture.color ? 'true' : null)
    if (fixture.color) {
      assert.equal(await frame.locator('.nonogram-palette .nonogram-color').count(), 2)
      assert.equal(await frame.locator('.cds-gameplay-header-subtitle').innerText(), 'Quick Play · Easy · 5 × 5 · 2 colors')
    } else {
      assert.equal(await frame.locator('.cds-gameplay-header-subtitle').innerText(), 'Quick Play · Easy · 5 × 5')
    }
    const replayed = await waitForLevel(level => level.id === fixture.id, fixture.title + ' replayed level')
    assert.deepEqual(replayed.content, fixture.content, fixture.title + ' replays its exact historical board')
    assert.equal(replayed.generatorVersion, fixture.generatorVersion)
    assert.equal(replayed.title, fixture.title)
    // Sharing the replayed level reproduces the historical code exactly.
    const replayedCode = await openShareModal()
    assert.equal(replayedCode, fixture.code, fixture.title + ' shares its historical payload')
    await closeShareModal()
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await page.getByLabel('Seed code').waitFor({ timeout: 15_000 })
  }
  assert.equal(quickPlayRequests.length, 0)

  // -------------------------------------------------------------------------
  // 7. V2_EASY hint panel deep flow, Pause/Resume and Reset.
  // -------------------------------------------------------------------------
  console.info('Nonograms smoke: hint panel flow, Pause/Resume and Reset')
  await page.goto(origin + '/games/nonograms/seed', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Seed code').fill(V2_EASY.code)
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  const easy = V2_EASY
  const easyTrigger = frame.locator('.cds-hint-trigger')
  const easyNext = page.locator('.cds-hint-next')
  const easyStage = async () => (await page.locator('.cds-hint-nav .visually-hidden').textContent())?.replace(/\s+/g, ' ').trim()
  const easyPanelText = async () => (await page.locator('.cds-hint-panel').innerText()).replace(/\s+/g, ' ').trim()
  await easyTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'Full line')
  assert.equal(await easyStage(), 'Hint, step 1 of 3')
  assert.equal(await frame.locator('.nonogram-cell[data-hint-line="true"]').count(), 5)
  assert.equal(await frame.locator('.nonogram-cell[data-hint-cell="true"]').count(), 0)
  let easySave = (await waitForSave(easy.id, value => value.hintsUsed === 1, 'V2_EASY stage 1 save')).data
  assert.equal(easySave.hintState?.stage, 1)
  assert.equal(easySave.hintState?.revealed, 1)
  const easyStage1Until = easySave.hintCooldownUntil
  const easyBoardBox = await elementBox(frame.locator('.nonogram-board'))
  const easyControlsBox = await elementBox(frame.locator('.play-controls'))
  // An unrelated move keeps the hint open and does not reset its cooldown.
  await frame.locator('.nonogram-cell').nth(24).tap()
  easySave = (await waitForSave(easy.id, value => value.board[24] === 1, 'V2_EASY unrelated move save')).data
  assert.equal(easySave.hintsUsed, 1)
  assert.equal(easySave.hintCooldownUntil, easyStage1Until)
  assert.equal(easySave.hintState?.open, true)
  await page.locator('.cds-hint-panel').waitFor()
  assert.equal(await easyStage(), 'Hint, step 1 of 3')
  await frame.getByRole('button', { name: 'Undo', exact: true }).tap()
  await frame.waitForFunction(() => document.querySelectorAll('.nonogram-cell')[24]?.dataset.mark === '0')
  await waitForSave(easy.id, value => value.board[24] === 0, 'V2_EASY undo save')
  // Pause freezes cooldown and time; resume continues the same attempt and hint.
  // The hint panel covers the top bar, so pause arrives through visibility and
  // the host hides the panel until it remounts it after resume.
  const easyTimeBefore = await headerTime(frame)
  const easyBeforePause = cooldownRemaining((await waitForSave(easy.id, value => value.hintsUsed === 1, 'V2_EASY pre-pause')).data)
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => element.inert), true,
    'the Pause control is covered and inert while the hint panel is open')
  await pauseGame()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.querySelector('.cartridge-frame-host')?.getAttribute('data-hidden') === 'true')
  await frame.waitForFunction(() => document.querySelector('.nonogram-play')?.dataset.paused === 'true')
  assert.equal(await frame.locator('.nonogram-play').getAttribute('data-paused'), 'true')
  const easyPaused = (await waitForSave(easy.id, value => value.hintCooldownPausedAt !== undefined,
    'V2_EASY paused cooldown')).data
  assert.ok(easyPaused.hintCooldownPausedAt !== undefined)
  const easyPausedRemaining = cooldownRemaining(easyPaused)
  await page.waitForTimeout(2500)
  assert.equal(cooldownRemaining((await waitForSave(easy.id, value => value.hintCooldownPausedAt !== undefined,
    'V2_EASY paused recheck')).data), easyPausedRemaining)
  await resumeGame()
  await page.locator('.cds-hint-panel').waitFor()
  await waitForPanelFocus()
  await page.waitForFunction(() => /Hint available in \d+s/.test(
    document.querySelector('.cds-hint-next')?.getAttribute('aria-label') ?? ''))
  easySave = (await waitForSave(easy.id, value => value.hintCooldownPausedAt === undefined &&
    value.hintCooldownUntil !== easyStage1Until, 'V2_EASY resumed cooldown')).data
  const easyAfterResume = cooldownRemaining(easySave)
  assert.ok(easyAfterResume >= easyBeforePause - 1200,
    'resume does not consume the paused cooldown (' + Math.round(easyBeforePause) + ' -> ' + Math.round(easyAfterResume) + ')')
  assert.ok(easyAfterResume < 7950, 'resume does not reset the cooldown to a fresh stage')
  assert.equal(await easyStage(), 'Hint, step 1 of 3')
  assert.ok(clockSeconds(await headerTime(frame)) - clockSeconds(easyTimeBefore) <= 2,
    'the paused interval does not advance the active timer')
  // Reveal stage two after the cooldown; advancing adds no usage.
  await waitForHintReady(easyNext, 'V2_EASY stage 1 cooldown')
  await easyNext.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'The forced squares')
  assert.equal(await frame.locator('.nonogram-cell[data-hint-cell="true"]').count(), 5)
  easySave = (await waitForSave(easy.id, value => value.hintState?.stage === 2, 'V2_EASY stage 2 save')).data
  assert.equal(easySave.hintsUsed, 1)
  assert.equal(easySave.hintState?.revealed, 2)
  assert.ok(easySave.hintCooldownUntil > easyStage1Until)
  const easyStage2Until = easySave.hintCooldownUntil
  // Revisit the viewed stage and skip forward during cooldown without spending.
  await page.locator('.cds-hint-previous').click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('1 of 3'))
  easySave = (await waitForSave(easy.id, value => value.hintState?.stage === 1 && value.hintState?.revealed === 2,
    'V2_EASY viewed stage save')).data
  assert.equal(easySave.hintsUsed, 1)
  assert.equal(easySave.hintCooldownUntil, easyStage2Until, 'viewing a stage does not reset the cooldown')
  assert.equal(await frame.locator('.nonogram-cell[data-hint-cell="true"]').count(), 0)
  await easyNext.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.equal((await waitForSave(easy.id, value => value.hintsUsed === 1, 'V2_EASY revisit accounting')).data.hintsUsed, 1)
  assert.equal(await easyNext.getAttribute('aria-disabled'), 'true', 'the revisited stage still cools down')
  // Stage three names the square; the player marks it themselves.
  await waitForHintReady(easyNext, 'V2_EASY stage 2 cooldown')
  await easyNext.click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('3 of 3'))
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'The deduction')
  assert.match(await easyPanelText(), /Fill row 1, column 1\./)
  assert.equal(await frame.locator('.nonogram-cell[data-hint-target="true"]').count(), 1)
  assert.equal(await frame.locator('.nonogram-cell[data-hint-target="true"]').getAttribute('data-cell'), '0')
  assert.equal(await page.locator('.cds-hint-panel .cds-hint-apply, .cds-hint-panel button:has-text("Apply")').count(), 0,
    'the hint offers no apply/solve button')
  assert.equal(await frame.locator('.cds-hint-apply, button:has-text("Apply")').count(), 0,
    'the runtime offers no apply/solve button behind the hint either')
  easySave = (await waitForSave(easy.id, value => value.hintState?.stage === 3, 'V2_EASY stage 3 save')).data
  assert.equal(easySave.hintsUsed, 1)
  assert.equal(easySave.hintState?.revealed, 3)
  const easyStage3Until = easySave.hintCooldownUntil
  assert.ok(easyStage3Until > easyStage2Until)
  const easyPanelBeforeMove = await easyPanelText()
  await frame.getByRole('button', { name: 'Fill', exact: true }).tap()
  await frame.locator('.nonogram-cell[data-hint-target="true"]').tap()
  // The first forced square is only part of this deduction: the panel stays
  // open, adds no success feedback and leaves the cooldown untouched.
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'applying the named square keeps the hint open')
  assert.equal(await easyPanelText(), easyPanelBeforeMove, 'applying the named square adds no success feedback')
  await frame.waitForFunction(() => document.querySelectorAll('.nonogram-cell')[0]?.dataset.mark === '1')
  easySave = (await waitForSave(easy.id, value => value.board[0] === 1 && value.hintState?.open === true,
    'V2_EASY partial application save')).data
  assert.equal(easySave.hintsUsed, 1)
  assert.equal(easySave.hintState?.stage, 3)
  assert.equal(easySave.hintCooldownUntil, easyStage3Until, 'applying does not start or reset the cooldown')
  // Dismissing the still-pending hint preserves progression and reopening is free.
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  easySave = (await waitForSave(easy.id, value => value.hintState?.open === false && value.hintState?.stage === 3,
    'V2_EASY dismissed pending hint save')).data
  assert.equal(easySave.hintsUsed, 1, 'dismissing a pending hint does not charge another hint')
  assert.equal(easySave.hintCooldownUntil, easyStage3Until, 'dismissing does not restart the cooldown')
  assert.match(await easyTrigger.getAttribute('aria-label'), /Hint, step 3 of 3/)
  assert.equal(await easyTrigger.getAttribute('aria-disabled'), null, 'a pending dismissed hint can be reopened during cooldown')
  await easyTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await easyStage(), 'Hint, step 3 of 3', 'reopening preserves the progression')
  easySave = (await waitForSave(easy.id, value => value.hintState?.open === true && value.hintState?.stage === 3,
    'V2_EASY reopened hint save')).data
  assert.equal(easySave.hintsUsed, 1)
  assert.equal(easySave.hintCooldownUntil, easyStage3Until)
  // Apply the remaining forced squares. The hint stays open, resolved, with no
  // success feedback and no cooldown change until the player dismisses it.
  const easyForced = easySave.hintState.deduction.forced.filter(cell => cell.index !== 0)
  assert.ok(easyForced.length > 0, 'V2_EASY hint forces more than the named square')
  for (const cell of easyForced) {
    await frame.getByRole('button', { name: cell.value === 1 ? 'Fill' : 'Mark blank', exact: true }).tap()
    await frame.locator('.nonogram-cell').nth(cell.index).tap()
    await waitForSave(easy.id, value => value.board[cell.index] === cell.value, 'V2_EASY forced square save')
  }
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'a fully applied deduction stays open')
  assert.equal(await easyPanelText(), easyPanelBeforeMove, 'completing the deduction adds no success feedback')
  easySave = (await waitForSave(easy.id, value => easyForced.every(cell => value.board[cell.index] === cell.value) &&
    value.hintState?.open === true, 'V2_EASY resolved open hint save')).data
  assert.equal(easySave.hintsUsed, 1)
  assert.equal(easySave.hintCooldownUntil, easyStage3Until, 'applying does not start or reset the cooldown')
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  easySave = (await waitForSave(easy.id, value => value.hintState?.open === false && value.hintState?.stage === 3,
    'V2_EASY dismissed resolved hint save')).data
  assert.equal(easySave.hintsUsed, 1)
  assert.equal(easySave.hintCooldownUntil, easyStage3Until, 'dismissing resolved keeps the cooldown')
  assert.match(await easyTrigger.getAttribute('aria-label'), /Hint, step 3 of 3/)
  assert.equal(await easyTrigger.getAttribute('aria-disabled'), null, 'the closed trigger gives no correctness feedback')
  // Pressing Hint while the remaining cooldown runs evaluates the fully applied
  // deduction: it does not reopen; it clears the old hint and gives cooldown
  // feedback only.
  await easyTrigger.click()
  await frame.locator('.cds-hint-trigger.is-shaking').waitFor({ timeout: 1500 })
  assert.equal(await page.locator('.cds-hint-panel').count(), 0)
  easySave = (await waitForSave(easy.id, value => value.hintState === undefined, 'V2_EASY resolved evaluation save')).data
  assert.equal(easySave.hintsUsed, 1)
  assert.equal(easySave.hintCooldownUntil, easyStage3Until)
  assert.match(await easyTrigger.getAttribute('aria-label'), /Hint available in \d+s/)
  assert.equal(await easyTrigger.getAttribute('aria-disabled'), 'true')
  assert.equal(await frame.locator('.cds-hint-trigger-fill').count(), 1)
  // After the cooldown a fresh hint counts as a second hint.
  await waitForHintReady(easyTrigger, 'V2_EASY post-resolution cooldown')
  await easyTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await easyStage(), 'Hint, step 1 of 3')
  easySave = (await waitForSave(easy.id, value => value.hintsUsed === 2 && value.hintState?.stage === 1,
    'V2_EASY fresh hint save')).data
  const easySecondUntil = easySave.hintCooldownUntil
  const freshPanelText = await easyPanelText()
  // A wrong mark and its undo do not close or change the open hint, and
  // pressing Hint while open only highlights the panel.
  const freshForced = easySave.hintState.deduction.forced[0]
  const wrongValue = freshForced.value === 1 ? 2 : 1
  await frame.getByRole('button', { name: freshForced.value === 1 ? 'Mark blank' : 'Fill', exact: true }).tap()
  await frame.locator('.nonogram-cell').nth(freshForced.index).tap()
  await frame.waitForFunction(({ index, mark }) => document.querySelectorAll('.nonogram-cell')[index]?.dataset.mark === mark,
    { index: freshForced.index, mark: String(wrongValue) })
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'a wrong mark leaves the open hint untouched')
  assert.equal(await easyPanelText(), freshPanelText, 'a wrong mark adds no correctness feedback')
  easySave = (await waitForSave(easy.id, value => value.board[freshForced.index] === wrongValue &&
    value.hintState?.open === true, 'V2_EASY wrong open mark save')).data
  assert.equal(easySave.hintsUsed, 2)
  assert.equal(easySave.hintState?.stage, 1)
  assert.equal(easySave.hintCooldownUntil, easySecondUntil, 'a wrong mark does not restart the cooldown')
  await easyTrigger.click()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await frame.locator('.cds-hint-trigger.is-shaking').count(), 0)
  assert.equal(await easyStage(), 'Hint, step 1 of 3')
  assert.equal(await easyPanelText(), freshPanelText, 'pressing Hint does not change the open deduction')
  await tool('Undo').tap()
  await frame.waitForFunction(({ index }) => document.querySelectorAll('.nonogram-cell')[index]?.dataset.mark === '0',
    { index: freshForced.index })
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'undo leaves the open hint untouched')
  assert.equal(await easyPanelText(), freshPanelText)
  easySave = (await waitForSave(easy.id, value => value.board[freshForced.index] === 0 && value.hintState?.open === true,
    'V2_EASY wrong undo save')).data
  assert.equal(easySave.hintsUsed, 2)
  assert.equal(easySave.hintCooldownUntil, easySecondUntil)
  // Close the pending hint; moves while closed keep the stored previous hint.
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  easySave = (await waitForSave(easy.id, value => value.hintState?.open === false && value.hintState?.stage === 1,
    'V2_EASY dismissed pending fresh hint save')).data
  assert.equal(easySave.hintsUsed, 2)
  assert.equal(easySave.hintCooldownUntil, easySecondUntil)
  // Reset: cancel keeps the board; confirm clears marks/undo and drops the hint
  // while keeping the attempt, elapsed time, hints used and cooldown.
  const resetPrep = frame.locator('.nonogram-cell[data-mark="0"]').first()
  const resetPrepIndex = Number(await resetPrep.getAttribute('data-cell'))
  await resetPrep.tap()
  const resetPrepRow = await waitForSave(easy.id, value => value.board[resetPrepIndex] !== 0, 'V2_EASY reset-prep save')
  const resetPrepMark = resetPrepRow.data.board[resetPrepIndex]
  const beforeResetRow = await readLocalSession(easy.id)
  await page.getByRole('button', { name: 'Reset', exact: true }).tap()
  await page.locator('.platform-modal').waitFor()
  assert.match(await page.locator('.platform-modal').innerText(), /Reset/)
  await page.locator('.platform-modal').getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.locator('.platform-modal').waitFor({ state: 'detached' })
  assert.equal(await frame.locator('.nonogram-cell').nth(0).getAttribute('data-mark'), '1', 'cancel keeps the board')
  assert.equal(await frame.locator('.nonogram-cell').nth(resetPrepIndex).getAttribute('data-mark'), String(resetPrepMark))
  await confirmReset()
  await frame.waitForFunction(() => [...document.querySelectorAll('.nonogram-cell')].every(cell => cell.dataset.mark === '0'))
  const resetRow = await waitForSave(easy.id, value => value.board.every(mark => mark === 0) && value.undo.length === 0,
    'V2_EASY reset save')
  assert.equal(resetRow.id, beforeResetRow.id, 'Reset keeps the same attempt')
  assert.equal(resetRow.data.hintsUsed, 2, 'Reset keeps hints used')
  assert.equal(resetRow.data.hintState, undefined, 'Reset drops the unresolved hint')
  assert.equal(await page.locator('.cds-hint-panel').count(), 0)
  assert.ok(resetRow.data.elapsedMs > 0, 'Reset keeps elapsed time')
  assert.equal(resetRow.data.hintCooldownUntil, beforeResetRow.data.hintCooldownUntil,
    'Reset keeps the remaining hint cooldown deadline')
  assert.equal(resetRow.data.hintCooldownPausedAt, beforeResetRow.data.hintCooldownPausedAt)
  assert.equal(await tool('Undo').isDisabled(), true, 'Reset clears undo history')
  // Reduced-motion and reader conflict cues on the cleared board.
  await frame.getByRole('button', { name: 'Fill', exact: true }).tap()
  const easyRowConflict = () => frame.locator('.nonogram-row-clue').nth(1)
  await frame.locator('.nonogram-cell').nth(5).tap()
  await frame.locator('.nonogram-cell').nth(6).tap()
  await frame.waitForFunction(() => document.querySelectorAll('.nonogram-row-clue')[1]?.dataset.conflict === 'true')
  assert.match(await easyRowConflict().evaluate(element => getComputedStyle(element).animationName), /nonogram-shake/)
  await frame.getByRole('button', { name: 'Undo', exact: true }).tap()
  await frame.getByRole('button', { name: 'Undo', exact: true }).tap()
  await frame.waitForFunction(() => [...document.querySelectorAll('.nonogram-cell')].every(cell => cell.dataset.mark === '0'))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await frame.locator('.nonogram-cell').nth(5).tap()
  await frame.locator('.nonogram-cell').nth(6).tap()
  await frame.waitForFunction(() => document.querySelectorAll('.nonogram-row-clue')[1]?.dataset.conflict === 'true')
  assert.equal(await easyRowConflict().evaluate(element => getComputedStyle(element).animationName), 'none',
    'reduced motion removes the conflict shake')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await frame.getByRole('button', { name: 'Undo', exact: true }).tap()
  await frame.getByRole('button', { name: 'Undo', exact: true }).tap()
  await frame.waitForFunction(() => [...document.querySelectorAll('.nonogram-cell')].every(cell => cell.dataset.mark === '0'))

  // After Reset clears the hint, a fresh hint on the empty board is the full
  // first row. A contradictory mark while it is open leaves the hint untouched;
  // closing it and pressing Hint later evaluates it as no longer relevant and
  // requests a new hint against the conflicted board.
  await waitForHintReady(easyTrigger, 'post-reset hint cooldown')
  await easyTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await easyStage(), 'Hint, step 1 of 3')
  easySave = (await waitForSave(easy.id, value => value.hintsUsed === 3 && value.hintState?.stage === 1,
    'V2_EASY post-reset hint save')).data
  assert.equal(easySave.hintState.deduction.orientation, 'row')
  assert.equal(easySave.hintState.deduction.line, 0, 'the empty V2_EASY board hints the full first row')
  const resetForced = easySave.hintState.deduction.forced[0]
  const resetWrongValue = resetForced.value === 1 ? 2 : 1
  const resetPanelText = await easyPanelText()
  const resetHintUntil = easySave.hintCooldownUntil
  await frame.getByRole('button', { name: resetForced.value === 1 ? 'Mark blank' : 'Fill', exact: true }).tap()
  await frame.locator('.nonogram-cell').nth(resetForced.index).tap()
  await frame.waitForFunction(({ index, mark }) => document.querySelectorAll('.nonogram-cell')[index]?.dataset.mark === mark,
    { index: resetForced.index, mark: String(resetWrongValue) })
  assert.equal(await page.locator('.cds-hint-panel').count(), 1, 'a contradictory mark leaves the open hint untouched')
  assert.equal(await easyPanelText(), resetPanelText, 'a contradictory mark adds no correctness feedback')
  easySave = (await waitForSave(easy.id, value => value.board[resetForced.index] === resetWrongValue &&
    value.hintState?.open === true, 'V2_EASY wrong open save')).data
  assert.equal(easySave.hintsUsed, 3)
  assert.equal(easySave.hintState?.stage, 1)
  assert.equal(easySave.hintCooldownUntil, resetHintUntil)
  await easyTrigger.click()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await frame.locator('.cds-hint-trigger.is-shaking').count(), 0)
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  easySave = (await waitForSave(easy.id, value => value.hintState?.open === false && value.hintState?.stage === 1,
    'V2_EASY dismissed no-longer-relevant hint save')).data
  assert.equal(easySave.hintsUsed, 3)
  assert.equal(easySave.hintCooldownUntil, resetHintUntil)
  await waitForCooldownExpiry(easySave)
  await easyTrigger.click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'Resolve the conflict',
    'a no-longer-relevant deduction is replaced by a new hint request')
  assert.equal(await frame.locator('.nonogram-cell[data-hint-line="true"]').count(), 5)
  easySave = (await waitForSave(easy.id, value => value.hintState === undefined &&
    value.board[resetForced.index] === resetWrongValue, 'V2_EASY no-longer-relevant evaluation save')).data
  assert.equal(easySave.hintsUsed, 3, 'the conflict evaluation does not charge a hint')
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  await tool('Undo').tap()
  await frame.waitForFunction(({ index }) => document.querySelectorAll('.nonogram-cell')[index]?.dataset.mark === '0',
    { index: resetForced.index })

  // -------------------------------------------------------------------------
  // 8. Game settings: persistence, capture, pack/timeTrial and receiver options.
  // -------------------------------------------------------------------------
  console.info('Nonograms smoke: Game settings and captured attempt options')
  await page.goto(origin + '/games/nonograms/settings', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Game settings' }).waitFor()
  assert.match(await page.locator('.game-settings-game').innerText(), /Nonograms/)
  const settingsSwitches = page.locator('.game-settings-row input[role="switch"]')
  assert.equal(await settingsSwitches.count(), 2)
  assert.deepEqual(await page.locator('.game-settings-row').evaluateAll(rows =>
    rows.map(row => row.querySelector('span')?.textContent?.trim())), ['Hints', 'Show timer'])
  assert.ok(await settingsSwitches.evaluateAll(inputs => inputs.every(input => input.checked)))
  const waitForSettingPatch = async (key, value) => {
    const request = await page.waitForRequest(candidate => {
      if (candidate.method() !== 'PATCH' || !candidate.url().endsWith('/api/preferences')) return false
      try {
        return JSON.parse(candidate.postData() ?? '{}').gameSettings?.nonograms?.[key] === value
      } catch {
        return false
      }
    })
    await request.response()
  }
  // A single Game settings toggle must send exactly one preferences PATCH and
  // clear its pending entry (regression: object-valued pending entries used to
  // loop forever after IndexedDB structured cloning).
  const revisionBeforeHintsOff = (await api('/api/progress')).prefs.revision
  const patchesBeforeHintsOff = preferencePatches.length
  const hintsOffPatch = waitForSettingPatch('nonogramHints', false)
  await page.getByRole('switch', { name: 'Hints', exact: true }).uncheck()
  await hintsOffPatch
  await page.waitForTimeout(1000)
  assert.equal(preferencePatches.length - patchesBeforeHintsOff, 1,
    'one Game settings toggle sends exactly one preferences PATCH')
  assert.equal((await api('/api/progress')).prefs.revision, revisionBeforeHintsOff + 1,
    'one Game settings toggle advances the preferences revision by one')
  assert.deepEqual(await pendingPreferenceKeys(), [], 'the sent Game settings patch clears local pending state')
  const revisionBeforeTimerOff = (await api('/api/progress')).prefs.revision
  const patchesBeforeTimerOff = preferencePatches.length
  const timerOffPatch = waitForSettingPatch('nonogramTimer', false)
  await page.getByRole('switch', { name: 'Show timer', exact: true }).uncheck()
  await timerOffPatch
  await page.waitForTimeout(1000)
  assert.equal(preferencePatches.length - patchesBeforeTimerOff, 1,
    'the second Game settings toggle sends exactly one preferences PATCH')
  assert.equal((await api('/api/progress')).prefs.revision, revisionBeforeTimerOff + 1)
  assert.deepEqual(await pendingPreferenceKeys(), [], 'pending state clears after the second toggle')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Game settings' }).waitFor()
  assert.equal(await page.getByRole('switch', { name: 'Hints', exact: true }).isChecked(), false,
    'game settings persist and reload')
  assert.equal(await page.getByRole('switch', { name: 'Show timer', exact: true }).isChecked(), false)
  const storedSettings = await api('/api/progress')
  assert.deepEqual(storedSettings.prefs.data.gameSettings, { nonograms: { nonogramHints: false, nonogramTimer: false } },
    'settings live in the platform-owned gameSettings namespace')
  // The existing V2_EASY attempt keeps the settings it captured.
  await goMenu()
  const capturedRow = page.getByRole('region', { name: 'Continue' }).getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'Resume', exact: true }) })
    .filter({ hasText: /Classic\s+Easy/ }).first()
  await capturedRow.waitFor({ timeout: 15_000 })
  await capturedRow.getByRole('button', { name: 'Resume' }).click()
  frame = await runtimeFrame()
  assert.equal(await frame.locator('.cds-hint-trigger').count(), 1,
    'an existing attempt keeps the Hints setting it captured')
  assert.equal(await frame.locator('.cds-gameplay-header-time').count(), 1,
    'an existing attempt keeps the captured Show timer setting')
  await frame.waitForFunction(() => document.querySelector('.nonogram-play')?.dataset.paused !== 'true')
  assert.equal(await frame.locator('.nonogram-play').getAttribute('data-paused'), null)
  await backToMenu()
  assert.equal(await page.locator('.quick-play-option-switch').count(), 0,
    'Quick Play no longer carries personal gameplay switches')
  // A new Quick Play attempt captures the disabled Hints and Show timer settings.
  const keysBeforeHintsOff = (await readLocalLevels()).map(item => item.key)
  const sessionsBeforeHintsOff = new Set((await readLocalSessions()).map(row => row.id))
  frame = await startQuickPlay({ variation: 'Classic', difficulty: 'Easy' })
  assert.equal(await frame.locator('.cds-hint-trigger').count(), 0,
    'a new attempt captures the disabled Hints setting')
  assert.equal(await frame.locator('.cds-gameplay-header-time').count(), 0,
    'a new attempt captures the disabled Show timer setting')
  await frame.locator('.nonogram-cell').first().tap()
  const hintsOffLevel = await waitForLevel(level => !keysBeforeHintsOff.includes(level.id + ':' + level.revision) &&
    level.generatorVersion === 2, 'hints-off Quick Play level')
  const hintsOffRow = await waitForNewSession(sessionsBeforeHintsOff,
    value => value.level === hintsOffLevel.id, 'hints-off attempt save')
  assert.deepEqual(hintsOffRow.data.playOptions, { nonogramHints: false, nonogramTimer: false })
  await frame.locator('.nonogram-cell').first().tap()
  await page.getByRole('button', { name: /Auto solve/ }).click()
  result = await readResult()
  assert.equal(result.metrics.some(metric => metric.label === 'Hints used'), false,
    'Hints used is omitted when hints are disabled')
  await page.getByRole('button', { name: 'Back to menu', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 15_000 })
  // Sender options in a shared code are ignored: receiver settings are captured.
  const senderOn = await freshFixture('Easy')
  let sessionIds = new Set((await readLocalSessions()).map(row => row.id))
  await page.goto(origin + '/games/nonograms/seed', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Seed code').fill(senderOn.code)
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  assert.equal(await frame.locator('.cds-hint-trigger').count(), 0,
    'receiver Hints off wins over sender options true')
  assert.equal(await frame.locator('.cds-gameplay-header-time').count(), 0,
    'receiver Show timer off wins over sender options true')
  await frame.locator('.nonogram-cell').first().tap()
  const senderAttempt = await waitForNewSession(sessionIds, value => value.level === senderOn.id,
    'receiver-settings attempt save')
  assert.deepEqual(senderAttempt.data.playOptions, { nonogramHints: false, nonogramTimer: false })
  await page.getByRole('button', { name: /Auto solve/ }).click()
  await readResult()
  await page.getByRole('button', { name: 'Back to menu', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 15_000 })
  // Restore personal settings through the Game settings surface.
  await page.goto(origin + '/games/nonograms/settings', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Game settings' }).waitFor()
  const revisionBeforeRestore = (await api('/api/progress')).prefs.revision
  const patchesBeforeRestore = preferencePatches.length
  const hintsOnPatch = waitForSettingPatch('nonogramHints', true)
  await page.getByRole('switch', { name: 'Hints', exact: true }).check()
  await hintsOnPatch
  const timerOnPatch = waitForSettingPatch('nonogramTimer', true)
  await page.getByRole('switch', { name: 'Show timer', exact: true }).check()
  await timerOnPatch
  await page.waitForTimeout(1000)
  assert.equal(preferencePatches.length - patchesBeforeRestore, 2,
    'restoring both Game settings sends exactly two preferences PATCHes')
  assert.equal((await api('/api/progress')).prefs.revision, revisionBeforeRestore + 2)
  assert.deepEqual(await pendingPreferenceKeys(), [], 'restored settings clear local pending state')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Game settings' }).waitFor()
  assert.equal(await page.getByRole('switch', { name: 'Hints', exact: true }).isChecked(), true)
  assert.equal(await page.getByRole('switch', { name: 'Show timer', exact: true }).isChecked(), true)
  // Sender options false are likewise ignored when the receiver has them on.
  const senderOff = await freshFixture('Easy')
  const senderOffCode = formatSeedCode({
    game: 'nonograms', version: 2, seed: senderOff.seed, board: { difficulty: 'Easy' },
    options: { nonogramHints: false, nonogramTimer: false },
  })
  sessionIds = new Set((await readLocalSessions()).map(row => row.id))
  await page.goto(origin + '/games/nonograms/seed', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Seed code').fill(senderOffCode)
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  assert.equal(await frame.locator('.cds-hint-trigger').count(), 1)
  assert.equal(await frame.locator('.cds-gameplay-header-time').count(), 1)
  await frame.locator('.nonogram-cell').first().tap()
  const senderOffAttempt = await waitForNewSession(sessionIds, value => value.level === senderOff.id,
    'receiver-on attempt save')
  assert.deepEqual(senderOffAttempt.data.playOptions, { nonogramHints: true, nonogramTimer: true })
  await page.getByRole('button', { name: /Auto solve/ }).click()
  result = await readResult()
  assert.deepEqual(result.metrics, [{ label: 'Hints used', value: '0' }])
  await page.getByRole('button', { name: 'Back to menu', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 15_000 })
  // timeTrial keeps the timer visible even with Show timer off and reader mode
  // on, and hideClueConflicts suppresses the conflict state and its announcement.
  await page.evaluate(() => localStorage.setItem('aviarium:reader', 'on'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor()
  frame = await openPack('Smoke Rules', 'One Line')
  assert.equal(await frame.locator('.cds-gameplay-header-time').count(), 1,
    'timeTrial shows the timer regardless of Show timer and reader mode')
  assert.equal(await frame.evaluate(() => document.body.classList.contains('reader')), true,
    'reader mode applies to the runtime document')
  await frame.locator('.nonogram-cell').nth(0).tap()
  await frame.locator('.nonogram-cell').nth(1).tap()
  await page.waitForTimeout(500)
  assert.equal(await frame.locator('.nonogram-row-clue').first().getAttribute('data-conflict'), 'false',
    'hideClueConflicts suppresses the clue conflict state')
  assert.notEqual(await frame.locator('.nonogram-row-clue').first().evaluate(element => getComputedStyle(element).animationName),
    'nonogram-shake')
  assert.doesNotMatch(await frame.locator('.nonogram-cell').first().getAttribute('aria-description') ?? '',
    /conflict/i, 'hidden clue conflicts are not announced to assistive technology')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Resume One Line', exact: true }).waitFor({ timeout: 15_000 })
  await page.evaluate(() => localStorage.removeItem('aviarium:reader'))
  await goMenu()
  // Reader mode hides the timer and uses underline conflict cues instead of shake.
  const readerAttempt = await knownFixture('cccccccc-cccc-4ccc-8ccc-000000000007')
  await page.evaluate(() => localStorage.setItem('aviarium:reader', 'on'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor()
  await page.goto(origin + '/games/nonograms/seed', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Seed code').fill(readerAttempt.code)
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  assert.equal(await frame.locator('.cds-gameplay-header-time').count(), 0, 'reader mode hides the timer')
  await frame.locator('.nonogram-cell').nth(5).tap()
  await frame.locator('.nonogram-cell').nth(6).tap()
  await frame.locator('.nonogram-cell').nth(7).tap()
  await frame.waitForFunction(() => document.querySelectorAll('.nonogram-row-clue')[1]?.dataset.conflict === 'true')
  const readerCue = await frame.locator('.nonogram-row-clue').nth(1).evaluate(element => ({
    animation: getComputedStyle(element).animationName,
    underline: getComputedStyle(element).textDecorationLine,
  }))
  assert.equal(readerCue.animation, 'none', 'reader mode removes the conflict shake')
  assert.match(readerCue.underline, /underline/, 'reader mode underlines the conflicting clue')
  await page.getByRole('button', { name: /Auto solve/ }).click()
  await readResult()
  await page.getByRole('button', { name: 'Back to menu', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 15_000 })
  await page.evaluate(() => localStorage.removeItem('aviarium:reader'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor()
  // Legacy flat preference keys are still read when no namespaced value exists.
  const flatContext = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 393, height: 852 },
    isMobile: true, hasTouch: true })
  await flatContext.addCookies([{ name: 'aviarium-test', value: flatToken, url: origin }])
  const flatPatch = await flatContext.request.patch(origin + '/api/preferences', {
    headers: { Origin: origin }, data: { nonogramHints: false, nonogramTimer: false },
  })
  assert.equal(flatPatch.status(), 200)
  const flatPage = await flatContext.newPage()
  const flatProgress = flatPage.waitForResponse(response => response.url().endsWith('/api/progress') &&
    response.request().method() === 'GET').catch(() => undefined)
  await flatPage.goto(origin + '/games/nonograms', { waitUntil: 'domcontentloaded' })
  await flatProgress
  await flatPage.waitForTimeout(600)
  await flatPage.reload({ waitUntil: 'domcontentloaded' })
  await flatPage.getByRole('heading', { name: 'Quick Play' }).waitFor()
  await flatPage.getByRole('button', { name: 'Start puzzle', exact: true }).click()
  const flatHandle = await flatPage.waitForSelector('.cartridge-stage iframe.cartridge-frame',
    { state: 'attached', timeout: 20_000 })
  const flatFrame = await flatHandle.contentFrame()
  await flatFrame.locator('.nonogram-play').waitFor({ timeout: 20_000 })
  assert.equal(await flatFrame.locator('.cds-hint-trigger').count(), 0,
    'legacy flat nonogramHints=false is read as a fallback')
  assert.equal(await flatFrame.locator('.cds-gameplay-header-time').count(), 0,
    'legacy flat nonogramTimer=false is read as a fallback')
  await flatContext.close()
  // Complete the V2_EASY attempt: Hints used reflects the three requested hints
  // (including the post-reset hint whose evaluation produced conflict) and the
  // quick:easy board records the run.
  await goMenu()
  const easyContinue = page.getByRole('region', { name: 'Continue' }).getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'Resume', exact: true }) })
    .filter({ hasText: /Classic\s+Easy/ }).first()
  await easyContinue.waitFor({ timeout: 15_000 })
  await easyContinue.getByRole('button', { name: 'Resume' }).click()
  frame = await runtimeFrame()
  assert.equal(await frame.locator('.cds-hint-trigger').count(), 1)
  const easyBeforeSolveBoard = await pageElementBox(frame.locator('.nonogram-board'))
  const easyBeforeSolveControls = await pageElementBox(frame.locator('.play-controls'))
  await page.getByRole('button', { name: /Auto solve/ }).click()
  result = await readResult()
  assert.deepEqual(result.metrics, [{ label: 'Hints used', value: '3' }])
  assert.equal(await result.overlay.getByRole('button', { name: 'New game', exact: true }).count(), 1)
  await page.locator('.result-leaderboard').waitFor({ timeout: 10_000 })
  assertSameBox(easyBeforeSolveBoard, await pageElementBox(frame.locator('.nonogram-board')), 'completed V2_EASY board')
  assertSameBox(easyBeforeSolveControls, await pageElementBox(frame.locator('.play-controls')), 'completed V2_EASY controls')
  assert.equal(await frame.locator('.nonogram-cell').evaluateAll(buttons => buttons.every(button => button.disabled)), true)
  assert.equal(await frame.locator('.play-controls button').evaluateAll(buttons => buttons.every(button => button.disabled)), true)
  await waitForSave(easy.id, value => value.completed, 'completed V2_EASY save')
  await waitForBoardRow('quick:easy', row => row.level?.id !== undefined, 'quick:easy leaderboard')
  await page.getByRole('button', { name: 'Back to menu', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 15_000 })

  // -------------------------------------------------------------------------
  // 9. Offline: cached package Quick Play, Play Seed, save/hint persistence and
  //    legacy `aviarium-game-nonograms` download-cache migration.
  // -------------------------------------------------------------------------
  console.info('Nonograms smoke: offline package, hint persistence and legacy cache migration')
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), { timeout: 20_000 })
  async function nonogramPackageCaches() {
    return page.evaluate(async () => {
      const names = (await caches.keys()).filter(name => name.startsWith('aviarium-game-nonograms-'))
      return Promise.all(names.map(async name => {
        const cache = await caches.open(name)
        return {
          name,
          packageInfo: Boolean(await cache.match('/__cartridge-package')),
          lastPlayed: await cache.match('/__aviarium/last-played').then(match => match?.text()),
        }
      }))
    })
  }
  async function waitForPackage(label = 'Nonogram package installation') {
    const deadline = Date.now() + 25_000
    let found
    while (Date.now() < deadline) {
      found = (await nonogramPackageCaches()).find(entry => entry.packageInfo && entry.lastPlayed !== undefined)
      if (found) return found
      await delay(200)
    }
    throw new Error('Timed out waiting for ' + label)
  }
  await waitForPackage()
  async function swCheck() {
    return page.evaluate(() => new Promise(resolve => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = event => { port1.close(); resolve(event.data) }
      navigator.serviceWorker.controller.postMessage({ operation: 'check' }, [port2])
    }))
  }
  async function makeAttemptWithHint(code, levelId) {
    await page.goto(origin + '/games/nonograms/seed', { waitUntil: 'domcontentloaded' })
    try {
      await page.getByLabel('Seed code').waitFor({ timeout: 8000 })
    } catch {
      // A freshly opened page can still be hydrating the session/shell; one reload settles it.
      await page.reload({ waitUntil: 'domcontentloaded' })
      await page.getByLabel('Seed code').waitFor({ timeout: 20_000 })
    }
    await page.getByLabel('Seed code').fill(code)
    await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Start puzzle' }).click()
    const attemptFrame = await runtimeFrame()
    await attemptFrame.locator('.cds-hint-trigger').click()
    await page.locator('.cds-hint-panel').waitFor()
    await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
    await waitForSave(levelId, value => value.hintsUsed === 1, 'hint attempt save ' + levelId)
    return attemptFrame
  }
  // Persistence attempt: advance to stage two, view stage one, then close the app.
  let persistFrame = await makeAttemptWithHint(codes.persist, V2_MEDIUM.id)
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'Only one placement')
  assert.equal(await persistFrame.locator('.nonogram-cell[data-hint-line="true"]').count(), 10)
  assert.equal(await persistFrame.locator('.nonogram-cell[data-hint-cell="true"]').count(), 0)
  await waitForHintReady(page.locator('.cds-hint-next'), 'persist stage 1 cooldown')
  await page.locator('.cds-hint-next').click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'The forced squares')
  assert.equal(await persistFrame.locator('.nonogram-cell[data-hint-cell="true"]').count(), 10)
  const persistStage2 = (await waitForSave(V2_MEDIUM.id, value => value.hintState?.stage === 2, 'persist stage 2 save')).data
  assert.equal(persistStage2.hintState?.revealed, 2)
  assert.equal(persistStage2.hintState?.open, true)
  assert.equal(persistStage2.hintsUsed, 1)
  const persistCooldown = persistStage2.hintCooldownUntil
  const persistRemaining = cooldownRemaining(persistStage2)
  await page.locator('.cds-hint-previous').click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('1 of 3'))
  const persistOpenSave = (await waitForSave(V2_MEDIUM.id, value => value.hintState?.stage === 1 &&
    value.hintState?.revealed === 2 && value.hintState?.open === true, 'persist open-stage save')).data
  assert.equal(persistOpenSave.hintCooldownUntil, persistCooldown, 'viewing a stage does not reset the cooldown')
  // Historical attempt: a save created without hint state (after stripping the
  // game-owned fields offline) must restore no invented hint.
  await page.close()
  page = await context.newPage()
  watchPage(page)
  await makeAttemptWithHint(codes.history, V1_HARD.id)
  await page.close()
  page = await context.newPage()
  watchPage(page)
  // Go offline and reopen the app from the cached package/shell.
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), { timeout: 20_000 })
  await page.getByRole('heading', { name: 'Game library' }).waitFor({ timeout: 20_000 })
  await context.setOffline(true)
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-offline'))
  await page.goto(origin + '/games/nonograms', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 20_000 })
  // Strip the historical attempt's game-owned hint fields while offline.
  await page.evaluate(async levelId => {
    const request = indexedDB.open('aviarium')
    const database = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error)
    })
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('sessions', 'readwrite')
      const store = transaction.objectStore('sessions')
      const read = store.getAll()
      read.onsuccess = () => {
        for (const row of read.result) {
          if (row.data?.game !== 'nonograms' || row.data?.level !== levelId) continue
          const data = { ...row.data }
          delete data.hintState
          delete data.hintCooldownUntil
          delete data.hintCooldownPausedAt
          store.put({ ...row, data, dirty: true })
        }
      }
      transaction.oncomplete = resolve
      transaction.onerror = () => reject(transaction.error)
    })
    database.close()
  }, V1_HARD.id)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 20_000 })
  const historyContinue = page.getByRole('region', { name: 'Continue' }).getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'Resume', exact: true }) })
    .filter({ hasText: /Random puzzle\s+Hard/ }).first()
  await historyContinue.waitFor({ timeout: 15_000 })
  await historyContinue.getByRole('button', { name: 'Resume' }).click()
  frame = await runtimeFrame()
  assert.equal(await page.locator('.cds-hint-panel').count(), 0,
    'a historical save without hintState restores no hint panel')
  assert.equal(await frame.locator('.cds-hint-trigger').getAttribute('aria-expanded'), 'false')
  assert.equal(await frame.locator('.cds-hint-trigger-fill').count(), 0, 'no invented cooldown is restored')
  assert.match(await frame.locator('.cds-hint-trigger').getAttribute('aria-label'), /^Hint$|Hint available/)
  const historySave = await waitForSave(V1_HARD.id, value => value.hintsUsed === 1, 'historical save after strip')
  assert.equal(historySave.data.hintState, undefined)
  await frame.locator('.cds-hint-trigger').click()
  await page.locator('.cds-hint-panel').waitFor()
  await page.locator('.cds-hint-panel.is-glowing').waitFor({ timeout: 1500 })
  assert.equal(await page.locator('.cds-hint-panel-head h2').innerText(), 'Only one placement')
  const freshHistoryHint = (await waitForSave(V1_HARD.id, value => value.hintsUsed === 2, 'fresh historical hint save')).data
  assert.equal(freshHistoryHint.hintState?.stage, 1)
  await frame.locator('.nonogram-cell').first().press('Escape')
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 15_000 })
  // Persistence attempt: full close and offline reopen restores the open panel,
  // viewed stage, usage and remaining cooldown without charging or resetting.
  await page.goto(origin + '/games/nonograms', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 20_000 })
  const persistContinue = page.getByRole('region', { name: 'Continue' }).getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'Resume', exact: true }) })
    .filter({ hasText: /Classic\s+Medium/ }).first()
  await persistContinue.waitFor({ timeout: 15_000 })
  await persistContinue.getByRole('button', { name: 'Resume' }).click()
  frame = await runtimeFrame()
  await page.locator('.cds-hint-panel').waitFor({ timeout: 10_000 })
  assert.equal(await page.locator('.cds-hint-nav .visually-hidden').textContent().then(text => text.trim()), 'Hint, step 1 of 3',
    'the open panel and viewed stage are restored')
  assert.equal(await frame.locator('.nonogram-cell[data-hint-line="true"]').count(), 10)
  assert.equal(await frame.locator('.nonogram-cell[data-hint-cell="true"]').count(), 0)
  const reopenedSave = (await waitForSave(V2_MEDIUM.id, value => value.hintState?.open === true &&
    value.hintState?.stage === 1 && value.hintState?.revealed === 2, 'reopened persistence save')).data
  assert.equal(reopenedSave.hintsUsed, 1)
  const reopenedRemaining = cooldownRemaining(reopenedSave)
  assert.ok(reopenedRemaining <= persistRemaining + 800, 'reopening does not reset the cooldown')
  assert.equal(await frame.locator('.cds-gameplay-header-time').count(), 1,
    'the persisted attempt kept its captured Show timer setting')
  await page.locator('.cds-hint-next').click()
  await page.waitForFunction(() => document.querySelector('.cds-hint-nav .visually-hidden')?.textContent?.includes('2 of 3'))
  assert.equal(await frame.locator('.nonogram-cell[data-hint-cell="true"]').count(), 10,
    'the previously unlocked stage is immediately available after restart')
  const revisitedPersistSave = (await waitForSave(V2_MEDIUM.id, value => value.hintState?.stage === 2, 'revisited persistence save')).data
  assert.equal(revisitedPersistSave.hintsUsed, 1, 'revisiting the unlocked stage does not spend another hint')
  assert.ok(cooldownRemaining(revisitedPersistSave) <= reopenedRemaining + 800, 'revisiting does not restart the cooldown')
  await page.getByRole('button', { name: 'Close hint' }).click()
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  const dismissedPersistence = (await waitForSave(V2_MEDIUM.id, value => value.hintState?.open === false,
    'dismissed persistence save')).data
  assert.equal(dismissedPersistence.hintsUsed, 1)
  await page.close()
  page = await context.newPage()
  watchPage(page)
  await page.goto(origin + '/games/nonograms', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 20_000 })
  const persistContinue2 = page.getByRole('region', { name: 'Continue' }).getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'Resume', exact: true }) })
    .filter({ hasText: /Classic\s+Medium/ }).first()
  await persistContinue2.getByRole('button', { name: 'Resume' }).click()
  frame = await runtimeFrame()
  await page.waitForTimeout(500)
  assert.equal(await page.locator('.cds-hint-panel').count(), 0, 'a dismissed panel stays dismissed after restart')
  await frame.locator('.cds-hint-trigger').click()
  await page.locator('.cds-hint-panel').waitFor()
  assert.equal(await page.locator('.cds-hint-nav .visually-hidden').textContent().then(text => text.trim()), 'Hint, step 2 of 3',
    'reopening restores the previously viewed stage')
  const afterReopenSave = (await waitForSave(V2_MEDIUM.id, value => value.hintState?.open === true,
    'reopened dismissed hint save')).data
  assert.equal(afterReopenSave.hintsUsed, 1, 'reopening a dismissed hint does not spend another hint')
  assert.ok(cooldownRemaining(afterReopenSave) <= reopenedRemaining + 1200,
    'reopening a dismissed hint does not restart the cooldown')
  await frame.locator('.nonogram-cell').first().press('Escape')
  await page.locator('.cds-hint-panel').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 15_000 })
  // Offline Quick Play and Play Seed both generate from the cached package.
  await page.goto(origin + '/games/nonograms', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 20_000 })
  const offlineKeys = (await readLocalLevels()).map(item => item.key)
  const offlineQuick = await startQuickPlay({ variation: 'Classic', difficulty: 'Hard' })
  await offlineQuick.locator('.nonogram-cell').first().tap()
  assert.equal(await offlineQuick.locator('.nonogram-cell').first().getAttribute('data-mark'), '1')
  const offlineQuickLevel = await waitForLevel(level => !offlineKeys.includes(level.id + ':' + level.revision) &&
    level.generatorVersion === 2 && level.title === 'Classic' && level.difficulty === 'Hard',
  'offline Quick Play level')
  assert.ok([10, 15].includes(offlineQuickLevel.content.rows.length))
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 15_000 })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 20_000 })
  const offlineQuickContinue = page.getByRole('region', { name: 'Continue' }).getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'Resume', exact: true }) })
    .filter({ hasText: /Classic\s+Hard/ }).first()
  await offlineQuickContinue.getByRole('button', { name: 'Resume' }).click()
  frame = await runtimeFrame()
  assert.equal(await frame.locator('.nonogram-cell').first().getAttribute('data-mark'), '1',
    'offline Quick Play resume restores its marks')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 15_000 })
  const offlineSeed = await freshFixture('Easy')
  await page.goto(origin + '/games/nonograms/seed', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Seed code').fill(offlineSeed.code)
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  assert.equal(await frame.locator('.nonogram-cell').count(), 25)
  assert.deepEqual(await frameClues(frame), {
    rows: (offlineSeed.content.rows).map(runs => runs.join(' ')),
    columns: (offlineSeed.content.columns).map(runs => runs.join(' ')),
  }, 'offline Play Seed replays the exact board from the cached worker')
  await frame.locator('.nonogram-cell').first().tap()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByLabel('Seed code').waitFor({ timeout: 15_000 })
  assert.equal(errors.length, 0, 'offline runtime pages report no script errors: ' + errors.join('; '))
  // Back online: queued offline saves sync.
  await context.setOffline(false)
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-offline'))
  await page.goto(origin + '/games/nonograms', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 20_000 })
  for (const [label, levelId] of [['persist', V2_MEDIUM.id], ['history', V1_HARD.id],
    ['offline Quick Play', offlineQuickLevel.id], ['offline Play Seed', offlineSeed.id]]) {
    const deadline = Date.now() + 25_000
    let synced = false
    while (Date.now() < deadline && !synced) {
      const progress = await api('/api/progress')
      synced = progress.sessions.some(session => session.data?.level === levelId)
      if (!synced) await delay(300)
    }
    assert.ok(synced, 'the offline ' + label + ' save syncs after reconnecting')
  }
  // Legacy `aviarium-game-nonograms` download cache migrates to the package on
  // an online check; an offline check leaves it untouched until the app is online.
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Game library' }).waitFor({ timeout: 20_000 })
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), { timeout: 20_000 })
  const legacyPlayedAt = Date.now() - 60_000
  await page.evaluate(async playedAt => {
    for (const name of await caches.keys()) if (name.startsWith('aviarium-game-nonograms')) await caches.delete(name)
    const legacy = await caches.open('aviarium-game-nonograms')
    await legacy.put('/__aviarium/last-played', new Response(String(playedAt)))
    await legacy.put('/assets/Player-legacy.js', new Response('legacy player'))
  }, legacyPlayedAt)
  assert.equal(await page.evaluate(async () => (await caches.keys()).some(name => name.startsWith('aviarium-game-nonograms-'))),
    false, 'no package cache exists before migration')
  await context.setOffline(true)
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-offline'))
  await swCheck()
  await page.waitForTimeout(600)
  assert.equal(await page.evaluate(() => caches.has('aviarium-game-nonograms')), true,
    'an offline check keeps the legacy Nonogram download')
  assert.equal(await page.evaluate(async () => (await caches.keys()).some(name => name.startsWith('aviarium-game-nonograms-'))),
    false, 'offline migration does not install a partial package')
  await context.setOffline(false)
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-offline'))
  await swCheck()
  const migrated = await waitForPackageOn(page, 'legacy Nonogram cache migration')
  assert.equal(migrated.lastPlayed, String(legacyPlayedAt), 'the migrated package keeps the legacy last-played time')
  assert.equal(await page.evaluate(() => caches.has('aviarium-game-nonograms')), false,
    'the legacy cache is deleted after the package is stored')
  // The migrated package serves offline Quick Play after a fresh offline load.
  await context.setOffline(true)
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-offline'))
  await page.goto(origin + '/games/nonograms', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 20_000 })
  const migratedFrame = await startQuickPlay({ variation: 'Classic', difficulty: 'Medium' })
  await migratedFrame.locator('.nonogram-cell').first().tap()
  assert.equal(await migratedFrame.locator('.nonogram-cell').first().getAttribute('data-mark'), '1')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 15_000 })
  await context.setOffline(false)
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-offline'))
  assert.equal(quickPlayRequests.length, 0, 'Quick Play never posts to the server quick-play endpoint')

  // A browser that blocks Blob workers (restricted Firefox/WebKit settings,
  // extensions or older engines) must still prepare Quick Play through the
  // deterministic main-thread fallback.
  const blockedWorkerContext = await browser.newContext({ serviceWorkers: 'allow',
    viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true })
  await blockedWorkerContext.addInitScript(() => {
    Object.defineProperty(window, 'Worker', {
      configurable: true,
      value: class BlockedWorker { constructor() { throw new Error('worker_blocked') } },
    })
  })
  const blockedWorkerPage = await blockedWorkerContext.newPage()
  await blockedWorkerPage.goto(origin + '/games/nonograms', { waitUntil: 'domcontentloaded' })
  await blockedWorkerPage.getByRole('button', { name: 'Start puzzle', exact: true }).click()
  const blockedWorkerHandle = await blockedWorkerPage.waitForSelector(
    '.cartridge-stage iframe.cartridge-frame', { state: 'attached', timeout: 20_000 })
  const blockedWorkerFrame = await blockedWorkerHandle.contentFrame()
  await blockedWorkerFrame.locator('.nonogram-play').waitFor({ timeout: 20_000 })
  assert.equal(await blockedWorkerFrame.locator('.cds-gameplay-header-subtitle').innerText(),
    'Quick Play · Medium · 10 × 10', 'Quick Play prepares on the main thread when workers are blocked')
  await blockedWorkerContext.close()

  // Dutch copy and live language switching on the guide and in the runtime.
  await page.getByRole('button', { name: /Account menu/ }).first().click()
  await page.getByRole('button', { name: 'Account settings', exact: true }).click()
  await page.getByRole('combobox', { name: 'Language', exact: true }).click()
  await page.getByRole('option', { name: 'Nederlands', exact: true }).click()
  // The selected locale can relabel the dialog's close button immediately.
  await page.getByRole('button', { name: /^(Close|Sluiten)$/, exact: true }).click()
  await page.waitForFunction(() => document.documentElement.lang === 'nl')
  await page.getByRole('heading', { name: 'Snel spelen' }).waitFor({ timeout: 15_000 })
  await page.goto(origin + '/games/nonograms/how-to', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Zo speel je Nonograms' }).waitFor({ timeout: 20_000 })
  await page.getByRole('heading', { name: 'Het doel' }).waitFor()
  const dutchGuideHandle = await page.waitForSelector(
    '.cartridge-guide-example[data-demo="goal"] iframe.cartridge-frame', { state: 'attached', timeout: 20_000 })
  const dutchGuide = await dutchGuideHandle.contentFrame()
  assert.ok(dutchGuide)
  await dutchGuide.locator('.nonogram-guide-runtime').waitFor({ timeout: 20_000 })
  assert.equal(await dutchGuide.getByRole('group', { name: 'Nonogram-oefenbord' }).count(), 1,
    'the Dutch guide announces the localized practice board')
  assert.equal(await dutchGuide.getByRole('button', { name: 'Vullen', exact: true }).count(), 1)
  assert.equal(await dutchGuide.getByRole('button', { name: 'Leeg markeren', exact: true }).count(), 1)
  const dutchRow = dutchGuide.getByRole('group', { name: 'Rij 1, aanwijzingen 2, 1', exact: true })
  const dutchSquare = column => dutchRow.getByRole('button', { name: new RegExp('^Kolom ' + column + ',') })
  await dutchSquare(5).tap()
  await dutchGuide.getByText('Bekijk de onderstreepte kolomaanwijzingen.', { exact: false }).waitFor()
  await dutchGuide.getByRole('button', { name: 'Voorbeeld opnieuw', exact: true }).tap()
  // Dutch runtime controls and header.
  await page.goto(origin + '/games/nonograms', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Snel spelen' }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Puzzel starten', exact: true }).click()
  frame = await runtimeFrame()
  assert.match(await frame.locator('.cds-gameplay-header-subtitle').innerText(),
    /^Snel spelen · Gemiddeld · 10 × 10$/)
  assert.equal(await frame.getByRole('button', { name: 'Vullen', exact: true }).count(), 1)
  assert.equal(await frame.getByRole('button', { name: 'Leeg markeren', exact: true }).count(), 1)
  assert.equal(await frame.getByRole('button', { name: 'Wissen', exact: true }).count(), 1)
  await frame.locator('.nonogram-cell').nth(0).tap()
  // Switch back to English from the menu.
  await page.getByRole('button', { name: 'Terug', exact: true }).click()
  await page.getByRole('heading', { name: 'Snel spelen' }).waitFor({ timeout: 15_000 })
  await page.getByRole('button', { name: /Accountmenu/ }).first().click()
  await page.getByRole('button', { name: 'Accountinstellingen', exact: true }).click()
  await page.getByRole('combobox', { name: 'Taal', exact: true }).click()
  await page.getByRole('option', { name: 'English', exact: true }).click()
  await page.getByRole('button', { name: /^(Sluiten|Close)$/, exact: true }).click()
  await page.waitForFunction(() => document.documentElement.lang === 'en')
  await page.getByRole('heading', { name: 'Quick Play' }).waitFor({ timeout: 15_000 })

  assert.deepEqual(errors, [])
  console.info('Passed Nonograms smoke: Quick Play beta/conditional fields, guide, packs, hints, settings, result, offline package and legacy cache migration.')
} finally {
  await browser?.close()
  if (app.exitCode === null && app.signalCode === null) {
    const exited = once(app, 'exit')
    app.kill('SIGTERM')
    await exited
  }
  if (db) {
    try {
      const ids = fixturePacks.map(pack => pack.levelId)
      const packIds = fixturePacks.map(pack => pack.id)
      await db.query('DELETE FROM completions WHERE level_id = ANY($1)', [ids])
      await db.query("DELETE FROM saves WHERE data->>'level' = ANY($1)", [ids])
      await db.query('DELETE FROM published_levels WHERE id = ANY($1)', [ids])
      await db.query('DELETE FROM pack_revisions WHERE pack_id = ANY($1)', [packIds])
      await db.query('DELETE FROM packs WHERE id = ANY($1)', [packIds])
    } catch { /* The disposable database is dropped by the runner. */ }
  }
  await db?.end()
}

async function waitForPackageOn(target, label) {
  const deadline = Date.now() + 25_000
  while (Date.now() < deadline) {
    const found = await target.evaluate(async () => {
      const names = (await caches.keys()).filter(name => name.startsWith('aviarium-game-nonograms-'))
      for (const name of names) {
        const cache = await caches.open(name)
        if (await cache.match('/__cartridge-package')) {
          const match = await cache.match('/__aviarium/last-played')
          if (match) return { name, lastPlayed: await match.text() }
        }
      }
      return undefined
    })
    if (found) return found
    await delay(200)
  }
  throw new Error('Timed out waiting for ' + label)
}
