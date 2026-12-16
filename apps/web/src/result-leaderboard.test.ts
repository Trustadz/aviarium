import assert from 'node:assert/strict'
import test from 'node:test'
import type { LeaderboardStanding } from '../../../packages/game-sdk/src/leaderboards.js'
import { dailyLeaderboardGroups } from './result-leaderboard.js'

const row = (rank: number, you = false): LeaderboardStanding => ({
  rank, name: 'P' + rank, value: rank * 1000, unit: 'ms', completedAt: '', recordedAt: '', you,
})

test('a daily result shows the top three and the viewer with both neighbours', () => {
  const top = [row(1), row(2), row(3)]
  const around = [row(8), row(9, true), row(10)]
  assert.deepEqual(dailyLeaderboardGroups(top, around).map(group => group.map(item => item.rank)),
    [[1, 2, 3], [8, 9, 10]])
})

test('the daily groups do not repeat rows already shown in the top three', () => {
  assert.deepEqual(dailyLeaderboardGroups([row(1, true), row(2), row(3)], [row(1, true), row(2), row(3)])
    .map(group => group.map(item => item.rank)), [[1, 2, 3]])
  assert.deepEqual(dailyLeaderboardGroups([row(1), row(2), row(3)], [row(2), row(3), row(4)])
    .map(group => group.map(item => item.rank)), [[1, 2, 3], [4]])
})
