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

  // Try every direction so this undo/reset check does not depend on the random
  // Genius start happening to allow both of two particular moves.
  await press(['left', 'down', 'right', 'up'])
  await page.getByRole('button', { name: 'Undo move', exact: true }).click()
  await page.getByRole('button', { name: 'Reset', exact: true }).click()

  await startSeed(solveCode)
  const resetButton = page.getByRole('button', { name: 'Reset', exact: true })
  const liveMoves = page.locator('.sokoban-play .visually-hidden[aria-live="polite"]')
  await page.locator('.sokoban-board').focus()
  await page.keyboard.down('ArrowUp')
  await page.keyboard.down('ArrowUp')
  await page.keyboard.up('ArrowUp')
  assert.match(await liveMoves.innerText(), /\b1 moves?,/, 'holding an arrow makes only one move')
  await page.keyboard.press('ArrowUp')
  assert.match(await liveMoves.innerText(), /\b2 moves,/, 'pressing the same arrow again makes another move')
  await resetButton.click()

  await press(['left'])
  assert.match(await liveMoves.innerText(), /\b1 push(?:es)?\b/)
  const approach = await page.locator('.sk-entity-galah .sk-motion-layer').evaluate(layer =>
    layer.getAnimations()[0].effect.getKeyframes().map(frame => frame.transform))
  assert.notEqual(approach[1], approach[2], 'the galah keeps moving through contact')
  await page.keyboard.press('u')
  const rewind = await page.locator('.sokoban-board').evaluate(board => {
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
  const swipeBoard = await page.locator('.sokoban-board').boundingBox()
  const swipeX = swipeBoard.x + swipeBoard.width / 2
  const swipeY = swipeBoard.y + swipeBoard.height / 2
  await page.mouse.move(swipeX, swipeY)
  await page.mouse.down()
  await page.mouse.move(swipeX, swipeY - 30)
  assert.match(await liveMoves.innerText(), /\b1 moves?,/)
  await page.mouse.move(swipeX, swipeY - 80)
  await page.mouse.up()
  assert.match(await liveMoves.innerText(), /\b1 moves?,/)
  await resetButton.click()
  assert.match(await liveMoves.innerText(), /\b0 moves,/)

  // A swipe beginning on Reset must move the player instead of resetting.
  const resetBox = await resetButton.boundingBox()
  // A real touch swipe that starts over a button must move, not reset.
  const touch = await context.newCDPSession(page)
  const startX = resetBox.x + resetBox.width / 2
  const startY = resetBox.y + resetBox.height / 2
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y: startY }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: startX - 90, y: startY }] })
  assert.match(await liveMoves.innerText(), /\b1 moves?,/, 'a swipe over Reset moves before the finger lifts')
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: startX - 115, y: startY }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  assert.match(await liveMoves.innerText(), /\b1 moves?,/, 'one swipe sends one move without clicking Reset')
  await resetButton.click()
  assert.match(await liveMoves.innerText(), /\b0 moves,/, 'a new tap works immediately after swiping')

  // A touch swipe that starts on the board and leaves it still sends one move.
  const edgeBoard = await page.locator('.sokoban-board').boundingBox()
  const edgeX = edgeBoard.x + edgeBoard.width / 2
  const edgeY = edgeBoard.y + edgeBoard.height - 6
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: edgeX, y: edgeY }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: edgeX, y: edgeY + 24 }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: edgeX, y: edgeY + 70 }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(120)
  assert.match(await liveMoves.innerText(), /\b1 moves?,/,
    'a swipe that leaves the board still moves once without pointer capture')
  await resetButton.click()
  assert.match(await liveMoves.innerText(), /\b0 moves,/)
  await touch.detach()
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
  await page.getByRole('button', { name: 'Back to menu' }).click()

  // The interactive guide teaches a legal push, blocked push and undo.
  await page.goto(origin + '/games/sokoban/how-to', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Move right' }).nth(0).click()
  assert.match(await page.locator('.guide-feedback').nth(0).innerText(), /egg is in its nest/)
  const blockedBoard = page.locator('.sokoban-board').nth(1)
  const blockedGalah = blockedBoard.locator('.sk-entity-galah')
  const before = await blockedGalah.getAttribute('style')
  await page.getByRole('button', { name: 'Move right' }).nth(1).click()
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
  assert.match(await page.locator('.guide-feedback').nth(1).innerText(), /hedge stops the egg/)
  await page.getByRole('button', { name: 'Move right' }).nth(2).click()
  await page.getByRole('button', { name: 'Undo move' }).nth(2).click()
  assert.match(await page.locator('.guide-feedback').nth(2).innerText(), /Undo puts the egg back/)

  // A guide practice board keeps its own swipe handling.
  await page.goto(origin + '/games/sokoban/how-to', { waitUntil: 'networkidle' })
  const practice = page.locator('.guide-sokoban').first()
  const practiceBox = await practice.boundingBox()
  await page.mouse.move(practiceBox.x + practiceBox.width / 2, practiceBox.y + practiceBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(practiceBox.x + practiceBox.width / 2 + 70, practiceBox.y + practiceBox.height / 2,
    { steps: 4 })
  await page.mouse.up()
  assert.match(await page.locator('.guide-feedback').nth(0).innerText(), /egg is in its nest/,
    'a swipe on a guide practice board moves')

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
