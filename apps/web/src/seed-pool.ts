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

function randomEntry(seeds: readonly SeedPoolEntry[]) {
  return seeds.length ? seeds[Math.floor(Math.random() * seeds.length)] : undefined
}

export async function poolSeeds(game: string, tier: string, version: number): Promise<SeedPoolEntry[]> {
  const cached = readCache(game, version, tier)
  if (cached && Date.now() - cached.at < cacheTtl && cached.seeds.length) return cached.seeds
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
  if (cached && cached.seeds.length && Date.now() - cached.at < cacheTtl)
    return randomEntry(cached.seeds)
  const seeds = await poolSeeds(game, tier, version)
  if (seeds.length) return randomEntry(seeds)
  try {
    const result = await api<{ seed: SeedPoolEntry }>('/games/' + game + '/seed-pool/draw', {
      method: 'POST', body: JSON.stringify({ tier, version }), headers: { 'Content-Type': 'application/json' },
    })
    const next = [result.seed, ...(readCache(game, version, tier)?.seeds ?? [])]
    writeCache(game, version, tier, next)
    return result.seed
  } catch {
    return randomEntry(readCache(game, version, tier)?.seeds ?? [])
  }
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
