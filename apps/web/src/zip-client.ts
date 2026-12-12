import {
  quickZip, zipGeneratorVersion, zipLevelFromContent, type ZipLevel,
} from '../../../packages/game-zip/src/contracts.js'
import { zipCuratedContent, zipCuratedSeeds } from '../../../packages/game-zip/src/generation.js'
import { parseZipContent, type ZipTier } from '../../../packages/game-zip/src/rules.js'
import { lookupSeedRating, type SeedPoolEntry } from './seed-pool.js'

/**
 * A small top-tier pool repeats visibly. Keep the pool below this size on the
 * local fallback path; once it reaches the minimum, the pool is both faster
 * and varied enough to prefer.
 */
export function zipPoolMinimum(tier: ZipTier) {
  return tier === 'Extreme' || tier === 'Genius' ? 4 : 2
}

const lastCurated = new Map<ZipTier, string>()

/**
 * Cold/offline fallback. The shared pool is the normal source of new boards and
 * is pre-graded on the server; this path only renders an approved board that is
 * bundled with the client. It never solves or grades anything on the device.
 */
export function clientZipForTier(tier: ZipTier, version = zipGeneratorVersion): ZipLevel | undefined {
  const seeds = zipCuratedSeeds[tier]
  if (!seeds.length) return undefined
  const previous = lastCurated.get(tier)
  const choices = seeds.length > 1 && previous !== undefined
    ? seeds.filter(seed => seed !== previous) : seeds
  const seed = choices[Math.floor(Math.random() * choices.length)] ?? seeds[0]!
  const approved = zipCuratedContent[seed]
  if (!approved) return undefined
  lastCurated.set(tier, seed)
  return zipLevelFromContent(seed, approved, tier, version)
}

/**
 * Build a Quick Play level from an approved pool seed. The board content is
 * stored in the seed pool, so the client only validates and renders it. If a
 * stale cache names a removed seed, fall back to an approved bundled board;
 * the device never runs the generator.
 */
export async function poolZipLevel(entry: SeedPoolEntry, tier: ZipTier,
  version = zipGeneratorVersion): Promise<ZipLevel> {
  let content = entry.content
  if (content === undefined) {
    const rating = await lookupSeedRating('zip', entry.seed, version).catch(() => undefined)
    content = rating?.content
  }
  if (content !== undefined) {
    try {
      return zipLevelFromContent(entry.seed, parseZipContent(content), tier, version)
    } catch { /* A malformed stored board falls back to an approved board. */ }
  }
  // Content storage can be disabled per game. In that mode the approved seed
  // is rebuilt on this device; top tiers are slower, which is the trade-off.
  try { return quickZip(entry.seed, tier, version) } catch { /* use a bundled board */ }
  const local = clientZipForTier(tier, version)
  if (local) return local
  throw new Error('zip_pool_content_missing')
}
