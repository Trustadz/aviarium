import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { currentUser, HttpError, requireUser } from './auth.js'
import type { GameRegistry } from '../../../packages/game-sdk/src/game.js'
import {
  drawPoolSeed, listPoolSeeds, ratingForSeed, reportSeedPlay, seedPoolAdminView,
  updateSeedPoolSettings, requestSeedPoolFill, readPoolSettings,
} from './seed-pools.js'

const gameParam = z.string().regex(/^[a-z0-9-]{1,64}$/)
const versionParam = z.coerce.number().int().positive()
const seedParam = z.string().trim().min(1).max(200)
const tierParam = z.string().trim().min(1).max(40)

function poolDefinition(registry: GameRegistry, gameId: string) {
  const definition = registry.get(gameId)?.definition
  const generation = definition?.generation
  if (!definition || !generation?.rate || !generation.ratingTiers?.length)
    throw new HttpError(404, 'seed_pool_unavailable')
  return { definition, generation }
}

export function registerSeedPoolRoutes(app: FastifyInstance, registry: GameRegistry) {
  app.get('/api/games/:game/seed-pool', async request => {
    const gameId = gameParam.parse((request.params as { game: string }).game)
    const { generation } = poolDefinition(registry, gameId)
    const query = z.object({
      tier: tierParam,
      version: versionParam.default(generation.version),
      limit: z.coerce.number().int().min(1).max(500).default(250),
      content: z.coerce.number().int().min(0).max(1).default(0),
    }).parse(request.query)
    if (query.version !== generation.version || !generation.ratingTiers!.includes(query.tier))
      throw new HttpError(404, 'seed_pool_unavailable')
    const setting = (await readPoolSettings(gameId))[0]
    const storeContent = (setting?.store_content ?? true) && generation.storeContent !== false
    const user = await currentUser(request)
    return {
      game: gameId, version: query.version, tier: query.tier, storeContent,
      seeds: await listPoolSeeds(gameId, query.version, query.tier, query.limit,
        query.content === 1 && storeContent, user?.id),
    }
  })

  app.get('/api/games/:game/seeds/:version/:seed', async request => {
    const { game: gameId, version, seed } = z.object({
      game: gameParam, version: versionParam, seed: seedParam,
    }).parse(request.params)
    const { generation } = poolDefinition(registry, gameId)
    if (version !== generation.version) throw new HttpError(404, 'seed_rating_unavailable')
    const rating = await ratingForSeed(gameId, version, seed)
    return { game: gameId, version, rating: rating?.status === 'rated' ? rating : null }
  })

  app.post('/api/games/:game/seeds/played', async request => {
    const gameId = gameParam.parse((request.params as { game: string }).game)
    const { generation } = poolDefinition(registry, gameId)
    const body = z.object({
      seed: seedParam, version: versionParam, source: z.enum(['pregen', 'played', 'shared']).default('played'),
    }).parse(request.body)
    if (body.version !== generation.version) throw new HttpError(422, 'seed_rating_unavailable')
    const user = await currentUser(request)
    const rating = await reportSeedPlay(gameId, body.version, body.seed, body.source, user?.id)
    if (!rating) throw new HttpError(422, 'seed_rating_unavailable')
    return { game: gameId, version: body.version, rating }
  })

  app.post('/api/games/:game/seed-pool/draw', async request => {
    const gameId = gameParam.parse((request.params as { game: string }).game)
    const { generation } = poolDefinition(registry, gameId)
    const body = z.object({
      tier: tierParam, version: versionParam.default(generation.version),
    }).parse(request.body)
    if (body.version !== generation.version) throw new HttpError(422, 'seed_pool_unavailable')
    const seed = await drawPoolSeed(gameId, body.version, body.tier)
    if (!seed) throw new HttpError(503, 'seed_pool_empty')
    return { game: gameId, version: body.version, seed }
  })

  app.get('/api/admin/seed-pools', async request => {
    await requireUser(request, 'admin')
    return seedPoolAdminView(registry)
  })

  app.patch('/api/admin/seed-pools/:game', async request => {
    await requireUser(request, 'admin')
    const gameId = gameParam.parse((request.params as { game: string }).game)
    const body = z.object({
      enabled: z.boolean().optional(),
      schedule: z.string().trim().max(100).optional(),
      target: z.number().int().min(0).max(2000).optional(),
      storeContent: z.boolean().optional(),
    }).parse(request.body)
    if (body.enabled === undefined && body.schedule === undefined && body.target === undefined &&
        body.storeContent === undefined)
      throw new HttpError(422, 'invalid_request')
    const rows = await updateSeedPoolSettings(registry, gameId, body)
    if (!rows) throw new HttpError(404, 'seed_pool_unavailable')
    return rows
  })

  app.post('/api/admin/seed-pools/:game/fill', async request => {
    await requireUser(request, 'admin')
    const gameId = gameParam.parse((request.params as { game: string }).game)
    try { await requestSeedPoolFill(gameId) } catch { throw new HttpError(404, 'seed_pool_unavailable') }
    return { queued: true }
  })
}
