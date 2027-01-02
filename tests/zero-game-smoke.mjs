import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import pg from 'pg'

process.on('unhandledRejection', error => { console.error(error); process.exit(1) })

const database = process.env.AVIARIUM_ZERO_GAME_TEST_DATABASE_URL
if (!database) throw new Error('Set AVIARIUM_ZERO_GAME_TEST_DATABASE_URL.')
const source = resolve(fileURLToPath(new URL('..', import.meta.url)))
const temporary = mkdtempSync(join(tmpdir(), 'aviarium-zero-games-'))
const port = Number(process.env.AVIARIUM_ZERO_GAME_TEST_PORT || '4187')
const origin = 'http://127.0.0.1:' + port
const token = randomUUID()
const digest = value => createHash('sha256').update(value).digest('hex')
let server
let db
let browser

function run(command, args, cwd) {
  try {
    return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (error) {
    throw new Error(`${command} ${args.join(' ')} failed:\n` +
      String(error.stdout ?? '') + '\n' + String(error.stderr ?? ''))
  }
}

try {
  // A real zero-game source tree, not an empty runtime flag over a full build.
  cpSync(source, temporary, {
    recursive: true,
    filter: path => {
      const name = relative(source, path).replaceAll('\\', '/')
      return !['node_modules', 'dist', '.git', '.env'].some(prefix =>
        name === prefix || name.startsWith(prefix + '/'))
    },
  })
  symlinkSync(join(source, 'node_modules'), join(temporary, 'node_modules'), 'dir')
  for (const name of readdirSync(join(temporary, 'packages'))) {
    const directory = join(temporary, 'packages', name)
    if (existsSync(join(directory, 'cartridge.manifest.json'))) rmSync(directory, { recursive: true, force: true })
  }
  writeFileSync(join(temporary, 'apps/server/src/cartridge-adapters.ts'), [
    "import type { GameDefinition } from '../../../packages/game-sdk/src/game.js'",
    '',
    'export const builtInGameAdapters: ReadonlyMap<string, GameDefinition<any, any, any, any>> = new Map()',
    '',
  ].join('\n'))
  run('npm', ['run', 'cartridges:generate'], temporary)
  run('npm', ['run', 'architecture:check'], temporary)
  run('npm', ['run', 'build'], temporary)
  assert.deepEqual(readdirSync(join(temporary, 'dist/pack-art')), [], 'the zero-game build contains game pack art')
  assert.ok(!existsSync(join(temporary, 'dist/web/chapter-art')), 'the zero-game web build contains game public art')

  server = spawn(process.execPath, [join(temporary, 'dist/apps/server/src/app.js')], {
    cwd: temporary,
    env: {
      ...process.env,
      DATABASE_URL: database, HOST: '127.0.0.1', PORT: String(port), PUBLIC_ORIGIN: origin,
      LOGIN_ENABLED: 'true', TEST_ENVIRONMENT: 'false', TZ: 'UTC',
      OIDC_ISSUER: '', OIDC_CLIENT_ID: '', OIDC_CLIENT_SECRET: '', OIDC_CALLBACK_URL: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  server.stdout.on('data', chunk => { output += String(chunk) })
  server.stderr.on('data', chunk => { output += String(chunk) })
  let ready = false
  for (let attempt = 0; attempt < 120; attempt++) {
    if (server.exitCode !== null) throw new Error('The zero-game server exited before becoming ready:\n' + output)
    if (await fetch(origin + '/health/ready').then(response => response.ok, () => false)) { ready = true; break }
    await delay(100)
  }
  if (!ready) throw new Error('The zero-game server did not become ready:\n' + output)

  db = new pg.Client({ connectionString: database })
  await db.connect()
  const { rows: [user] } = await db.query(
    "INSERT INTO users(issuer,subject,name,role) VALUES ('zero-game',$1,'Zero Game','user') RETURNING id", [token])
  await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
    [digest(token), user.id])

  browser = await chromium.launch({
    executablePath: process.env.AVIARIUM_CHROMIUM || undefined, headless: true, args: ['--no-sandbox'],
  })
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await context.addCookies([{ name: 'aviarium', value: token, url: origin }])
  const page = await context.newPage()
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' })
  await page.getByText('No games match this view.').waitFor({ timeout: 30_000 })
  assert.equal(await page.locator('.game-card, .game-app-tile').count(), 0)

  await page.goto(origin + '/about', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'About Aviarium' }).waitFor({ timeout: 30_000 })
  const about = await page.locator('body').innerText()
  assert.ok(!about.includes('Start with Sudoku'), 'the About page still advertises a game')
  assert.ok(!about.includes('2048 is based'), 'the About page still contains game attribution')
  console.log('Zero-game browser checks passed: empty library, no game cards, game-free About page.')
} finally {
  if (browser) await browser.close().catch(() => undefined)
  if (db) await db.end().catch(() => undefined)
  if (server && server.exitCode === null) {
    server.kill('SIGTERM')
    await Promise.race([once(server, 'exit'), delay(10_000)])
    if (server.exitCode === null) server.kill('SIGKILL')
  }
  rmSync(temporary, { recursive: true, force: true })
}
