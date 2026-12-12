import { api } from './api.js'

export interface SeedPoolEntry {
  seed: string
  tier: string
  score?: number
  shape?: string | null
  width?: number | null
  height?: number | null
  cells?: number | null
  checkpoints?: number | null
  walls?: number | null
  /** The approved board, stored with its seed so Quick Play can render it directly. */
  content?: unknown
}

interface CachedPool { at: number; seeds: SeedPoolEntry[] }
interface PendingReport { game: string; seed: string; version: number; tier?: string; source?: 'pregen' | 'played' | 'shared'; account?: string }

const cachePrefix = 'aviarium:seed-pool:'
const lastPrefix = 'aviarium:seed-last:'
const queueKey = 'aviarium:seed-reports'
const cacheTtl = 30 * 60_000

let seedPoolAccount: string | undefined

/** The signed-in account whose personal play history the pool is filtered by. */
export function setSeedPoolAccount(id?: string) { seedPoolAccount = id }

function scope() { return seedPoolAccount ?? 'anon' }

function readCache(game: string, version: number, tier: string): CachedPool | undefined {
  try {
    const raw = localStorage.getItem(cachePrefix + game + ':' + version + ':' + tier + ':' + scope())
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as CachedPool
    return Array.isArray(parsed.seeds) ? parsed : undefined
  } catch { return undefined }
}

function writeCache(game: string, version: number, tier: string, seeds: SeedPoolEntry[],
  at = Date.now()) {
  try {
    localStorage.setItem(cachePrefix + game + ':' + version + ':' + tier + ':' + scope(),
      JSON.stringify({ at, seeds }))
  } catch { /* The fetched list is still usable for this session. */ }
}

function removePoolSeed(game: string, version: number, tier: string, seed: string) {
  const cached = readCache(game, version, tier)
  if (!cached) return
  const seeds = cached.seeds.filter(entry => entry.seed !== seed)
  if (seeds.length !== cached.seeds.length) writeCache(game, version, tier, seeds, cached.at)
}

function online() {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

const historyLimit = 12

function recentSeeds(game: string, version: number, tier: string): string[] {
  try {
    const raw = localStorage.getItem(lastPrefix + game + ':' + version + ':' + tier + ':' + scope())
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (Array.isArray(parsed)) return parsed.filter((seed): seed is string => typeof seed === 'string')
    return typeof parsed === 'string' ? [parsed] : []
  } catch { return [] }
}

function rememberSeed(game: string, version: number, tier: string, seed: string) {
  try {
    const recent = recentSeeds(game, version, tier).filter(value => value !== seed)
    recent.push(seed)
    localStorage.setItem(lastPrefix + game + ':' + version + ':' + tier + ':' + scope(),
      JSON.stringify(recent.slice(-historyLimit)))
  } catch { /* The next random pick can still repeat once. */ }
}

function randomEntry(seeds: readonly SeedPoolEntry[], exclude: readonly string[] = []) {
  if (!seeds.length) return undefined
  const available = seeds.filter(entry => !exclude.includes(entry.seed))
  if (available.length) return available[Math.floor(Math.random() * available.length)]
  // The pool is smaller than the recent history: cycle through every board
  // before repeating one, and never repeat the immediately previous board.
  const last = exclude[exclude.length - 1]
  const cycle = seeds.length > 1 && last !== undefined
    ? seeds.filter(entry => entry.seed !== last) : seeds
  return cycle[Math.floor(Math.random() * cycle.length)]
}

export async function poolSeeds(game: string, tier: string, version: number,
  force = false): Promise<SeedPoolEntry[]> {
  const cached = readCache(game, version, tier)
  if (!force && cached && Date.now() - cached.at < cacheTtl && cached.seeds.length) return cached.seeds
  try {
    const params = new URLSearchParams({ tier, version: String(version), content: '1' })
    // Ask for the stored board for every game. The server decides whether that
    // game stores content; when it does not, it returns seeds only.
    const result = await api<{ seeds: SeedPoolEntry[] }>('/games/' + game + '/seed-pool?' +
      params.toString(), undefined, seedPoolAccount)
    writeCache(game, version, tier, result.seeds)
    return result.seeds
  } catch {
    return cached?.seeds ?? []
  }
}

/** Pick a pre-rated seed for a tier, with a server-side one-off fallback. */
export async function pickPoolSeed(game: string, tier: string, version: number,
  minimum = 2): Promise<SeedPoolEntry | undefined> {
  const cached = readCache(game, version, tier)
  const recent = recentSeeds(game, version, tier)
  // A tiny pool is not a pool: it would pin every Quick Play start to the same
  // few boards until the cache expires. Keep fetching while the pool is still
  // small so a growing server pool becomes visible promptly.
  const cacheFloor = game === 'zip' ? 200 : 12
  const fresh = cached !== undefined && Date.now() - cached.at < cacheTtl
  const fullEnough = cached !== undefined && cached.seeds.length >= Math.max(minimum, cacheFloor)
  // Offline: use whatever is cached, even if the list is ageing. Online: top up
  // when the list is old or has been drawn down by played boards.
  if (cached && cached.seeds.length >= minimum && (!online() || (fresh && fullEnough))) {
    const entry = randomEntry(cached.seeds, recent)
    if (entry) {
      rememberSeed(game, version, tier, entry.seed)
      removePoolSeed(game, version, tier, entry.seed)
      return entry
    }
  }
  const seeds = await poolSeeds(game, tier, version, true)
  if (seeds.length >= minimum) {
    const entry = randomEntry(seeds, recent)
    if (entry) {
      rememberSeed(game, version, tier, entry.seed)
      removePoolSeed(game, version, tier, entry.seed)
      return entry
    }
  }
  return undefined
}

/**
 * Download every tier's approved boards. This is what makes the full pool
 * available offline; the normal pick path only needs one tier at a time.
 */
export async function warmPool(game: string, version: number, tiers: readonly string[],
  force = false) {
  await Promise.all(tiers.map(tier => poolSeeds(game, tier, version, force)))
}

export async function lookupSeedRating(game: string, seed: string, version: number) {
  try {
    const result = await api<{ rating: (SeedPoolEntry & { status: string }) | null }>(
      '/games/' + game + '/seeds/' + version + '/' + encodeURIComponent(seed))
    return result.rating ?? undefined
  } catch { return undefined }
}

export function queueSeedReport(report: PendingReport) {
  try {
    const raw = localStorage.getItem(queueKey)
    const queue = raw ? JSON.parse(raw) as PendingReport[] : []
    if (!queue.some(item => item.game === report.game && item.seed === report.seed && item.version === report.version))
      queue.push(report)
    localStorage.setItem(queueKey, JSON.stringify(queue.slice(-100)))
  } catch { /* Reports are best-effort. */ }
}

export async function reportSeedPlayed(game: string, seed: string, version: number,
  tier?: string, source: PendingReport['source'] = 'played') {
  try {
    const result = await api<{ rating: SeedPoolEntry }>('/games/' + game + '/seeds/played', {
      method: 'POST', body: JSON.stringify({ seed, version, source }), headers: { 'Content-Type': 'application/json' },
    }, seedPoolAccount)
    return result.rating
  } catch {
    queueSeedReport({ game, seed, version, tier, source, account: seedPoolAccount })
    return undefined
  }
}

export async function flushSeedReports() {
  let queue: PendingReport[]
  try {
    const raw = localStorage.getItem(queueKey)
    queue = raw ? JSON.parse(raw) as PendingReport[] : []
  } catch { return }
  if (!queue.length) return
  const remaining: PendingReport[] = []
  for (const report of queue) {
    try {
      await api('/games/' + report.game + '/seeds/played', {
        method: 'POST', body: JSON.stringify({ seed: report.seed, version: report.version, source: report.source ?? 'played' }),
        headers: { 'Content-Type': 'application/json' },
      }, report.account ?? seedPoolAccount)
    } catch { remaining.push(report) }
  }
  try { localStorage.setItem(queueKey, JSON.stringify(remaining)) } catch { /* Best-effort delivery. */ }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void flushSeedReports() })
  void flushSeedReports()
}
