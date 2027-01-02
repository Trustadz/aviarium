import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import pg from 'pg'

process.on('unhandledRejection', error => { console.error(error); process.exit(1) })

const database = process.env.AVIARIUM_LIFECYCLE_TEST_DATABASE_URL
if (!database) throw new Error('Set AVIARIUM_LIFECYCLE_TEST_DATABASE_URL.')
const port = process.env.AVIARIUM_LIFECYCLE_TEST_PORT || '4187'
const origin = 'http://127.0.0.1:' + port
process.env.DATABASE_URL = database
process.env.HOST = '127.0.0.1'
process.env.PORT = port
process.env.PUBLIC_ORIGIN = origin
process.env.LOGIN_ENABLED = 'true'
process.env.TEST_ENVIRONMENT = 'false'
process.env.CHALLENGES_ENABLED = 'true'
process.env.TZ = 'UTC'

const { migrate } = await import('../dist/apps/server/src/migrate.js')
const { makeApp } = await import('../dist/apps/server/src/app.js')
const { createGameRegistry } = await import('../dist/apps/server/src/game-registry.js')
const { pool } = await import('../dist/apps/server/src/config.js')
const { sudokuGame } = await import('../dist/packages/sudoku/src/game.js')
const { fixtureGame } = await import('../dist/packages/game-fixture/src/index.js')

const digest = value => createHash('sha256').update(value).digest('hex')
const token = randomUUID()
const headers = { Cookie: 'aviarium=' + token, Origin: origin }
let app
let db

async function request(path, { method = 'GET', body, expected = 200 } = {}) {
  const response = await fetch(origin + path, {
    method, headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  const data = text ? JSON.parse(text) : undefined
  assert.equal(response.status, expected, `${method} ${path} returned ${response.status}: ${text}`)
  return data
}

async function start(registry) {
  if (app) await app.close()
  app = await makeApp(registry)
  await app.listen({ host: '127.0.0.1', port: Number(port) })
}

const gameIds = async () => (await request('/api/leaderboards')).games.map(game => game.game).sort()

try {
  await migrate()
  await start(createGameRegistry([]))
  db = new pg.Client({ connectionString: database })
  await db.connect()
  const { rows: [user] } = await db.query(
    "INSERT INTO users(issuer,subject,name,role) VALUES ('game-lifecycle',$1,'Game Lifecycle','user') RETURNING id",
    [token])
  await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
    [digest(token), user.id])

  // The platform itself boots, authenticates and serves generic data with no games.
  const emptyLeaderboards = await request('/api/leaderboards')
  assert.deepEqual(emptyLeaderboards.games, [])
  const emptyProgress = await request('/api/progress')
  assert.deepEqual(emptyProgress.sessions, [])
  const emptyChallenges = await request('/api/challenges')
  assert.ok(Array.isArray(emptyChallenges.slots))
  await request('/api/games/sudoku/quick-play', {
    method: 'POST', body: { seed: 'lifecycle-no-game', difficulty: 'Easy' }, expected: 404,
  })
  assert.equal(await fetch(origin + '/health/ready').then(response => response.status), 200)
  console.log('Game lifecycle: zero-game platform passed')

  // Registering a definition is enough to add it; no platform branch is involved.
  await start(createGameRegistry([sudokuGame, fixtureGame]))
  // A registered level-only game with no results must not make the global hub fail.
  const hubWithFixture = await request('/api/leaderboards')
  assert.ok(hubWithFixture.games.some(entry => entry.game === 'sudoku'))
  const fixtureQuick = await request('/api/games/fixture/quick-play', { method: 'POST',
    body: { difficulty: 'normal', seed: 'lifecycle-' + randomUUID() } })
  const fixtureSession = randomUUID()
  await request('/api/progress', { method: 'POST', body: {
    sessionId: fixtureSession, mutationId: randomUUID(), baseRevision: 0, archived: false, updatedAt: Date.now(),
    data: { game: 'fixture', level: fixtureQuick.id, levelRevision: fixtureQuick.revision,
      ruleset: fixtureQuick.ruleset, format: 1, elapsedMs: 1234, completed: true },
  } })
  const sudokuQuick = await request('/api/games/sudoku/quick-play', { method: 'POST',
    body: { seed: 'lifecycle-' + randomUUID(), difficulty: 'Easy' } })
  assert.ok(sudokuQuick.id)

  // Level ids are global: one game owns an id across every revision.
  const { rows: [fixtureOwner] } = await db.query('SELECT game_id FROM level_id_owners WHERE level_id=$1',
    [fixtureQuick.id])
  assert.equal(fixtureOwner.game_id, 'fixture')
  await assert.rejects(
    db.query(`INSERT INTO published_levels(id,revision,ruleset,title,grid,difficulty,source,validation,game_id)
      VALUES($1,99,1,'Collision',$2,'Easy','Generated','unique','sudoku')`, [fixtureQuick.id, '0'.repeat(81)]),
    error => error.code === '23505' && /belongs to game "fixture", not "sudoku"/.test(error.message),
    'a second game cannot claim another game\'s level id at a different revision')
  console.log('Level id ownership check passed.')

  // Unregistering the fixture game leaves the platform and the other game running,
  // and leaves the fixture's data in place for a future re-registration.
  await start(createGameRegistry([sudokuGame]))
  assert.deepEqual(await gameIds(), ['sudoku'])
  await request('/api/games/fixture/quick-play', { method: 'POST',
    body: { difficulty: 'normal', seed: 'lifecycle-removed' }, expected: 404 })
  const sudokuAfterRemoval = await request('/api/games/sudoku/quick-play', { method: 'POST',
    body: { seed: 'lifecycle-' + randomUUID(), difficulty: 'Easy' } })
  assert.ok(sudokuAfterRemoval.id)
  const { rows: [retainedSave] } = await db.query(
    "SELECT count(*)::int AS count FROM saves WHERE owner_id=$1 AND data->>'game'='fixture'", [user.id])
  assert.equal(retainedSave.count, 1)
  const { rows: [retainedResult] } = await db.query(
    "SELECT count(*)::int AS count FROM leaderboard_results WHERE owner_id=$1 AND game_id='fixture'", [user.id])
  assert.equal(retainedResult.count, 1)

  // Registering the same id again makes compatible old data reachable again.
  await start(createGameRegistry([sudokuGame, fixtureGame]))
  const progress = await request('/api/progress')
  assert.ok(progress.sessions.some(session => session.id === fixtureSession))
  const fixtureBoard = await request('/api/leaderboards/games/fixture/boards/' +
    encodeURIComponent('level:' + fixtureQuick.id + ':1'))
  assert.equal(fixtureBoard.you.value, 1234)
  console.log('Game lifecycle checks passed: zero games, add/remove, retained data and re-registration.')
} finally {
  if (db) await db.end().catch(() => undefined)
  if (app) await app.close().catch(() => undefined)
  await pool.end().catch(() => undefined)
}
