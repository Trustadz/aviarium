import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { GameDefinition, GameRegistry } from '../../../packages/game-sdk/src/game.js'
import { pool } from './config.js'
import { nextRun, scheduleSchema } from './backups.js'

export interface SeedPoolSettings {
  game_id: string
  enabled: boolean
  schedule: string
  targets: Record<string, number>
  schedule_since: Date
  last_run_at: Date | null
  last_error: string | null
  requested_at: Date | null
  updated_at: Date
}

export interface SeedRatingRow {
  game_id: string
  generator_version: number
  seed: string
  tier: string
  score: number
  metrics: Record<string, unknown>
  status: 'rated' | 'pending' | 'rejected'
  source: 'pregen' | 'played' | 'shared'
  shape: string | null
  width: number | null
  height: number | null
  cells: number | null
  checkpoints: number | null
  walls: number | null
  created_at: Date
  rated_at: Date | null
  last_played_at: Date | null
  play_count: number
  challenge_used_at: Date | null
}

type RatedGame = GameDefinition<any, any, any, any> & {
  generation: NonNullable<GameDefinition<any, any, any, any>['generation']> & {
    rate: NonNullable<NonNullable<GameDefinition<any, any, any, any>['generation']>['rate']>
    ratingTiers: readonly string[]
  }
}

function poolGames(registry: GameRegistry) {
  const result = new Map<string, RatedGame>()
  for (const { definition } of registry.all()) {
    const generation = definition.generation
    if (!generation?.rate || !generation.ratingTiers?.length) continue
    result.set(definition.id, definition as RatedGame)
  }
  return result
}

async function ensureSettings(games: ReadonlyMap<string, RatedGame>) {
  for (const gameId of games.keys())
    await pool.query('INSERT INTO game_seed_pool_settings(game_id) VALUES($1) ON CONFLICT (game_id) DO NOTHING', [gameId])
}

function targetsFor(definition: RatedGame, raw: unknown): Record<string, number> {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  return Object.fromEntries(definition.generation.ratingTiers.map(tier => {
    const value = source[tier]
    return [tier, typeof value === 'number' && Number.isFinite(value)
      ? Math.max(0, Math.min(2000, Math.floor(value))) : 250]
  }))
}

export async function readPoolSettings(gameId?: string): Promise<SeedPoolSettings[]> {
  const { rows } = await pool.query<SeedPoolSettings>(gameId
    ? 'SELECT * FROM game_seed_pool_settings WHERE game_id=$1'
    : 'SELECT * FROM game_seed_pool_settings ORDER BY game_id', gameId ? [gameId] : [])
  return rows
}

interface RatedSeed {
  tier: string
  score: number
  metrics: Record<string, unknown>
  shape: string | null
  width: number | null
  height: number | null
  cells: number | null
  checkpoints: number | null
  walls: number | null
}

function metricNumber(metrics: Record<string, unknown>, key: string) {
  const value = metrics[key]
  return typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : null
}

async function generateRated(definition: RatedGame, seed: string): Promise<RatedSeed> {
  const generation = definition.generation
  const content = await generation.generate(seed, generation.options.defaults as never)
  if (!content) throw new Error('seed_generation_failed')
  if (generation.verify) await generation.verify(content, generation.options.defaults as never)
  const rating = await generation.rate(content, generation.options.defaults as never)
  if (!generation.ratingTiers.includes(rating.tier)) throw new Error('seed_rating_unknown_tier')
  const metrics = rating.metrics && typeof rating.metrics === 'object'
    ? rating.metrics as Record<string, unknown> : {}
  return {
    tier: rating.tier,
    score: Math.round(rating.score),
    metrics,
    shape: typeof metrics.shape === 'string' ? metrics.shape : null,
    width: metricNumber(metrics, 'width'),
    height: metricNumber(metrics, 'height'),
    cells: metricNumber(metrics, 'cells'),
    checkpoints: metricNumber(metrics, 'checkpoints'),
    walls: metricNumber(metrics, 'walls'),
  }
}

async function storeRating(definition: RatedGame, version: number, seed: string, rated: RatedSeed,
  source: 'pregen' | 'played' | 'shared') {
  await pool.query(`INSERT INTO game_seed_ratings(game_id,generator_version,seed,tier,score,metrics,status,source,
      shape,width,height,cells,checkpoints,walls,rated_at,last_played_at,play_count)
    VALUES($1,$2,$3,$4,$5,$6,'rated',$7,$8,$9,$10,$11,$12,$13,now(),CASE WHEN $7='played' THEN now() END,1)
    ON CONFLICT (game_id,generator_version,seed) DO UPDATE SET
      tier=EXCLUDED.tier,score=EXCLUDED.score,metrics=EXCLUDED.metrics,status='rated',
      source=CASE WHEN game_seed_ratings.source='pregen' THEN game_seed_ratings.source ELSE EXCLUDED.source END,
      shape=EXCLUDED.shape,width=EXCLUDED.width,height=EXCLUDED.height,cells=EXCLUDED.cells,
      checkpoints=EXCLUDED.checkpoints,walls=EXCLUDED.walls,rated_at=now()`,
  [definition.id, version, seed, rated.tier, rated.score, JSON.stringify(rated.metrics), source,
    rated.shape, rated.width, rated.height, rated.cells, rated.checkpoints, rated.walls])
}

export async function rateSeed(gameId: string, seed: string, version: number,
  source: 'pregen' | 'played' | 'shared' = 'pregen'): Promise<SeedRatingRow | undefined> {
  const games = poolGames(gameRegistryForPools())
  const definition = games.get(gameId)
  if (!definition || version !== definition.generation.version) return undefined
  const existing = await pool.query<SeedRatingRow>(
    'SELECT * FROM game_seed_ratings WHERE game_id=$1 AND generator_version=$2 AND seed=$3',
    [gameId, version, seed])
  if (existing.rows[0]?.status === 'rated') return existing.rows[0]
  let rated: RatedSeed
  try { rated = await generateRated(definition, seed) }
  catch (error) {
    await pool.query(`INSERT INTO game_seed_ratings(game_id,generator_version,seed,tier,score,status,source)
      VALUES($1,$2,$3,'',0,'rejected',$4) ON CONFLICT (game_id,generator_version,seed) DO UPDATE SET status='rejected'`,
    [gameId, version, seed, source])
    throw error
  }
  await storeRating(definition, version, seed, rated, source)
  const { rows: [row] } = await pool.query<SeedRatingRow>(
    'SELECT * FROM game_seed_ratings WHERE game_id=$1 AND generator_version=$2 AND seed=$3',
    [gameId, version, seed])
  return row
}

/** Registry lookup is injected by the caller where possible; the server module uses the singleton. */
let registryForPools: GameRegistry | undefined
export function configureSeedPoolRegistry(registry: GameRegistry) {
  registryForPools = registry
}
function gameRegistryForPools(): GameRegistry {
  if (!registryForPools) throw new Error('seed_pool_registry_missing')
  return registryForPools
}

export async function seedPoolCounts(gameId: string, version: number) {
  const { rows } = await pool.query<{ tier: string; count: string }>(
    `SELECT tier, count(*)::text AS count FROM game_seed_ratings
      WHERE game_id=$1 AND generator_version=$2 AND status='rated' GROUP BY tier`, [gameId, version])
  return Object.fromEntries(rows.map(row => [row.tier, Number(row.count)]))
}

/** Approved seeds that no player has played and no daily has consumed. */
export async function seedPoolUnplayedCounts(gameId: string, version: number) {
  const { rows } = await pool.query<{ tier: string; count: string }>(
    `SELECT tier, count(*)::text AS count FROM game_seed_ratings
      WHERE game_id=$1 AND generator_version=$2 AND status='rated'
        AND play_count=0 AND challenge_used_at IS NULL
      GROUP BY tier`, [gameId, version])
  return Object.fromEntries(rows.map(row => [row.tier, Number(row.count)]))
}

export async function seedPoolAdminView(registry: GameRegistry) {
  const games = poolGames(registry)
  await ensureSettings(games)
  const settings = await readPoolSettings()
  const rows = []
  for (const setting of settings) {
    const definition = games.get(setting.game_id)
    if (!definition) continue
    const version = definition.generation.version
    const counts = await seedPoolCounts(setting.game_id, version)
    const unplayed = await seedPoolUnplayedCounts(setting.game_id, version)
    const pending = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM game_seed_ratings WHERE game_id=$1 AND generator_version=$2 AND status='pending'",
      [setting.game_id, version])
    const targets = targetsFor(definition, setting.targets)
    const from = setting.last_run_at && setting.last_run_at > setting.schedule_since
      ? setting.last_run_at : setting.schedule_since
    rows.push({
      game: setting.game_id,
      enabled: setting.enabled,
      schedule: setting.schedule,
      targets,
      counts: Object.fromEntries(definition.generation.ratingTiers.map(tier => [tier, counts[tier] ?? 0])),
      unplayed: Object.fromEntries(definition.generation.ratingTiers.map(tier => [tier, unplayed[tier] ?? 0])),
      tiers: definition.generation.ratingTiers,
      pending: Number(pending.rows[0]?.count ?? 0),
      generatorVersion: version,
      lastRunAt: setting.last_run_at,
      lastError: setting.last_error,
      requestedAt: setting.requested_at,
      nextRun: setting.enabled ? nextRun(setting.schedule, from) : null,
    })
  }
  return rows
}

export async function updateSeedPoolSettings(registry: GameRegistry, gameId: string, input: {
  enabled?: boolean; schedule?: string; targets?: Record<string, number>
}) {
  const games = poolGames(registry)
  const definition = games.get(gameId)
  if (!definition) return undefined
  await ensureSettings(games)
  const current = (await readPoolSettings(gameId))[0]
  if (!current) return undefined
  const schedule = input.schedule === undefined ? current.schedule : scheduleSchema.parse(input.schedule)
  const enabled = input.enabled ?? current.enabled
  const targets = targetsFor(definition, input.targets ?? current.targets)
  await pool.query(`UPDATE game_seed_pool_settings SET enabled=$1,schedule=$2,targets=$3,
      schedule_since=CASE WHEN schedule=$2 THEN schedule_since ELSE now() END,updated_at=now()
    WHERE game_id=$4`, [enabled, schedule, JSON.stringify(targets), gameId])
  return seedPoolAdminView(registry)
}

export async function requestSeedPoolFill(gameId: string) {
  await pool.query('UPDATE game_seed_pool_settings SET requested_at=now(),last_error=NULL WHERE game_id=$1', [gameId])
}

async function fillPool(definition: RatedGame, setting: SeedPoolSettings, budgetMs: number) {
  const version = definition.generation.version
  const targets = targetsFor(definition, setting.targets)
  // The targets are the daily reserve: unplayed approved seeds. Quick Play can
  // also use them; only a challenge consumption removes one from the reserve.
  const counts = await seedPoolUnplayedCounts(definition.id, version)
  const deficits = new Map(Object.entries(targets).map(([tier, target]) => [tier, Math.max(0, target - (counts[tier] ?? 0))]))
  if ([...deficits.values()].every(value => value === 0)) return counts
  const started = Date.now()
  let attempts = 0
  while (attempts < 20_000 && Date.now() - started < budgetMs) {
    const targetTier = [...deficits.entries()].find(([, value]) => value > 0)?.[0]
    if (!targetTier) break
    attempts += 1
    const nonce = randomBytes(10).toString('hex')
    const seed = definition.generation.seedForTier?.(targetTier, nonce) ?? nonce
    let rated: RatedSeed
    try { rated = await generateRated(definition, seed) } catch { continue }
    const deficit = deficits.get(rated.tier) ?? 0
    if (deficit <= 0) continue
    const inserted = await pool.query(`INSERT INTO game_seed_ratings(game_id,generator_version,seed,tier,score,metrics,
        status,source,shape,width,height,cells,checkpoints,walls,rated_at)
      VALUES($1,$2,$3,$4,$5,$6,'rated','pregen',$7,$8,$9,$10,$11,$12,now())
      ON CONFLICT (game_id,generator_version,seed) DO NOTHING RETURNING seed`,
    [definition.id, version, seed, rated.tier, rated.score, JSON.stringify(rated.metrics),
      rated.shape, rated.width, rated.height, rated.cells, rated.checkpoints, rated.walls])
    if (inserted.rowCount) deficits.set(rated.tier, deficit - 1)
  }
  return seedPoolUnplayedCounts(definition.id, version)
}

async function ratePending(registry: GameRegistry, limit = 20) {
  const games = poolGames(registry)
  const { rows } = await pool.query<SeedRatingRow>(`SELECT * FROM game_seed_ratings
    WHERE status='pending' ORDER BY created_at LIMIT $1`, [limit])
  for (const row of rows) {
    const definition = games.get(row.game_id)
    if (!definition || row.generator_version !== definition.generation.version) {
      await pool.query("UPDATE game_seed_ratings SET status='rejected' WHERE game_id=$1 AND generator_version=$2 AND seed=$3",
        [row.game_id, row.generator_version, row.seed])
      continue
    }
    try {
      const rated = await generateRated(definition, row.seed)
      await storeRating(definition, row.generator_version, row.seed, rated, 'played')
    } catch {
      await pool.query("UPDATE game_seed_ratings SET status='rejected' WHERE game_id=$1 AND generator_version=$2 AND seed=$3",
        [row.game_id, row.generator_version, row.seed])
    }
  }
}

export async function seedPoolTick(registry: GameRegistry, signal?: AbortSignal) {
  const games = poolGames(registry)
  await ensureSettings(games)
  await ratePending(registry)
  const settings = await readPoolSettings()
  for (const setting of settings) {
    if (signal?.aborted) return
    const definition = games.get(setting.game_id)
    if (!definition || !setting.enabled && !setting.requested_at) continue
    const from = setting.last_run_at && setting.last_run_at > setting.schedule_since
      ? setting.last_run_at : setting.schedule_since
    let due = Boolean(setting.requested_at)
    if (!due) {
      try { const next = nextRun(setting.schedule, from); due = Boolean(next && next <= new Date()) }
      catch { due = false }
    }
    if (!due) continue
    await pool.query('UPDATE game_seed_pool_settings SET requested_at=NULL,last_run_at=now(),last_error=NULL WHERE game_id=$1',
      [setting.game_id])
    try {
      const counts = await fillPool(definition, setting, 20_000)
      const targets = targetsFor(definition, setting.targets)
      if (Object.entries(targets).some(([tier, target]) => (counts[tier] ?? 0) < target))
        await pool.query('UPDATE game_seed_pool_settings SET requested_at=now() WHERE game_id=$1', [setting.game_id])
    } catch (error) {
      await pool.query('UPDATE game_seed_pool_settings SET last_error=$1 WHERE game_id=$2',
        [error instanceof Error ? error.message.slice(0, 300) : 'Seed pool fill failed', setting.game_id])
    }
  }
}

export async function runSeedPools(registry: GameRegistry, signal: AbortSignal) {
  while (!signal.aborted) {
    try {
      const connection = await pool.connect()
      try {
        const { rows: [lock] } = await connection.query('SELECT pg_try_advisory_lock(14016435) AS acquired')
        if (lock.acquired) {
          try { await seedPoolTick(registry, signal) }
          finally { await connection.query('SELECT pg_advisory_unlock(14016435)') }
        }
      } finally { connection.release() }
    } catch (error) { console.error('Seed pool tick failed', error) }
    await delay(30_000, undefined, { signal }).catch(error => { if (!signal.aborted) throw error })
  }
}

// ---------------------------------------------------------------------------
// Public seed pool queries
// ---------------------------------------------------------------------------

export async function listPoolSeeds(gameId: string, version: number, tier: string, limit = 250) {
  const { rows } = await pool.query(`SELECT seed,tier,score,shape,width,height,cells,checkpoints,walls
    FROM game_seed_ratings WHERE game_id=$1 AND generator_version=$2 AND tier=$3 AND status='rated'
    ORDER BY created_at DESC LIMIT $4`, [gameId, version, tier, Math.min(500, Math.max(1, limit))])
  return rows
}

/** Atomically reserve the next unplayed approved seed for a daily challenge. */
export async function drawChallengeSeed(gameId: string, version: number, tier: string,
  selectionKey: string): Promise<{ seed: string; tier: string } | undefined> {
  const games = poolGames(gameRegistryForPools())
  const definition = games.get(gameId)
  if (!definition || version !== definition.generation.version ||
      !definition.generation.ratingTiers.includes(tier)) return undefined
  const { rows: [row] } = await pool.query<{ seed: string; tier: string }>(`
    UPDATE game_seed_ratings SET challenge_used_at=now()
    WHERE (game_id,generator_version,seed) = (
      SELECT game_id,generator_version,seed FROM game_seed_ratings
      WHERE game_id=$1 AND generator_version=$2 AND tier=$3 AND status='rated'
        AND play_count=0 AND challenge_used_at IS NULL
      ORDER BY md5(seed || $4), seed
      LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING seed,tier`, [gameId, version, tier, selectionKey])
  return row
}

export async function ratingForSeed(gameId: string, version: number, seed: string) {
  const { rows: [row] } = await pool.query(`SELECT seed,tier,score,shape,width,height,cells,checkpoints,walls,
      status,play_count FROM game_seed_ratings
    WHERE game_id=$1 AND generator_version=$2 AND seed=$3`, [gameId, version, seed])
  return row
}

export async function reportSeedPlay(gameId: string, version: number, seed: string,
  source: 'pregen' | 'played' | 'shared' = 'played') {
  const games = poolGames(gameRegistryForPools())
  const definition = games.get(gameId)
  if (!definition || version !== definition.generation.version) return undefined
  const rating = await ratingForSeed(gameId, version, seed)
  if (rating?.status === 'rated') {
    await pool.query(`UPDATE game_seed_ratings SET play_count=play_count+1,last_played_at=now()
      WHERE game_id=$1 AND generator_version=$2 AND seed=$3`, [gameId, version, seed])
    return ratingForSeed(gameId, version, seed)
  }
  return rateSeed(gameId, seed, version, source)
}

export async function drawPoolSeed(gameId: string, version: number, tier: string, attempts = 120) {
  const games = poolGames(gameRegistryForPools())
  const definition = games.get(gameId)
  if (!definition || version !== definition.generation.version || !definition.generation.ratingTiers.includes(tier))
    return undefined
  const existing = await pool.query(`SELECT seed,tier,score,shape,width,height,cells,checkpoints,walls
    FROM game_seed_ratings WHERE game_id=$1 AND generator_version=$2 AND tier=$3 AND status='rated'
    ORDER BY random() LIMIT 1`, [gameId, version, tier])
  if (existing.rows[0]) return existing.rows[0]
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const nonce = randomBytes(10).toString('hex')
    const seed = definition.generation.seedForTier?.(tier, nonce) ?? nonce
    let rated: RatedSeed
    try { rated = await generateRated(definition, seed) } catch { continue }
    if (rated.tier !== tier) continue
    await storeRating(definition, version, seed, rated, 'pregen')
    return { seed, tier: rated.tier, score: rated.score, shape: rated.shape, width: rated.width,
      height: rated.height, cells: rated.cells, checkpoints: rated.checkpoints, walls: rated.walls }
  }
  return undefined
}

export { poolGames }
