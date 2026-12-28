import { puzzleContentSchema } from '../../../../packages/nonograms/src/contracts.js'
import {
  nonogramBoardKey, nonogramLeaderboardRulesVersion,
} from '../../../../packages/nonograms/src/leaderboards.js'
import { pool } from '../config.js'

const legacyClassicBoard = /^quick:(5|10|15):(Easy|Medium|Hard)$/
const batchSize = 500
const lockId = 14016436

type MigrationQuery = (text: string, values?: readonly unknown[]) => Promise<{ rows: Record<string, unknown>[] }>

interface LegacyRow {
  id: string
  board_key: string
  level_id: string
  level_revision: number
  content: unknown
  difficulty: string | null
  generator_version: number | null
}

/**
 * Move Classic results from the retired size/difficulty boards to the measured
 * tier boards. The difficulty comes from grading the stored puzzle with the
 * current rules, never from the old label.
 *
 * The caller holds an advisory lock. Rows that cannot be graded keep their old
 * key and are retried on the next startup; a successful run removes every
 * legacy key it can classify.
 */
export async function migrateLegacyNonogramBoards(query: MigrationQuery): Promise<{ migrated: number; skipped: number }> {
  let lastId = '00000000-0000-0000-0000-000000000000'
  let migrated = 0
  let skipped = 0
  while (true) {
    const { rows } = await query(`SELECT r.id, r.board_key, r.level_id, r.level_revision, l.content,
        l.difficulty, l.generator_version
      FROM leaderboard_results r
      JOIN published_levels l ON l.id = r.level_id AND l.revision = r.level_revision
      WHERE r.game_id = 'nonograms' AND r.board_kind = 'quick'
        AND r.board_key ~ '^quick:(5|10|15):(Easy|Medium|Hard)$'
        AND r.id > $1::uuid
      ORDER BY r.id
      LIMIT $2`, [lastId, batchSize]) as unknown as { rows: LegacyRow[] }
    if (!rows.length) break
    lastId = rows[rows.length - 1]!.id
    for (const row of rows) {
      try {
        const content = puzzleContentSchema.parse(row.content)
        const board = nonogramBoardKey({
          id: row.level_id,
          revision: row.level_revision,
          source: 'Generated',
          difficulty: row.difficulty,
          generatorVersion: row.generator_version,
          content,
        })
        if (board.kind !== 'quick' || board.key === row.board_key) {
          skipped++
          continue
        }
        await query(`UPDATE leaderboard_results
          SET board_key=$1, board_meta=$2::jsonb, rules_version=$3
          WHERE id=$4`, [board.key, JSON.stringify(board.meta), nonogramLeaderboardRulesVersion, row.id])
        migrated++
      } catch (error) {
        skipped++
        console.warn('Could not migrate legacy Nonogram leaderboard result', row.id, error)
      }
    }
  }
  return { migrated, skipped }
}

/** Startup wrapper: one instance migrates while holding the advisory lock. */
export async function runLegacyNonogramBoardMigration(): Promise<{ migrated: number; skipped: number }> {
  const client = await pool.connect()
  try {
    const { rows: [lock] } = await client.query<{ acquired: boolean }>(
      'SELECT pg_try_advisory_lock($1) AS acquired', [lockId])
    if (!lock?.acquired) return { migrated: 0, skipped: 0 }
    try {
      const result = await migrateLegacyNonogramBoards((text, values) => client.query(text, values as unknown[]))
      if (result.migrated || result.skipped)
        console.info('Nonogram leaderboard migration', result)
      return result
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [lockId])
    }
  } catch (error) {
    console.error('Nonogram leaderboard migration failed', error)
    return { migrated: 0, skipped: 0 }
  } finally {
    client.release()
  }
}
