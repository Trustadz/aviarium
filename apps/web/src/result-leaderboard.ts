import type { LeaderboardStanding } from '../../../packages/game-sdk/src/leaderboards.js'

const rowKey = (row: LeaderboardStanding) =>
  [row.rank, row.name, row.value, row.unit, row.you].join(':')

/**
 * A daily challenge result sheet shows the authoritative daily board: its top
 * three, then the viewer's own place with one neighbour on each side. Rows
 * already in the top three are not repeated. A gap separates the groups.
 */
export function dailyLeaderboardGroups(top: readonly LeaderboardStanding[],
  around: readonly LeaderboardStanding[]): LeaderboardStanding[][] {
  const topRows = top.slice(0, 3)
  const shown = new Set(topRows.map(rowKey))
  const neighbourhood = around.filter(row => !shown.has(rowKey(row)))
  const groups: LeaderboardStanding[][] = []
  if (topRows.length) groups.push(topRows)
  if (neighbourhood.length) groups.push(neighbourhood)
  return groups
}
