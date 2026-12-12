import assert from 'node:assert/strict'
import test from 'node:test'
import type { PoolClient } from 'pg'
import type { AttemptMutation } from '../../../packages/game-sdk/src/progress.js'
import { createTwenty48Attempt, quickTwenty48 } from '../../../packages/game-2048/src/contracts.js'
import { twenty48Game } from '../../../packages/game-2048/src/game.js'
import type { User } from './auth.js'
import { serverGameFromDefinition } from './server-game-adapter.js'
import { recordLeaderboardResult } from './leaderboards.js'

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
