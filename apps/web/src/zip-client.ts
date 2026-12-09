import {
  zipGeneratorVersion, zipLevelFromContent, type ZipLevel,
} from '../../../packages/game-zip/src/contracts.js'
import { generateZipPuzzle, type ZipTier } from '../../../packages/game-zip/src/rules.js'
import { randomId } from './random.js'

/**
 * Hybrid fallback for an unavailable approved pool. Generate and rate on this
 * device until a board of the requested tier appears. The pool is always
 * preferred because it is instant, approved and shared; this path covers
 * offline play, an empty pool, and devices willing to wait a few seconds.
 */
export function clientZipForTier(tier: ZipTier, version = zipGeneratorVersion): ZipLevel | undefined {
  const deadline = Date.now() + 5000
  for (let attempt = 0; attempt < 160 && Date.now() < deadline; attempt += 1) {
    const seed = randomId()
    const puzzle = generateZipPuzzle(seed, version)
    if (puzzle.rating.tier === tier) return zipLevelFromContent(seed, puzzle.content, tier, version)
  }
  return undefined
}
