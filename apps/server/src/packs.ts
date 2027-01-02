import { readFile } from 'node:fs/promises'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import type { PackDocument, PackRevision } from '../../../packages/game-sdk/src/packs.js'
import { HttpError, requireUser } from './auth.js'
import { loginEnabled, pool, testEnvironment } from './config.js'
import type { ServerGame } from './game-runtime.js'
import { packHistory } from './pack-progress.js'
import { readPackDraft } from './pack-content.js'

const packId = z.string().regex(/^[a-z0-9-]{1,64}$/)
const revision = z.coerce.number().int().positive()
const idOf = (request: FastifyRequest) => packId.parse((request.params as { id: string }).id)
async function player(request: FastifyRequest) {
  if (loginEnabled || testEnvironment) return requireUser(request)
}

function levelsWithFacts(game: ServerGame, pack: PackRevision) {
  return (game.packs?.levels(pack) ?? []).map(level => {
    const facts = game.presentation?.level?.(level)
    return { ...level, game: level.game ?? game.id, ...(facts === undefined ? {} : { presentation: facts }) }
  })
}

function packPayload(game: ServerGame, pack: PackRevision, history: PackRevision['history']) {
  const levels = levelsWithFacts(game, pack)
  const boardKeys = Object.fromEntries(levels.flatMap(level => {
    const key = game.leaderboards?.boardKey(level)?.key
    return key ? [[level.id + ':' + level.revision, key]] : []
  }))
  return { ...pack, history, levels, boardKeys }
}

async function publishRevision(db: PoolClient, game: ServerGame, pack: PackRevision, owner?: string) {
  const packFacts = game.presentation?.pack?.(pack)
  await db.query('INSERT INTO pack_revisions(pack_id,revision,data,presentation) VALUES($1,$2,$3,$4)',
    [pack.id, pack.revision, pack.data, packFacts === undefined ? null : JSON.stringify(packFacts)])
  for (const level of game.packs?.levels(pack) ?? []) {
    const levelFacts = game.presentation?.level?.(level)
    await db.query(`INSERT INTO published_levels(id,revision,ruleset,title,grid,difficulty,source,author_id,
      seed,generator_version,validation,catalog_visible,pack,game_id,content,presentation)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'unique',false,$11,$12,$13,$14)
      ON CONFLICT (id,revision) DO NOTHING`,
    [level.id, level.revision, level.ruleset, level.title, level.grid, level.difficulty, level.source, owner,
      level.seed, level.generatorVersion, level.pack, game.id,
      level.content === undefined ? null : JSON.stringify(level.content),
      levelFacts === undefined ? null : JSON.stringify(levelFacts)])
  }
}

async function bundledCover(file: string) {
  const art = await readFile(new URL('../../../../dist/pack-art/' + file, import.meta.url))
  return 'data:image/webp;base64,' + art.toString('base64')
}

export async function seedPacks(db: PoolClient, game: ServerGame) {
  const packs = game.packs
  if (!packs) return
  for (const { id, revision, coverFile, chapterCoverFiles, data: source } of packs.builtIn) {
    const owner = (await db.query<{ game_id: string; owner_id: string | null }>('SELECT game_id,owner_id FROM packs WHERE id=$1', [id])).rows[0]
    if (owner && (owner.game_id !== game.id || owner.owner_id)) throw new Error('Conflicting built-in pack ID: ' + id)

    const cover = coverFile ? await bundledCover(coverFile) : undefined
    const chapterCovers = new Map(await Promise.all(Object.entries(chapterCoverFiles ?? {}).map(async ([chapterId, file]) => {
      if (!source.chapters.some(chapter => chapter.id === chapterId))
        throw new Error('Unknown bundled artwork chapter: ' + chapterId)
      return [chapterId, await bundledCover(file)] as const
    })))
    function withArtwork(pack: PackDocument): PackDocument {
      return {
        ...pack,
        cover: cover ?? pack.cover,
        chapters: pack.chapters.map((chapter, index) => ({
          ...chapter,
          cover: chapterCovers.get(chapter.id) ??
            (index === 0 && !source.chapters[0].cover ? cover : undefined) ?? chapter.cover,
        })),
      }
    }

    const { rows: [existing] } = await db.query<{ data: PackDocument; presentation: unknown }>(
      'SELECT data,presentation FROM pack_revisions WHERE pack_id=$1 AND revision=$2', [id, revision])
    if (existing) {
      let data = existing.data
      // Artwork can be refreshed on an existing snapshot without republishing its puzzles.
      if (cover || chapterCovers.size) {
        const updated = withArtwork(existing.data)
        if (updated.cover !== existing.data.cover ||
            updated.chapters.some((chapter, index) => chapter.cover !== existing.data.chapters[index].cover)) {
          readPackDraft(packs, updated)
          await db.query('UPDATE pack_revisions SET data=$3 WHERE pack_id=$1 AND revision=$2', [id, revision, updated])
          await db.query('UPDATE packs SET draft=$3 WHERE id=$1 AND owner_id IS NULL AND published_revision=$2',
            [id, revision, updated])
          data = updated
        }
      }
      // Fill missing facts for historical records without rewriting the puzzle.
      if (existing.presentation === null || existing.presentation === undefined) {
        const packFacts = game.presentation?.pack?.({ id, revision, builtIn: true, data })
        if (packFacts !== undefined) {
          await db.query(`UPDATE pack_revisions SET presentation=COALESCE(presentation,$3)
            WHERE pack_id=$1 AND revision=$2`, [id, revision, JSON.stringify(packFacts)])
        }
      }
      for (const level of packs.levels({ id, revision, builtIn: true, data })) {
        const levelFacts = game.presentation?.level?.(level)
        if (levelFacts === undefined) continue
        await db.query(`UPDATE published_levels SET presentation=COALESCE(presentation,$4)
          WHERE id=$1 AND revision=$2 AND game_id=$3`, [level.id, level.revision, game.id, JSON.stringify(levelFacts)])
      }
      continue
    }
    const data = await packs.verify(readPackDraft(packs, withArtwork(source)), [])
    await db.query(`INSERT INTO packs(id,draft,published_revision,game_id) VALUES($1,$2,$3,$4)
      ON CONFLICT (id) DO UPDATE SET draft=excluded.draft,published_revision=excluded.published_revision
      WHERE packs.owner_id IS NULL AND packs.published_revision < excluded.published_revision`, [id, data, revision, game.id])
    await publishRevision(db, game, { id, revision, builtIn: true, data })
  }
}

export function registerPacks(app: FastifyInstance, game: ServerGame, prefix: string) {
  if (!game.packs) return
  const path = (route: string) => prefix + route
  app.get(path('/packs'), async request => {
    await player(request)
    const { rows } = await pool.query<PackRevision>(`SELECT p.id,r.revision,p.owner_id IS NULL AS "builtIn",r.data,r.presentation
      FROM packs p JOIN pack_revisions r ON r.pack_id=p.id AND r.revision=p.published_revision
      WHERE p.game_id=$1 AND p.visible AND p.deleted_at IS NULL ORDER BY p.owner_id IS NOT NULL,r.data->>'title',p.id`, [game.id])
    const history = await packHistory(pool, rows)
    return rows.map(pack => packPayload(game, pack, history.get(pack.id)))
  })
  async function loadPack(request: FastifyRequest) {
    const id = idOf(request)
    const rev = revision.parse((request.params as { revision: string }).revision)
    const { rows: [pack] } = await pool.query<PackRevision>(`SELECT p.id,r.revision,
      p.owner_id IS NULL AS "builtIn",r.data,r.presentation
      FROM packs p JOIN pack_revisions r ON r.pack_id=p.id WHERE p.id=$1 AND r.revision=$2 AND p.game_id=$3`, [id, rev, game.id])
    if (!pack) throw new HttpError(404, 'pack_revision_unavailable')
    return pack
  }
  app.get(path('/packs/:id/:revision'), async request => {
    await player(request)
    const pack = await loadPack(request)
    const history = (await packHistory(pool, [pack])).get(pack.id)
    return packPayload(game, pack, history)
  })
}
