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
  const context = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 } })
  await context.addCookies([{ name: 'aviarium-test', value: token, url: origin }])
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))

  async function until(check, label, timeout = 10_000) {
    const end = Date.now() + timeout
    while (Date.now() < end) {
      try { if (await check()) return } catch { /* retry */ }
      await delay(50)
    }
    throw new Error('Timed out waiting for ' + label)
  }

  async function runtimeFrame() {
    const handle = await page.waitForSelector('.cartridge-stage iframe.cartridge-frame',
      { state: 'attached', timeout: 20_000 })
    const frame = await handle.contentFrame()
    if (!frame) throw new Error('The Sokoban runtime frame is unavailable.')
    await frame.locator('.sokoban-board').waitFor({ timeout: 20_000 })
    return frame
  }

  async function guideFrame(demo) {
    const handle = await page.waitForSelector('.cartridge-guide-example[data-demo="' + demo +
      '"] iframe.cartridge-frame', { state: 'attached', timeout: 20_000 })
    const frame = await handle.contentFrame()
    if (!frame) throw new Error('The Sokoban guide frame is unavailable: ' + demo)
    await frame.locator('.sokoban-board').waitFor({ timeout: 20_000 })
    return frame
  }

  async function resetGame() {
    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await page.locator('.platform-modal').waitFor({ timeout: 5000 })
    await page.locator('.platform-modal').getByRole('button', { name: 'Reset', exact: true }).click()
    await page.locator('.platform-modal').waitFor({ state: 'detached', timeout: 5000 })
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

  async function openMenu() {
    await page.goto(origin + '/games/sokoban', { waitUntil: 'networkidle' })
    await page.getByRole('heading', { name: 'Sokoban', level: 1 }).waitFor()
  await assertMenuBackHitArea()
    assert.equal(await page.getByRole('link', { name: 'Game settings', exact: true }).count(), 0,
      'Sokoban declares no personal gameplay settings, so none are invented')
  }

  async function startSeed(code) {
    await page.goto(origin + '/games/sokoban/seed', { waitUntil: 'domcontentloaded' })
    await page.getByLabel('Seed code').fill(code)
    await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Start puzzle' }).click()
    return runtimeFrame()
  }

  async function press(frame, moves) {
    const board = frame.locator('.sokoban-board')
    await board.focus()
    for (const direction of moves) {
      await board.press(direction === 'up' ? 'ArrowUp' : direction === 'down' ? 'ArrowDown'
        : direction === 'left' ? 'ArrowLeft' : 'ArrowRight')
    }
  }

  await openMenu()
  await page.getByRole('combobox', { name: 'Difficulty' }).click()
  await page.getByRole('option', { name: 'Genius' }).click()
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  assert.equal(await page.locator('.quick-play-preparation').count(), 0,
    'Quick Play does not render a preparation preview')
  let frame = await runtimeFrame()
  assert.match(await frame.locator('.cds-gameplay-header').innerText(), /Genius/)
  assert.equal(await frame.locator('.sk-entity-egg').count(), 6)
  assert.equal(await frame.locator('.sk-entity-galah').count(), 1)
  assert.equal(await frame.locator('.cds-gameplay-header h1').innerText(), 'Sokoban')
  assert.match(await frame.locator('.cds-gameplay-header-subtitle').innerText(), /Genius/)
  assert.match(await frame.locator('.cds-gameplay-header-time').innerText(), /\d+:\d{2}/)
  assert.equal(await frame.locator('.sokoban-stats').count(), 0)
  assert.equal(await frame.locator('.sokoban-heading').count(), 0)
  assert.equal(await frame.locator('.cds-button--primary.sk-dpad-button').count(), 4,
    'Sokoban movement inputs use the shared filled primary control variant')
  assert.equal(await frame.locator('.sokoban-actions .cds-button').evaluate(element =>
    element.classList.contains('cds-button--primary')), false,
  'Undo uses the shared outlined secondary control variant')
  const fit = await frame.evaluate(() => ({
    width: document.documentElement.scrollWidth, innerWidth,
    height: document.documentElement.scrollHeight, innerHeight,
    titleLeft: document.querySelector('.cds-gameplay-header h1').getBoundingClientRect().left,
    undoBottom: document.querySelector('.undo-button').getBoundingClientRect().bottom,
    dpad: (() => { const style = getComputedStyle(document.querySelector('.sk-dpad-button')); return {
      radius: style.borderTopLeftRadius, minHeight: style.minHeight } })(),
    undo: (() => { const style = getComputedStyle(document.querySelector('.undo-button')); return {
      radius: style.borderTopLeftRadius, minHeight: style.minHeight } })(),
  }))
  assert.equal(fit.width, fit.innerWidth, 'Sokoban play does not scroll horizontally on a phone')
  assert.ok(fit.height <= fit.innerHeight, 'Sokoban play does not scroll vertically on a phone')
  assert.ok(fit.titleLeft >= 8, 'the gameplay title is inset from the cartridge edge')
  assert.ok(fit.undoBottom <= fit.innerHeight - 8, 'the Undo control is not clipped by the cartridge viewport')
  assert.equal(fit.dpad.radius, '12px')
  assert.equal(fit.dpad.minHeight, '44px')
  assert.equal(fit.undo.radius, '12px')
  assert.equal(fit.undo.minHeight, '44px')
  const pageFit = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, innerWidth }))
  assert.equal(pageFit.width, pageFit.innerWidth, 'the platform player fits the phone')
  const centered = await frame.evaluate(() => {
    const center = selector => {
      const element = document.querySelector(selector)
      const rect = element?.getBoundingClientRect()
      return rect ? rect.left + rect.width / 2 : NaN
    }
    return { play: center('.sokoban-play'), dpad: center('.sokoban-dpad'), actions: center('.sokoban-actions') }
  })
  assert.ok(Math.abs(centered.dpad - centered.play) < 2, 'the D-pad is centered on a phone')
  assert.ok(Math.abs(centered.actions - centered.play) < 2, 'the undo row is centered on a phone')

  // Try every direction so this undo/reset check does not depend on the random
  // Genius start happening to allow both of two particular moves.
  await press(frame, ['left', 'down', 'right', 'up'])
  await frame.getByRole('button', { name: 'Undo', exact: true }).click()
  await resetGame()

  // Play Seed validates shared codes and prepares the level automatically.
  await page.goto(origin + '/games/sokoban/seed', { waitUntil: 'domcontentloaded' })
  assert.equal(await page.getByRole('button', { name: 'Load seed' }).count(), 0)
  await page.getByLabel('Seed code').fill('AVS1.broken')
  await page.getByText('This seed code is invalid.').waitFor()
  const wrongGame = 'AVS1.' + Buffer.from(JSON.stringify({
    game: 'zip', version: 1, seed: 'wrong-game-seed', board: {}, options: {},
  })).toString('base64url')
  await page.getByLabel('Seed code').fill(wrongGame)
  await page.getByText('This seed code is for a different game.').waitFor()
  const unsupported = 'AVS1.' + Buffer.from(JSON.stringify({
    game: 'sokoban', version: 2, seed: 'unsupported-seed', board: { difficulty: 'Easy' }, options: {},
  })).toString('base64url')
  await page.getByLabel('Seed code').fill(unsupported)
  await page.getByText('This seed code uses an unsupported version.').waitFor({ timeout: 10000 })
  const invalidOptions = 'AVS1.' + Buffer.from(JSON.stringify({
    game: 'sokoban', version: 1, seed: 'bad-options', board: { difficulty: 'Impossible' }, options: {},
  })).toString('base64url')
  await page.getByLabel('Seed code').fill(invalidOptions)
  await page.getByText('This seed code uses a board setting this game cannot generate.').waitFor()
  await page.getByLabel('Seed code').fill(solveCode)
  await page.getByRole('button', { name: 'Start puzzle' }).waitFor({ timeout: 20000 })
  assert.equal(await page.locator('.seed-board-settings').count(), 0)
  assert.match(await page.locator('.seed-result').innerText(), /Sokoban[\s\S]*Easy/)
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  assert.match(await frame.locator('.cds-gameplay-header').innerText(), /Easy/)
  await page.goto(origin + '/games/sokoban/seed', { waitUntil: 'networkidle' })

  frame = await startSeed(solveCode)
  let liveMoves = frame.locator('.sokoban-play .visually-hidden[aria-live="polite"]')
  await frame.locator('.sokoban-board').focus()
  await page.keyboard.down('ArrowUp')
  await page.keyboard.down('ArrowUp')
  await page.keyboard.up('ArrowUp')
  assert.match(await liveMoves.innerText(), /\b1 moves?,/, 'holding an arrow makes only one move')
  await page.keyboard.press('ArrowUp')
  assert.match(await liveMoves.innerText(), /\b2 moves,/, 'pressing the same arrow again makes another move')
  await resetGame()
  await until(async () => /\b0 moves,/.test(await liveMoves.innerText()), 'same-attempt reset')

  await press(frame, ['left'])
  await until(async () => /\b1 push(?:es)?\b/.test(await liveMoves.innerText()), 'one push after reset')
  const approach = await frame.locator('.sk-entity-galah .sk-motion-layer').evaluate(layer =>
    layer.getAnimations()[0].effect.getKeyframes().map(item => item.transform))
  assert.notEqual(approach[1], approach[2], 'the galah keeps moving through contact')
  await frame.locator('.sokoban-board').press('u')
  const rewind = await frame.locator('.sokoban-board').evaluate(board => {
    const direction = selector => Array.from(board.querySelectorAll(selector)).flatMap(layer =>
      layer.getAnimations().map(animation => animation.effect.getTiming().direction))
    return {
      facing: board.querySelector('.sk-galah').getAttribute('data-galah'),
      galah: direction('.sk-entity-galah .sk-motion-layer'),
      egg: direction('.sk-entity-egg .sk-motion-layer'),
      shell: direction('.sk-egg-shell'),
    }
  })
  assert.deepEqual(rewind, { facing: 'left', galah: ['reverse'], egg: ['reverse'], shell: ['reverse'] })
  assert.match(await liveMoves.innerText(), /\b0 moves,/, 'undo restores the starting position')

  // The board recognizes a swipe before release and only moves once.
  const swipeBoard = await frame.locator('.sokoban-board').boundingBox()
  const swipeX = swipeBoard.x + swipeBoard.width / 2
  const swipeY = swipeBoard.y + swipeBoard.height / 2
  await page.mouse.move(swipeX, swipeY)
  await page.mouse.down()
  await page.mouse.move(swipeX, swipeY - 30)
  assert.match(await liveMoves.innerText(), /\b1 moves?,/)
  await page.mouse.move(swipeX, swipeY - 80)
  await page.mouse.up()
  assert.match(await liveMoves.innerText(), /\b1 moves?,/)
  await resetGame()
  await until(async () => /\b0 moves,/.test(await liveMoves.innerText()), 'board-swipe reset')

  // A swipe beginning on a game control must move the player instead of
  // triggering the control. The platform Reset is outside the runtime and is
  // not game content; the in-runtime control is Undo.
  const undoButton = frame.getByRole('button', { name: 'Undo', exact: true })
  const undoBox = await undoButton.boundingBox()
  const touch = await context.newCDPSession(page)
  const startX = undoBox.x + undoBox.width / 2
  const startY = undoBox.y + undoBox.height / 2
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y: startY }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: startX - 90, y: startY }] })
  assert.match(await liveMoves.innerText(), /\b1 moves?,/, 'a swipe over Undo moves before the finger lifts')
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: startX - 115, y: startY }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  assert.match(await liveMoves.innerText(), /\b1 moves?,/, 'one swipe sends one move without clicking Undo')
  await undoButton.click()
  assert.match(await liveMoves.innerText(), /\b0 moves,/, 'a new tap works immediately after swiping')

  // A touch swipe that starts on the board and leaves it still sends one move.
  const edgeBoard = await frame.locator('.sokoban-board').boundingBox()
  const edgeX = edgeBoard.x + edgeBoard.width / 2
  const edgeY = edgeBoard.y + edgeBoard.height - 6
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: edgeX, y: edgeY }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: edgeX, y: edgeY + 24 }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: edgeX, y: edgeY + 70 }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(120)
  assert.match(await liveMoves.innerText(), /\b1 moves?,/,
    'a swipe that leaves the board still moves once without pointer capture')
  await resetGame()
  await until(async () => /\b0 moves,/.test(await liveMoves.innerText()), 'edge-swipe reset')
  await touch.detach()
  await page.waitForTimeout(400)
  await page.mouse.move(undoBox.x + undoBox.width / 2, undoBox.y + undoBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(undoBox.x + undoBox.width / 2 - 90, undoBox.y + undoBox.height / 2, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(500)
  assert.match(await liveMoves.innerText(), /1 move/)
  assert.equal(await frame.locator('.sk-entity-galah .sk-galah').first().getAttribute('data-galah'), 'left')
  await resetGame()
  await until(async () => /\b0 moves,/.test(await liveMoves.innerText()), 'mouse-swipe reset')
  const boardBeforeSolve = await frame.locator('.sokoban-board').boundingBox()
  const controlsBeforeSolve = await frame.locator('.sokoban-controls').boundingBox()
  await press(frame, solveMoves)
  await page.waitForTimeout(415)
  assert.equal(await page.getByRole('heading', { name: 'Puzzle solved!' }).count(), 0,
    'the result waits for the final egg animation and the 300 ms beat')
  await page.getByRole('heading', { name: 'Puzzle solved!' }).waitFor({ timeout: 4000 })
  assert.equal(await page.locator('.result-sheet-details[data-open="true"]').count(), 1,
    'the result sheet expands after the celebration reaches its handoff point')
  await page.getByRole('button', { name: 'New game' }).waitFor({ timeout: 6000 })
  const resultText = await page.locator('body').innerText()
  assert.match(resultText, /MOVES/)
  assert.match(resultText, /UNDOS/)
  assert.doesNotMatch(resultText, /PUSHES/)
  await page.locator('.result-leaderboard').waitFor({ timeout: 8000 })
  assert.equal(await page.locator('.result-sheet-overlay').evaluate(element => getComputedStyle(element).backgroundColor),
    'rgba(0, 0, 0, 0)', 'the result overlay leaves the board visible behind its scrim')
  assert.equal(await page.locator('.cartridge-stage').evaluate(element => getComputedStyle(element).visibility),
    'visible', 'the game board remains visible while the result sheet is open')
  assert.equal(await page.locator('.cartridge-topbar').evaluate(element => getComputedStyle(element).visibility),
    'visible', 'the game header row remains visible while the result sheet is open')
  assert.equal(await frame.locator('.sokoban-controls').count(), 1,
    'completed Sokoban keeps the gameplay controls rendered')
  assert.deepEqual(await frame.locator('.sokoban-board').boundingBox(), boardBeforeSolve,
    'completed Sokoban board position and size')
  assert.deepEqual(await frame.locator('.sokoban-controls').boundingBox(), controlsBeforeSolve,
    'completed Sokoban control position and size')
  assert.equal(await frame.locator('.sokoban-controls button').evaluateAll(buttons => buttons.every(button => button.disabled)),
    true, 'every Sokoban control is inactive after completion')
  assert.equal(await frame.locator('.sokoban-board').getAttribute('tabindex'), '-1',
    'the completed Sokoban board is not keyboard-actionable')
  await page.getByRole('button', { name: 'Back to menu' }).click()
  await page.goto(origin + '/games/sokoban/leaderboards/board/' + encodeURIComponent('quick:easy'),
    { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'All records' }).click()
  const youRow = page.locator('tr[data-you="true"]').first()
  await youRow.waitFor({ timeout: 10000 })
  const boardTags = await youRow.locator('.leaderboard-tag').allInnerTexts()
  for (const label of ['Difficulty', 'Moves', 'Pushes', 'Undos'])
    assert.ok(boardTags.some(tag => tag.startsWith(label + ':')),
      'the leaderboard row renders the declared ' + label + ' presentation fact')

  // The interactive guide teaches a legal push, blocked push and undo.
  await page.goto(origin + '/games/sokoban/how-to', { waitUntil: 'networkidle' })
  const pushFrame = await guideFrame('push')
  const pushGuide = page.locator('.cartridge-guide-example[data-demo="push"]')
  const pushMetrics = await pushGuide.evaluate(element => {
    const guide = element.querySelector('.cartridge-guide-frame')
    return { overflow: guide ? getComputedStyle(guide).overflowY : null,
      height: guide?.getBoundingClientRect().height ?? 0 }
  })
  const pushDocument = await pushFrame.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight, clientHeight: document.documentElement.clientHeight,
    bodyOverflow: getComputedStyle(document.body).overflowY,
  }))
  assert.equal(pushMetrics.overflow, 'visible')
  assert.ok(pushMetrics.height > 0)
  assert.equal(pushDocument.bodyOverflow, 'visible')
  assert.ok(pushDocument.scrollHeight <= pushDocument.clientHeight + 1,
    'the Sokoban guide example grows without a nested scroll')
  await pushFrame.getByRole('button', { name: 'Move right' }).click()
  assert.match(await pushFrame.locator('.guide-feedback').innerText(), /egg is in its nest/)
  const blockedFrame = await guideFrame('blocked')
  const blockedBoard = blockedFrame.locator('.sokoban-board')
  const blockedGalah = blockedBoard.locator('.sk-entity-galah')
  const before = await blockedGalah.getAttribute('style')
  await blockedFrame.getByRole('button', { name: 'Move right' }).click()
  const blocked = await blockedBoard.evaluate(board => {
    const effect = board.querySelector('.sk-entity-galah .sk-motion-layer').getAnimations()[0].effect
    return {
      duration: effect.getTiming().duration,
      positions: effect.getKeyframes().map(frame => frame.transform),
      eggMoves: board.querySelector('.sk-entity-egg .sk-motion-layer').getAnimations().length,
    }
  })
  assert.ok(blocked.duration <= 165)
  assert.equal(blocked.positions[0], blocked.positions.at(-1), 'blocked galah returns to its starting point')
  assert.match(blocked.positions[1], /translate\(14%/)
  assert.equal(blocked.eggMoves, 0)
  assert.equal(await blockedGalah.getAttribute('style'), before, 'a blocked push keeps the same logical cell')
  assert.match(await blockedFrame.locator('.guide-feedback').innerText(), /hedge stops the egg/)
  const undoFrame = await guideFrame('undo')
  await undoFrame.getByRole('button', { name: 'Move right' }).click()
  await undoFrame.getByRole('button', { name: 'Undo' }).click()
  assert.match(await undoFrame.locator('.guide-feedback').innerText(), /Undo puts the egg back/)

  // A guide practice board keeps its own swipe handling.
  await page.goto(origin + '/games/sokoban/how-to', { waitUntil: 'networkidle' })
  const swipeFrame = await guideFrame('push')
  const practice = swipeFrame.locator('.guide-sokoban')
  const practiceBox = await practice.boundingBox()
  await page.mouse.move(practiceBox.x + practiceBox.width / 2, practiceBox.y + practiceBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(practiceBox.x + practiceBox.width / 2 + 70, practiceBox.y + practiceBox.height / 2,
    { steps: 4 })
  await page.mouse.up()
  assert.match(await swipeFrame.locator('.guide-feedback').innerText(), /egg is in its nest/,
    'a swipe on a guide practice board moves')

  // Back returns immediately; a second Quick Play still prepares, and
  // leaving the menu during preparation must not open the puzzle later.
  await page.goto(origin + '/games/sokoban', { waitUntil: 'networkidle' })
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.getByRole('button', { name: 'Start puzzle' }).click()
    frame = await runtimeFrame()
    const backStarted = Date.now()
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await page.locator('.quick-play-start').waitFor({ timeout: 2000 })
    assert.ok(Date.now() - backStarted < 2000, 'Back returns without waiting for the runtime shutdown')
  }
  await page.locator('.quick-play-start').click()
  await page.locator('.app-destinations a[href="/"]').first().click()
  await page.waitForFunction(() => location.pathname === '/', null, { timeout: 5000 })
  await page.waitForTimeout(2000)
  assert.equal(await page.locator('.cartridge-stage').count(), 0,
    'leaving during Quick Play preparation does not open the puzzle later')

  // The game route uses the game's theme, not the Aviarium page colour: the
  // game menu, game frame and isolated runtime all share the dark game surface.
  await page.evaluate(() => {
    localStorage.setItem('aviarium:theme', 'dark')
    localStorage.removeItem('aviarium:reader')
  })
  await page.goto(origin + '/games/sokoban', { waitUntil: 'networkidle' })
  await page.locator('.quick-play-start').waitFor()
  assert.equal(await page.locator('.app').evaluate(element => getComputedStyle(element).backgroundColor),
    'rgb(59, 46, 48)', 'the game menu uses the classic game surface')
  assert.equal(await page.locator('.main-frame.game-content').evaluate(element => getComputedStyle(element).backgroundColor),
    'rgb(59, 46, 48)', 'the game menu content uses the game surface')
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  frame = await runtimeFrame()
  assert.equal(await page.locator('.app').evaluate(element => getComputedStyle(element).backgroundColor),
    'rgb(59, 46, 48)', 'the game route uses the classic game dark surface')
  assert.equal(await page.locator('.game-frame').evaluate(element => getComputedStyle(element).backgroundColor),
    'rgb(59, 46, 48)', 'the game page uses the classic game dark surface')
  assert.equal(await frame.evaluate(() => getComputedStyle(document.body).backgroundColor),
    'rgb(59, 46, 48)', 'the runtime page uses the classic game dark surface')
  assert.equal(await frame.evaluate(() => getComputedStyle(document.getElementById('cartridge-root')).backgroundColor),
    'rgba(0, 0, 0, 0)', 'the runtime root leaves the page background to the game surface')
  assert.equal(await page.locator('.cartridge-topbar .cds-button--stacked').first()
    .evaluate(element => getComputedStyle(element).borderTopColor), 'rgba(0, 0, 0, 0)',
  'the top bar action buttons are borderless')

  assert.deepEqual(errors, [])
  console.log('Passed Sokoban runtime controls, seed replay, result and guide.')
} finally {
  await browser?.close()
  if (app.exitCode === null && app.signalCode === null) {
    const exited = once(app, 'exit')
    app.kill('SIGTERM')
    await exited
  }
  await db?.end()
}
