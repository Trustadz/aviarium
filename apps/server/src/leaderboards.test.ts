import assert from 'node:assert/strict'
import test from 'node:test'
import type { PoolClient } from 'pg'
import type { AttemptMutation } from '../../../packages/game-sdk/src/progress.js'
import { createTwenty48Attempt, quickTwenty48 } from '../../../packages/game-2048/src/contracts.js'
import { twenty48Game } from '../../../packages/game-2048/src/game.js'
import type { User } from './auth.js'
import { serverGameFromDefinition } from './server-game-adapter.js'
import { recordExtraLeaderboardResults, recordLeaderboardResult } from './leaderboards.js'

const user = { id: '00000000-0000-4000-8000-000000000001' } as User
const level = quickTwenty48('cooldown-test', 1)
const attempt = { ...createTwenty48Attempt(level), score: 64 }
const mutation = {
  mutationId: crypto.randomUUID(), sessionId: crypto.randomUUID(), baseRevision: 0,
  archived: false, data: attempt,
} as AttemptMutation
const saved = { id: crypto.randomUUID(), revision: 1, data: attempt, archived: false }

function fakeDb(existingRepeat: boolean) {
  const calls: { sql: string; params: unknown[] }[] = []
  const db = {
    async query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params })
      return { rowCount: existingRepeat ? 1 : 0, rows: [] }
    },
  } as unknown as PoolClient
  return { db, calls }
}

function insertedStatus(calls: { sql: string; params: unknown[] }[]) {
  const insert = calls.at(-1)
  assert.ok(insert)
  assert.match(insert.sql, /INSERT INTO leaderboard_results/)
  return insert.params.at(-1)
}

test('2048 posts a completed run immediately, even when the same seed repeats', async () => {
  const { db, calls } = fakeDb(true)
  await recordLeaderboardResult(db, user, serverGameFromDefinition(twenty48Game), level, mutation, saved)
  assert.equal(calls.length, 1, 'the cooldown lookup is skipped')
  assert.equal(insertedStatus(calls), 'active')
})

test('a game with the default cooldown hides a repeat inside the window', async () => {
  const game = serverGameFromDefinition({ ...twenty48Game, leaderboard: {
    ...twenty48Game.leaderboard!, cooldown: true,
  } })
  const { db, calls } = fakeDb(true)
  await recordLeaderboardResult(db, user, game, level, mutation, saved)
  assert.equal(calls.length, 2)
  assert.equal(insertedStatus(calls), 'cooldown')
})

test('a game with the default cooldown posts when there is no recent repeat', async () => {
  const game = serverGameFromDefinition({ ...twenty48Game, leaderboard: {
    ...twenty48Game.leaderboard!, cooldown: true,
  } })
  const { db, calls } = fakeDb(false)
  await recordLeaderboardResult(db, user, game, level, mutation, saved)
  assert.equal(calls.length, 2)
  assert.equal(insertedStatus(calls), 'active')
})

test('2048 records its time result before the run is completed', async () => {
  const goalLevel = quickTwenty48('time-goal-test', 1)
  const data = { ...createTwenty48Attempt(goalLevel), elapsedMs: 10_000, reached2048At: 4_000 }
  const goalMutation = { ...mutation, data } as AttemptMutation
  const goalSaved = { ...saved, data }
  const { db, calls } = fakeDb(true)
  await recordExtraLeaderboardResults(db, user, serverGameFromDefinition(twenty48Game), goalLevel, goalMutation, goalSaved)
  assert.equal(calls.length, 1, 'the time board has no cooldown lookup')
  const insert = calls[0]!
  assert.match(insert.sql, /INSERT INTO leaderboard_results/)
  assert.equal(insert.params[3], 'quick:classic:time')
  assert.equal(insert.params[15], 4_000)
  assert.equal(insert.params[16], 'ms')
  assert.equal(insert.params[17], true)
  assert.deepEqual(JSON.parse(String(insert.params[5])),
    { difficulty: 'Classic', size: 4, label: 'Time to 2048' })
  assert.equal(insert.params[22], 'active')
})

test('2048 does not post a time result before the milestone', async () => {
  const { db, calls } = fakeDb(true)
  await recordExtraLeaderboardResults(db, user, serverGameFromDefinition(twenty48Game), level,
    { ...mutation, data: { ...attempt, elapsedMs: 10_000 } } as AttemptMutation, saved)
  assert.equal(calls.length, 0)
})
