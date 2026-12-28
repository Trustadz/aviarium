import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { LeaderboardSummary } from '../../../packages/game-sdk/src/leaderboards.js'
import { api, json } from './api.js'
import type { Game } from './game.js'
import { cacheLeaderboardBest, cacheLeaderboardBoard, readLeaderboardCache } from './storage.js'

export interface PersonalBestContext {
  profile: string
  accountId?: string
  online: boolean
  /** False when the beta game's leaderboard surface is hidden. */
  visible: boolean
}

export interface PersonalBestResolution {
  boardKey?: string
  personalBest?: number
  /** True only when the server resolved both the board and its active best. */
  onlineResolved: boolean
}

/**
 * Read the viewer's active best on the same primary leaderboard board the
 * result sheet uses. The server remains authoritative; the local entry is a
 * disposable cache of its previous response for offline starts.
 */
export async function resolvePersonalBest(game: Pick<Game, 'id' | 'leaderboards' | 'beta'>, level: GameLevel,
  context: PersonalBestContext): Promise<PersonalBestResolution> {
  if (!context.accountId || !game.leaderboards || !context.visible)
    return { onlineResolved: false }
  const cached = await readLeaderboardCache(context.profile, game.id, level).catch(() => undefined)
  if (!context.online)
    return { boardKey: cached?.boardKey, personalBest: cached?.value, onlineResolved: false }

  let boardKey = cached?.boardKey
  try {
    const response = await api<{ boardKey?: string }>('/games/' + encodeURIComponent(game.id) + '/leaderboard-key',
      json('POST', { level }), context.accountId)
    if (typeof response.boardKey !== 'string' || !response.boardKey) throw new Error('leaderboard_board_missing')
    boardKey = response.boardKey
    await cacheLeaderboardBoard(context.profile, game.id, level, boardKey).catch(() => undefined)
  } catch {
    return { boardKey, personalBest: cached?.value, onlineResolved: false }
  }

  try {
    const summary = await api<LeaderboardSummary>('/leaderboards/games/' + encodeURIComponent(game.id) +
      '/boards/' + encodeURIComponent(boardKey), undefined, context.accountId)
    const value = typeof summary.you?.value === 'number' && Number.isFinite(summary.you.value)
      ? summary.you.value : undefined
    await cacheLeaderboardBest(context.profile, game.id, boardKey, value).catch(() => undefined)
    return { boardKey, personalBest: value, onlineResolved: true }
  } catch {
    const fallback = await readLeaderboardCache(context.profile, game.id, level).catch(() => undefined)
    return { boardKey, personalBest: fallback?.value, onlineResolved: false }
  }
}
