import type { AttemptMutation } from '../../../packages/game-sdk/src/progress.js'

/** A game's stable-era progress and leaderboard eligibility boundary. */
export interface LeaderboardRelease {
  /** The lowest cartridge package version built for the stable game. */
  minimumCartridgeVersion: number
  /** The instant the game graduated from beta. */
  stableAt: Date | string
}

export interface LeaderboardReleaseQuery {
  query(sql: string, values?: unknown[]): Promise<{ rows: LeaderboardReleaseRow[] }>
}

interface LeaderboardReleaseRow {
  minimumCartridgeVersion: number
  stableAt: Date | string
}

export async function readLeaderboardRelease(
  db: LeaderboardReleaseQuery, gameId: string,
): Promise<LeaderboardRelease | undefined> {
  const { rows: [row] } = await db.query(`SELECT minimum_cartridge_version AS "minimumCartridgeVersion",
    stable_at AS "stableAt" FROM game_leaderboard_releases WHERE game_id=$1`, [gameId])
  return row ? { minimumCartridgeVersion: row.minimumCartridgeVersion, stableAt: row.stableAt } : undefined
}

/**
 * A release-protected game accepts progress and leaderboard results only from
 * stable-era cartridges. The origin package version rules out an older cached
 * beta cartridge, and the completion time rules out a beta run synchronized
 * later.
 */
export function stableLeaderboardEligible(
  release: LeaderboardRelease | undefined,
  mutation: Pick<AttemptMutation, 'cartridgeVersion' | 'data'>,
): boolean {
  if (!release) return true
  const version = mutation.cartridgeVersion
  if (typeof version !== 'number' || version < release.minimumCartridgeVersion) return false
  const completedAt = mutation.data.completedAt
  if (completedAt === undefined) return true
  const stableAt = new Date(release.stableAt).getTime()
  return !Number.isFinite(stableAt) || completedAt >= stableAt
}
