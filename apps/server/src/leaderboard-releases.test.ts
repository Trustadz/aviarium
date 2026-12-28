import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import type { AttemptMutation } from '../../../packages/game-sdk/src/progress.js'
import { stableLeaderboardEligible } from './leaderboard-releases.js'

const release = { minimumCartridgeVersion: 3, stableAt: '2026-12-27T10:00:00.000Z' }
const stableAt = Date.parse(release.stableAt)

function mutation(cartridgeVersion: number | undefined, completedAt: number | undefined): AttemptMutation {
  return {
    mutationId: crypto.randomUUID(), sessionId: crypto.randomUUID(), baseRevision: 0, archived: false,
    ...(cartridgeVersion === undefined ? {} : { cartridgeVersion }),
    data: {
      game: 'test', level: 'test-level', levelRevision: 1, ruleset: 1, format: 1,
      elapsedMs: 1000, completed: true, ...(completedAt === undefined ? {} : { completedAt }),
    },
  } as AttemptMutation
}

test('games without a release keep the existing leaderboard behavior', () => {
  assert.equal(stableLeaderboardEligible(undefined, mutation(undefined, undefined)), true)
})

test('a graduation accepts only stable-era cartridge versions and completions', () => {
  assert.equal(stableLeaderboardEligible(release, mutation(1, stableAt + 1)), false,
    'an older installed beta cartridge cannot post')
  assert.equal(stableLeaderboardEligible(release, mutation(undefined, stableAt + 1)), false,
    'a save without origin version cannot prove stable-era origin')
  assert.equal(stableLeaderboardEligible(release, mutation(3, stableAt - 1)), false,
    'a beta-era completion synchronized after graduation cannot post')
  assert.equal(stableLeaderboardEligible(release, mutation(3, stableAt)), true)
  assert.equal(stableLeaderboardEligible(release, mutation(4, stableAt + 1)), true)
  assert.equal(stableLeaderboardEligible(release, mutation(3, undefined)), true,
    'the origin version is enough when the game does not send a completion time')
})


test('beta graduation is an explicit operation, not an application action', () => {
  const root = process.cwd()
  const files: string[] = []
  for (const directory of ['apps/server/src', 'apps/web/src']) {
    for (const file of readdirSync(join(root, directory), { recursive: true, encoding: 'utf8' })) {
      if (!file.endsWith('.ts') && !file.endsWith('.tsx')) continue
      if (file.includes('.test.')) continue
      files.push(directory + '/' + file.replaceAll('\\', '/'))
    }
  }
  for (const file of files) {
    const source = readFileSync(join(root, file), 'utf8')
    assert.doesNotMatch(source, /graduate_game_to_stable/,
      file + ' must not invoke the explicit beta graduation operation')
  }
})
