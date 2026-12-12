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
}

interface CachedPool { at: number; seeds: SeedPoolEntry[] }
interface PendingReport { game: string; seed: string; version: number; tier?: string; source?: 'pregen' | 'played' | 'shared' }

const cachePrefix = 'aviarium:seed-pool:'
const lastPrefix = 'aviarium:seed-last:'
const queueKey = 'aviarium:seed-reports'
const cacheTtl = 30 * 60_000

function readCache(game: string, version: number, tier: string): CachedPool | undefined {
  try {
    const raw = localStorage.getItem(cachePrefix + game + ':' + version + ':' + tier)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as CachedPool
    return Array.isArray(parsed.seeds) ? parsed : undefined
  } catch { return undefined }
}

function writeCache(game: string, version: number, tier: string, seeds: SeedPoolEntry[]) {
  try {
    localStorage.setItem(cachePrefix + game + ':' + version + ':' + tier,
      JSON.stringify({ at: Date.now(), seeds }))
  } catch { /* The fetched list is still usable for this session. */ }
}

function lastSeed(game: string, version: number, tier: string) {
  try { return localStorage.getItem(lastPrefix + game + ':' + version + ':' + tier) ?? undefined }
  catch { return undefined }
}

function rememberSeed(game: string, version: number, tier: string, seed: string) {
  try { localStorage.setItem(lastPrefix + game + ':' + version + ':' + tier, seed) }
  catch { /* The next random pick can still repeat once. */ }
}

function randomEntry(seeds: readonly SeedPoolEntry[], exclude?: string) {
  const available = exclude && seeds.length > 1 ? seeds.filter(entry => entry.seed !== exclude) : seeds
  return available.length ? available[Math.floor(Math.random() * available.length)] : undefined
}

export async function poolSeeds(game: string, tier: string, version: number,
  force = false): Promise<SeedPoolEntry[]> {
  const cached = readCache(game, version, tier)
  if (!force && cached && Date.now() - cached.at < cacheTtl && cached.seeds.length) return cached.seeds
  try {
    const result = await api<{ seeds: SeedPoolEntry[] }>('/games/' + game + '/seed-pool?' +
      new URLSearchParams({ tier, version: String(version) }).toString())
    writeCache(game, version, tier, result.seeds)
    return result.seeds
  } catch {
    return cached?.seeds ?? []
  }
}

/** Pick a pre-rated seed for a tier, with a server-side one-off fallback. */
export async function pickPoolSeed(game: string, tier: string, version: number): Promise<SeedPoolEntry | undefined> {
  const cached = readCache(game, version, tier)
  const last = lastSeed(game, version, tier)
  // A single fallback seed is not a pool: it would pin every Quick Play start
  // to the same board until the cache expires. Refresh before choosing, and
  // let the caller generate a fresh local board if the pool is still tiny.
  if (cached && cached.seeds.length >= 2 && Date.now() - cached.at < cacheTtl) {
    const entry = randomEntry(cached.seeds, last)
    if (entry) rememberSeed(game, version, tier, entry.seed)
    return entry
  }
  const seeds = await poolSeeds(game, tier, version, true)
  if (seeds.length >= 2) {
    const entry = randomEntry(seeds, last)
    if (entry) rememberSeed(game, version, tier, entry.seed)
    return entry
  }
  return undefined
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
    })
    return result.rating
  } catch {
    queueSeedReport({ game, seed, version, tier, source })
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
      })
    } catch { remaining.push(report) }
  }
  try { localStorage.setItem(queueKey, JSON.stringify(remaining)) } catch { /* Best-effort delivery. */ }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void flushSeedReports() })
  void flushSeedReports()
}
