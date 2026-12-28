import assert from 'node:assert/strict'
import test from 'node:test'
import { fromPicture } from '../../../../packages/nonograms/src/puzzles.js'
import { migrateLegacyNonogramBoards } from './nonogram-boards-v1.js'

const cross = fromPicture(['..#..', '..#..', '#####', '..#..', '..#..'])

test('legacy Classic leaderboard results are re-graded into tier boards', async () => {
  const updates: { sql: string; values?: readonly unknown[] }[] = []
  let reads = 0
  const query = async (sql: string, values?: readonly unknown[]) => {
    if (sql.includes('FROM leaderboard_results')) {
      reads++
      return { rows: reads === 1 ? [{
        id: '11111111-1111-4111-8111-111111111111', board_key: 'quick:5:Hard',
        level_id: 'nonograms-quick-old', level_revision: 1, content: cross,
        difficulty: 'Hard', generator_version: 1,
      }] : [] }
    }
    updates.push({ sql, values })
    return { rows: [] }
  }
  const result = await migrateLegacyNonogramBoards(query)
  assert.deepEqual(result, { migrated: 1, skipped: 0 })
  assert.equal(updates.length, 1)
  assert.match(updates[0]!.sql, /UPDATE leaderboard_results/)
  assert.equal(updates[0]!.values?.[0], 'quick:easy')
  assert.deepEqual(JSON.parse(String(updates[0]!.values?.[1])), { difficulty: 'Easy' })
  assert.equal(updates[0]!.values?.[2], 2)
})

test('unreadable legacy results are left for a later retry', async () => {
  const updates: unknown[] = []
  let reads = 0
  const query = async (sql: string) => {
    if (sql.includes('FROM leaderboard_results')) {
      reads++
      return { rows: reads === 1 ? [{
        id: '22222222-2222-4222-8222-222222222222', board_key: 'quick:10:Easy',
        level_id: 'broken', level_revision: 1, content: { nonsense: true },
        difficulty: 'Easy', generator_version: 1,
      }] : [] }
    }
    updates.push(sql)
    return { rows: [] }
  }
  const result = await migrateLegacyNonogramBoards(query)
  assert.deepEqual(result, { migrated: 0, skipped: 1 })
  assert.equal(updates.length, 0)
})
