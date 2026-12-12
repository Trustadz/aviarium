import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { GameDefinition, GameRegistry } from '../../../packages/game-sdk/src/game.js'
import { pool } from './config.js'
import { nextRun, scheduleSchema } from './backups.js'

export interface SeedPoolSettings {
  game_id: string
  enabled: boolean
  schedule: string
  target: number
  store_content: boolean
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
  content: unknown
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

function targetFor(definition: RatedGame, raw: unknown): number {
  const fallback = definition.generation.poolTarget ?? 250
  return typeof raw === 'number' && Number.isFinite(raw)
    ? Math.max(0, Math.min(2000, Math.floor(raw))) : fallback
}

/** The game setting is the minimum unplayed reserve for every difficulty. */
function targetsFor(definition: RatedGame, target: number): Record<string, number> {
  return Object.fromEntries(definition.generation.ratingTiers.map(tier => [tier, target]))
}

function effectiveStoreContent(definition: RatedGame, setting: SeedPoolSettings | undefined) {
  return (setting?.store_content ?? true) && definition.generation.storeContent !== false
}

/** The most played boards any single player has consumed in each tier. */
async function maxPlayedByTier(gameId: string, version: number): Promise<Record<string, number>> {
  const { rows } = await pool.query<{ tier: string; count: string }>(`
    SELECT tier, max(count)::text AS count FROM (
      SELECT tier, account_id, count(*) AS count FROM game_seed_plays
      WHERE game_id=$1 AND generator_version=$2 GROUP BY tier, account_id
    ) grouped GROUP BY tier`, [gameId, version])
  return Object.fromEntries(rows.map(row => [row.tier, Number(row.count)]))
}

/** The shared catalog must contain enough boards for the most active player. */
async function catalogTargets(definition: RatedGame, setting: SeedPoolSettings) {
  const base = targetsFor(definition, targetFor(definition, setting.target))
  const maxPlayed = await maxPlayedByTier(definition.id, definition.generation.version)
  return Object.fromEntries(Object.entries(base).map(([tier, target]) =>
    [tier, target + (maxPlayed[tier] ?? 0)]))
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
  content: unknown
}

function metricNumber(metrics: Record<string, unknown>, key: string) {
  const value = metrics[key]
  return typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : null
}

async function generateRated(definition: RatedGame, seed: string,
  storeContent = true): Promise<RatedSeed> {
  const generation = definition.generation
  const content = await generation.generate(seed, generation.options.defaults as never)
  if (!content) throw new Error('seed_generation_failed')
  if (generation.verify) await generation.verify(content, generation.options.defaults as never)
  const rating = await generation.rate(content, generation.options.defaults as never)
  if (rating.confirmed === false) throw new Error('seed_rating_unconfirmed')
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
    content: storeContent ? content.content ?? null : null,
  }
}

async function storeRating(definition: RatedGame, version: number, seed: string, rated: RatedSeed,
  source: 'pregen' | 'played' | 'shared') {
  await pool.query(`INSERT INTO game_seed_ratings(game_id,generator_version,seed,tier,score,metrics,status,source,
      shape,width,height,cells,checkpoints,walls,content,rated_at,last_played_at,play_count)
    VALUES($1,$2,$3,$4,$5,$6,'rated',$7,$8,$9,$10,$11,$12,$13,$14,now(),CASE WHEN $7='played' THEN now() END,1)
    ON CONFLICT (game_id,generator_version,seed) DO UPDATE SET
      tier=EXCLUDED.tier,score=EXCLUDED.score,metrics=EXCLUDED.metrics,status='rated',
      source=CASE WHEN game_seed_ratings.source='pregen' THEN game_seed_ratings.source ELSE EXCLUDED.source END,
      shape=EXCLUDED.shape,width=EXCLUDED.width,height=EXCLUDED.height,cells=EXCLUDED.cells,
      checkpoints=EXCLUDED.checkpoints,walls=EXCLUDED.walls,content=EXCLUDED.content,rated_at=now()`,
  [definition.id, version, seed, rated.tier, rated.score, JSON.stringify(rated.metrics), source,
    rated.shape, rated.width, rated.height, rated.cells, rated.checkpoints, rated.walls,
    JSON.stringify(rated.content)])
}

/**
 * Insert a game's approved bootstrap seeds once. This keeps a cold pool varied
 * instead of pinning Quick Play to one fallback board. The pool rates each seed
 * and only stores it when the measured tier matches the declared one.
 */
async function bootstrapPool(definition: RatedGame, storeContent = true) {
  const entries = definition.generation.bootstrapSeeds
  if (!entries?.length) return
  const version = definition.generation.version
  for (const entry of entries) {
    const existing = await pool.query<{ content: unknown }>(
      'SELECT content FROM game_seed_ratings WHERE game_id=$1 AND generator_version=$2 AND seed=$3',
      [definition.id, version, entry.seed])
    if (existing.rowCount && (!storeContent || existing.rows[0]?.content)) continue
    try {
      const rated = await generateRated(definition, entry.seed, storeContent)
      if (rated.tier !== entry.tier) continue
      if (existing.rowCount) {
        await pool.query(`UPDATE game_seed_ratings SET tier=$1,score=$2,metrics=$3,content=$4,rated_at=now()
          WHERE game_id=$5 AND generator_version=$6 AND seed=$7`,
        [rated.tier, rated.score, JSON.stringify(rated.metrics), JSON.stringify(rated.content),
          definition.id, version, entry.seed])
        continue
      }
      await pool.query(`INSERT INTO game_seed_ratings(game_id,generator_version,seed,tier,score,metrics,
          status,source,shape,width,height,cells,checkpoints,walls,content,rated_at)
        VALUES($1,$2,$3,$4,$5,$6,'rated','pregen',$7,$8,$9,$10,$11,$12,$13,now())
        ON CONFLICT (game_id,generator_version,seed) DO NOTHING`,
      [definition.id, version, entry.seed, rated.tier, rated.score, JSON.stringify(rated.metrics),
        rated.shape, rated.width, rated.height, rated.cells, rated.checkpoints, rated.walls,
        JSON.stringify(rated.content)])
    } catch { /* A bad bootstrap seed must not stop the pool. */ }
  }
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
  const setting = (await readPoolSettings(gameId))[0]
  const storeContent = effectiveStoreContent(definition, setting)
  let rated: RatedSeed
  try { rated = await generateRated(definition, seed, storeContent) }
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
    const target = targetFor(definition, setting.target)
    const targets = await catalogTargets(definition, setting)
    const maxPlayed = await maxPlayedByTier(setting.game_id, version)
    const from = setting.last_run_at && setting.last_run_at > setting.schedule_since
      ? setting.last_run_at : setting.schedule_since
    rows.push({
      game: setting.game_id,
      enabled: setting.enabled,
      schedule: setting.schedule,
      target,
      targets,
      storeContent: effectiveStoreContent(definition, setting),
      maxPlayed: Object.fromEntries(definition.generation.ratingTiers.map(tier => [tier, maxPlayed[tier] ?? 0])),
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
  enabled?: boolean; schedule?: string; target?: number; storeContent?: boolean
}) {
  const games = poolGames(registry)
  const definition = games.get(gameId)
  if (!definition) return undefined
  await ensureSettings(games)
  const current = (await readPoolSettings(gameId))[0]
  if (!current) return undefined
  const schedule = input.schedule === undefined ? current.schedule : scheduleSchema.parse(input.schedule)
  const enabled = input.enabled ?? current.enabled
  const target = targetFor(definition, input.target ?? current.target)
  const storeContent = input.storeContent ?? current.store_content
  await pool.query(`UPDATE game_seed_pool_settings SET enabled=$1,schedule=$2,target=$3,store_content=$4,
      schedule_since=CASE WHEN schedule=$2 THEN schedule_since ELSE now() END,updated_at=now()
    WHERE game_id=$5`, [enabled, schedule, target, storeContent, gameId])
  return seedPoolAdminView(registry)
}

export async function requestSeedPoolFill(gameId: string) {
  await pool.query('UPDATE game_seed_pool_settings SET requested_at=now(),last_error=NULL WHERE game_id=$1', [gameId])
}

async function fillPool(definition: RatedGame, setting: SeedPoolSettings, budgetMs: number) {
  const version = definition.generation.version
  const storeContent = effectiveStoreContent(definition, setting)
  // The catalog must cover the target reserve for every player, including the
  // player who has consumed the most boards. The catalog itself is shared.
  const targets = await catalogTargets(definition, setting)
  const counts = await seedPoolCounts(definition.id, version)
  const deficits = new Map(Object.entries(targets).map(([tier, target]) => [tier, Math.max(0, target - (counts[tier] ?? 0))]))
  if ([...deficits.values()].every(value => value === 0)) return counts
  const started = Date.now()
  let attempts = 0
  while (attempts < 20_000 && Date.now() - started < budgetMs) {
    // Yield before each attempt so a long fill never starves request handling.
    await new Promise<void>(resolve => setImmediate(resolve))
    // The per-game target is split evenly; fill the tier furthest below its
    // share first.
    const targetTier = [...deficits.entries()]
      .filter(([, value]) => value > 0)
      .sort((left, right) => (targets[left[0]] ?? 250) - (targets[right[0]] ?? 250)
        || right[1] - left[1])[0]?.[0]
    if (!targetTier) break
    attempts += 1
    const nonce = randomBytes(10).toString('hex')
    const seed = definition.generation.seedForTier?.(targetTier, nonce) ?? nonce
    let rated: RatedSeed
    try { rated = await generateRated(definition, seed, storeContent) } catch { continue }
    const deficit = deficits.get(rated.tier) ?? 0
    if (deficit <= 0) continue
    const inserted = await pool.query(`INSERT INTO game_seed_ratings(game_id,generator_version,seed,tier,score,metrics,
        status,source,shape,width,height,cells,checkpoints,walls,content,rated_at)
      VALUES($1,$2,$3,$4,$5,$6,'rated','pregen',$7,$8,$9,$10,$11,$12,$13,now())
      ON CONFLICT (game_id,generator_version,seed) DO NOTHING RETURNING seed`,
    [definition.id, version, seed, rated.tier, rated.score, JSON.stringify(rated.metrics),
      rated.shape, rated.width, rated.height, rated.cells, rated.checkpoints, rated.walls,
      JSON.stringify(rated.content)])
    if (inserted.rowCount) deficits.set(rated.tier, deficit - 1)
  }
  return seedPoolCounts(definition.id, version)
}

async function ratePending(registry: GameRegistry, settings: readonly SeedPoolSettings[], limit = 20) {
  const games = poolGames(registry)
  const store = new Map(settings.map(setting => [setting.game_id, setting.store_content]))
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
      const rated = await generateRated(definition, row.seed,
        (store.get(row.game_id) ?? true) && definition.generation.storeContent !== false)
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
  const settings = await readPoolSettings()
  for (const setting of settings) {
    const definition = games.get(setting.game_id)
    if (definition) await bootstrapPool(definition, effectiveStoreContent(definition, setting))
  }
  await ratePending(registry, settings)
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
    if (!due) {
      // A restart (or a migration reset) must not leave an unmet pool asleep
      // until the daily schedule. Keep filling until every difficulty has at
      // least the configured minimum.
      const counts = await seedPoolCounts(definition.id, definition.generation.version)
      const targets = await catalogTargets(definition, setting)
      due = definition.generation.ratingTiers.some(tier => (counts[tier] ?? 0) < (targets[tier] ?? 0))
    }
    if (!due) continue
    await pool.query('UPDATE game_seed_pool_settings SET requested_at=NULL,last_run_at=now(),last_error=NULL WHERE game_id=$1',
      [setting.game_id])
    try {
      const counts = await fillPool(definition, setting, 20_000)
      const targets = await catalogTargets(definition, setting)
      if (definition.generation.ratingTiers.some(tier => (counts[tier] ?? 0) < (targets[tier] ?? 0)))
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

export async function listPoolSeeds(gameId: string, version: number, tier: string, limit = 250,
  includeContent = false, accountId?: string) {
  const columns = includeContent
    ? 'r.seed,r.tier,r.score,r.shape,r.width,r.height,r.cells,r.checkpoints,r.walls,r.content'
    : 'r.seed,r.tier,r.score,r.shape,r.width,r.height,r.cells,r.checkpoints,r.walls'
  const params: unknown[] = [gameId, version, tier, Math.min(500, Math.max(1, limit))]
  let played = ''
  if (accountId) {
    params.push(accountId)
    played = `AND NOT EXISTS (SELECT 1 FROM game_seed_plays p
      WHERE p.account_id=$5 AND p.game_id=$1 AND p.generator_version=$2 AND p.seed=r.seed)`
  }
  const { rows } = await pool.query(`SELECT ${columns}
    FROM game_seed_ratings r WHERE r.game_id=$1 AND r.generator_version=$2 AND r.tier=$3
      AND r.status='rated' ${played}
    ORDER BY r.created_at DESC LIMIT $4`, params)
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
        AND challenge_used_at IS NULL
      ORDER BY md5(seed || $4), seed
      LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING seed,tier`, [gameId, version, tier, selectionKey])
  return row
}

export async function ratingForSeed(gameId: string, version: number, seed: string) {
  const { rows: [row] } = await pool.query(`SELECT seed,tier,score,shape,width,height,cells,checkpoints,walls,
      content,status,play_count FROM game_seed_ratings
    WHERE game_id=$1 AND generator_version=$2 AND seed=$3`, [gameId, version, seed])
  return row
}

async function recordSeedPlay(gameId: string, version: number, seed: string, tier: string,
  accountId: string) {
  await pool.query(`INSERT INTO game_seed_plays(account_id,game_id,generator_version,seed,tier)
    VALUES($1,$2,$3,$4,$5)
    ON CONFLICT (account_id,game_id,generator_version,seed)
    DO UPDATE SET tier=EXCLUDED.tier,played_at=now()`, [accountId, gameId, version, seed, tier])
}

export async function reportSeedPlay(gameId: string, version: number, seed: string,
  source: 'pregen' | 'played' | 'shared' = 'played', accountId?: string) {
  const games = poolGames(gameRegistryForPools())
  const definition = games.get(gameId)
  if (!definition || version !== definition.generation.version) return undefined
  const rating = await ratingForSeed(gameId, version, seed)
  if (rating?.status === 'rated') {
    await pool.query(`UPDATE game_seed_ratings SET play_count=play_count+1,last_played_at=now()
      WHERE game_id=$1 AND generator_version=$2 AND seed=$3`, [gameId, version, seed])
    if (accountId) await recordSeedPlay(gameId, version, seed, rating.tier, accountId)
    return ratingForSeed(gameId, version, seed)
  }
  const rated = await rateSeed(gameId, seed, version, source)
  if (rated && accountId && rated.status === 'rated')
    await recordSeedPlay(gameId, version, seed, rated.tier, accountId)
  return rated
}

export async function drawPoolSeed(gameId: string, version: number, tier: string, attempts = 120) {
  const games = poolGames(gameRegistryForPools())
  const definition = games.get(gameId)
  if (!definition || version !== definition.generation.version || !definition.generation.ratingTiers.includes(tier))
    return undefined
  const setting = (await readPoolSettings(gameId))[0]
  const storeContent = effectiveStoreContent(definition, setting)
  const existing = await pool.query(`SELECT seed,tier,score,shape,width,height,cells,checkpoints,walls
    FROM game_seed_ratings WHERE game_id=$1 AND generator_version=$2 AND tier=$3 AND status='rated'
    ORDER BY random() LIMIT 1`, [gameId, version, tier])
  if (existing.rows[0]) return existing.rows[0]
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const nonce = randomBytes(10).toString('hex')
    const seed = definition.generation.seedForTier?.(tier, nonce) ?? nonce
    let rated: RatedSeed
    try { rated = await generateRated(definition, seed, storeContent) } catch { continue }
    if (rated.tier !== tier) continue
    await storeRating(definition, version, seed, rated, 'pregen')
    return { seed, tier: rated.tier, score: rated.score, shape: rated.shape, width: rated.width,
      height: rated.height, cells: rated.cells, checkpoints: rated.checkpoints, walls: rated.walls }
  }
  return undefined
}

export { poolGames }
