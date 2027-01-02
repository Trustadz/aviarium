import '../../../packages/cartridge-runtime/src/zod-config.js'
import { randomBytes } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import staticFiles from '@fastify/static'
import { apiMessages, type ApiCode } from '../../../packages/game-sdk/src/api-messages.js'
import { ZodError } from 'zod'
import { HttpError, pocketAvatarOrigin, registerAuth } from './auth.js'
import { GameRuleHttpError } from './game-rule-error.js'
import { runBackups } from './backup-runner.js'
import { registerBackups } from './backups.js'
import { registerChallenges } from './challenges/routes.js'
import { enabledLocales, listenHost, origin, pool, testEnvironment } from './config.js'
import { createServerGames } from './games.js'
import { gameRegistry } from './game-registry.js'
import { challengeGamesFromRegistry } from './challenges/registry.js'
import { registerGameRoutes } from './game-routes.js'
import { registerLeaderboards } from './leaderboards.js'
import { registerPacks } from './packs.js'
import { registerProgress } from './progress.js'
import { migrate } from './migrate.js'
import { configureSeedPoolRegistry, drawChallengeSeed } from './seed-pools.js'
import { runLegacyNonogramBoardMigration } from './compat/nonogram-boards-v1.js'
import { registerSeedPoolRoutes } from './seed-pool-routes.js'
import type { GameRegistry } from '../../../packages/game-sdk/src/game.js'

let cachedIndexTemplate: string | undefined
let cachedIndexTemplateMtime = -1
function indexTemplate() {
  const path = fileURLToPath(new URL('../../../../dist/web/index.html', import.meta.url))
  const modified = statSync(path).mtimeMs
  if (cachedIndexTemplate === undefined || cachedIndexTemplateMtime !== modified) {
    cachedIndexTemplate = readFileSync(path, 'utf8')
    cachedIndexTemplateMtime = modified
  }
  return cachedIndexTemplate
}
const requestNonces = new WeakMap<object, string>()

function requestNonce(request: object) {
  return requestNonces.get(request)
}

function testIndexTemplate(template: string) {
  return template
    .replace('<meta name="theme-color" content="#fffdf2">',
      '<meta name="theme-color" content="#fffdf2">\n  <meta name="apple-mobile-web-app-title" content="Aviarium Test">')
    .replace('<link rel="icon" href="/aviarium.svg" type="image/svg+xml">',
      '<link rel="icon" href="/aviarium-test.svg" type="image/svg+xml">')
    .replace('<link rel="apple-touch-icon" href="/icon-192.png">',
      '<link rel="apple-touch-icon" href="/icon-192-test.png">')
    .replace('<link rel="manifest" href="/manifest.webmanifest">',
      '<link rel="manifest" href="/manifest-test.webmanifest">')
}

function renderIndex(request: object) {
  let template = indexTemplate()
  if (testEnvironment) template = testIndexTemplate(template)
  const nonce = requestNonce(request)
  return nonce ? template.replace('__CSP_NONCE__', nonce) : template
}

export async function makeApp(registry: GameRegistry = gameRegistry) {
  configureSeedPoolRegistry(registry)
  const serverGames = createServerGames(registry)
  const challengeGames = challengeGamesFromRegistry(registry, testEnvironment, { draw: drawChallengeSeed })
  const app = Fastify({
    logger: {
      serializers: {
        req: (req: {method: string; url: string}) => ({ method: req.method, url: req.url.split('?')[0] }),
      },
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
    },
    disableRequestLogging: true,
    bodyLimit: 256 * 1024,
  })
  await app.register(cookie)
  app.addHook('onRequest', async (request, reply) => {
    const nonce = randomBytes(16).toString('base64url')
    requestNonces.set(request, nonce)
    reply.header('X-Content-Type-Options', 'nosniff').header('Referrer-Policy', 'same-origin')
    reply.header('Content-Security-Policy', "default-src 'self'; script-src 'self' 'nonce-" + nonce + "'; style-src 'self' 'unsafe-inline'; img-src 'self' data:" + (pocketAvatarOrigin ? ' ' + pocketAvatarOrigin : '') + "; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")
    if (request.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.headers.origin !== origin)
      throw new HttpError(403, 'origin_denied')
  })
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      const message = error.issues[0]?.message ?? apiMessages.invalid_request
      const code = (Object.keys(apiMessages) as ApiCode[]).find(key => apiMessages[key] === message) ?? 'invalid_request'
      return reply.code(400).send({ error: message, code })
    }
    if (error instanceof HttpError) return reply.code(error.statusCode).send({ error: error.message, code: error.code, values: error.values })
    if (error instanceof GameRuleHttpError) return reply.code(error.statusCode).send({
      error: error.message, code: error.code, values: error.values, game: error.game,
    })
    const failure = error as { statusCode?: number; code?: string; name?: string }
    if (failure.statusCode && failure.statusCode < 500)
      return reply.code(failure.statusCode).send({ error: apiMessages.request_failed, code: 'request_failed' })
    request.log.error({ code: failure.code, type: failure.name }, 'Request failed')
    return reply.code(500).send({ error: apiMessages.server_error, code: 'server_error' })
  })
  app.get('/api/locales', async () => ({ enabled: enabledLocales }))
  app.get('/health/live', async () => ({ status: 'ok' }))
  app.get('/health/ready', async (_, reply) => {
    try { await pool.query('SELECT 1 FROM migrations LIMIT 1'); return { status: 'ok' } }
    catch { return reply.code(503).send({ status: 'unavailable' }) }
  })
  registerAuth(app)
  registerGameRoutes(app, registry)
  registerSeedPoolRoutes(app, registry)
  for (const game of serverGames.values()) {
    game.routes?.(app)
    registerPacks(app, game, '/api/games/' + game.id)
  }
  registerProgress(app, serverGames, challengeGames)
  registerLeaderboards(app, serverGames)
  registerChallenges(app, serverGames, challengeGames)
  registerBackups(app)
  app.get('/', async (request, reply) => reply.type('text/html; charset=utf-8').send(renderIndex(request)))
  app.get('/index.html', async (request, reply) => reply.type('text/html; charset=utf-8').send(renderIndex(request)))
  await app.register(staticFiles, {
    root: fileURLToPath(new URL('../../../../dist/web/', import.meta.url)),
    index: false,
    setHeaders(res, path) {
      res.header('Cache-Control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
    },
  })
  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split('?')[0].replace(/\/$/, '')
    const game = /^\/games\/([a-z0-9-]+)(?:\/|$)/.exec(path)?.[1]
    const standalonePage = ['', '/about', '/leaderboards', '/admin'].includes(path)
    const challengePage = path === '/challenges' || path.startsWith('/challenges/')
    if (request.method === 'GET' && (standalonePage || challengePage || (game && serverGames.has(game))))
      return reply.type('text/html; charset=utf-8').send(renderIndex(request))
    return reply.code(404).send({ error: apiMessages.not_found, code: 'not_found' })
  })
  return app
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077)
  const stop = new AbortController()
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stop.abort())
  await migrate()
  const app = await makeApp()
  try {
    await app.listen({ host: listenHost, port: Number(process.env.PORT || 4173) })
    const backups = runBackups(stop.signal)
    const boards = runLegacyNonogramBoardMigration()
    const seedPools = new Worker(new URL('./seed-pool-worker.js', import.meta.url), {
      resourceLimits: { maxOldGenerationSizeMb: 256 },
    })
    seedPools.on('error', error => console.error('Seed pool worker failed', error))
    try { await Promise.all([backups, boards]) }
    finally {
      stop.abort()
      seedPools.postMessage('stop')
      await Promise.allSettled([backups, boards, app.close()])
      await seedPools.terminate()
    }
  } finally {
    await pool.end()
  }
}
