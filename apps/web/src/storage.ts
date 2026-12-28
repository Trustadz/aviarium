import { Dexie, type EntityTable } from 'dexie'
import type { Locale } from '../../../packages/game-sdk/src/locales.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { PackCompletion, PackRevision } from '../../../packages/game-sdk/src/packs.js'
import { levelKey, type AttemptMutation, type GameAttempt, type SavedAttempt } from '../../../packages/game-sdk/src/progress.js'
import type { PresentationFacts } from '../../../packages/game-sdk/src/presentation.js'
export { isResumable, levelKey } from '../../../packages/game-sdk/src/progress.js'
import { sameAttemptData } from './attempt.js'
import { api, ApiError, json } from './api.js'
import { clearSentPreferences } from './preference-sync.js'
import { randomId } from './random.js'
import { migrateLegacyFavoritePending, migrateLegacyFavoritePreferences } from './compat/favorites-v1.js'

export const localProfile = 'local-play'

type QueuedMutation = AttemptMutation & Record<string, unknown>
export type MutationExtras = (game: string, level: GameLevel | undefined) => Record<string, unknown> | undefined

export interface LocalChallenge {
  attemptId: string
  slotId?: string
  game?: string
  occurrenceId?: string
  endsAt?: string
  status?: 'started' | 'completed' | 'closed'
  ranked?: boolean
  invalid?: boolean
  rules?: Record<string, string | number | boolean | null>
}

export type LocalSession<Attempt extends GameAttempt = GameAttempt> = SavedAttempt<Attempt> & {
  profile: string; updated: number; dirty: boolean; sent?: QueuedMutation; expired?: true
  /** The origin cartridge version has not yet been observed from the runtime. */
  versionPending?: boolean
  /** The server retired this puzzle. Keep its saved progress on this device. */
  retired?: true
  /** Present when this attempt belongs to a daily-challenge claim. */
  challenge?: LocalChallenge
}
export type GameSettings = Record<string, Record<string, boolean>>
export type ProfilePreferenceValue = string | boolean | number | null | undefined | string[] | GameSettings
export type ProfilePreferences = Record<string, ProfilePreferenceValue> & {
  locale?: Locale
  gameSettings?: GameSettings
}
interface LocalPrefs { profile: string; data: ProfilePreferences; pending: Partial<ProfilePreferences>; revision?: number }
interface RemotePreferences { revision: number; data: Partial<ProfilePreferences> }
interface StoredLevel { key: string; level: GameLevel }
interface Completion {
  key: string; profile: string; level: string; revision: number
  presentation?: PresentationFacts | null
}
interface StoredPack { key: string; pack: PackRevision }
interface LeaderboardCacheEntry {
  key: string; profile: string; game: string
  kind: 'level' | 'board'
  levelId?: string; levelRevision?: number; boardKey?: string; value?: number
  updated: number
}

export const db = new Dexie('aviarium') as Dexie & {
  sessions: EntityTable<LocalSession, 'id'>
  prefs: EntityTable<LocalPrefs, 'profile'>
  levels: EntityTable<StoredLevel, 'key'>
  completions: EntityTable<Completion, 'key'>
  packs: EntityTable<StoredPack, 'key'>
  leaderboardCache: EntityTable<LeaderboardCacheEntry, 'key'>
}
db.version(1).stores({ sessions: 'id,profile', prefs: 'profile', levels: 'key', completions: 'key,profile' })
db.version(2).stores({ packs: 'key' })
// Retired Studio drafts stay in IndexedDB so existing local data is not deleted.
db.version(3).stores({ studioPacks: 'key,scope' })
// Platform-owned favourites replaced the game-owned favorite preference keys.
db.version(4).stores({}).upgrade(async tx => {
  await tx.table('prefs').toCollection().modify((prefs: LocalPrefs) => {
    const migrated = migrateLegacyFavoritePreferences(prefs.data as Record<string, unknown>)
    prefs.data = migrated.data as ProfilePreferences
    prefs.pending = migrateLegacyFavoritePending(
      (prefs.pending ?? {}) as Record<string, unknown>, migrated.data,
    ) as Partial<ProfilePreferences>
  })
})
// Disposable read-through cache of server leaderboard board resolution and bests.
db.version(5).stores({ leaderboardCache: 'key,profile,game' })

export function packCompletionEvents(completed: ReadonlySet<string>, sessions: readonly SavedAttempt[]): PackCompletion[] {
  const events = sessions.filter(item => item.data.completed).map(({ data }) => ({
    level: data.level, revision: data.levelRevision, packRevision: data.packRevision,
  }))
  const covered = new Set(events.map(item => levelKey(item.level, item.revision)))
  for (const id of completed) {
    if (covered.has(id)) continue
    const separator = id.lastIndexOf(':')
    events.push({ level: id.slice(0, separator), revision: Number(id.slice(separator + 1)), packRevision: undefined })
  }
  return events
}

export async function cacheLevels(levels: GameLevel[]) {
  await db.levels.bulkPut(levels.map(level => ({ key: levelKey(level.id, level.revision), level })))
}

function orderedSessions(profile: string) {
  return db.sessions.where('profile').equals(profile).toArray()
    .then(sessions => sessions.sort((a, b) => b.updated - a.updated || b.revision - a.revision || b.id.localeCompare(a.id)))
}

export function listSessions(profile: string) {
  return orderedSessions(profile)
}

export function deleteSavedGame(profile: string, id: string) {
  return db.transaction('rw', db.sessions, async () => {
    const session = await db.sessions.get(id)
    if (session?.profile === profile && !session.archived)
      await db.sessions.put({ ...session, archived: true, dirty: profile !== localProfile && !session.retired, expired: undefined })
  })
}

const leaderboardLevelKey = (profile: string, game: string, levelId: string, revision: number) =>
  `level|${profile}|${game}|${levelId}|${revision}`
const leaderboardBoardKey = (profile: string, game: string, board: string) =>
  `board|${profile}|${game}|${board}`

export async function cacheLeaderboardBoard(profile: string, game: string, level: GameLevel, board: string) {
  await db.leaderboardCache.put({
    key: leaderboardLevelKey(profile, game, level.id, level.revision), profile, game, kind: 'level',
    levelId: level.id, levelRevision: level.revision, boardKey: board, updated: Date.now(),
  })
}

export async function cacheLeaderboardBest(profile: string, game: string, board: string, value: number | undefined) {
  const key = leaderboardBoardKey(profile, game, board)
  if (value === undefined) {
    await db.leaderboardCache.delete(key)
    return
  }
  await db.leaderboardCache.put({
    key, profile, game, kind: 'board', boardKey: board, value, updated: Date.now(),
  })
}

export async function readLeaderboardCache(profile: string, game: string, level: GameLevel) {
  const mapping = await db.leaderboardCache.get(leaderboardLevelKey(profile, game, level.id, level.revision))
  if (!mapping?.boardKey) return undefined
  const best = await db.leaderboardCache.get(leaderboardBoardKey(profile, game, mapping.boardKey))
  return { boardKey: mapping.boardKey, value: best?.kind === 'board' ? best.value : undefined }
}
/**
 * Test deployments can deliberately slow local persistence to prove that
 * navigation waits for it. Production builds ignore the key.
 */
async function delayLocalPersistenceForTest() {
  if (typeof window === 'undefined') return
  try {
    if (window.localStorage.getItem('aviarium:test-environment') !== 'true') return
    const delay = Number(window.localStorage.getItem('aviarium:test-save-delay-ms') ?? 0)
    if (Number.isFinite(delay) && delay > 0) await new Promise(resolve => setTimeout(resolve, delay))
  } catch {
    // Ignore unavailable storage; the save itself will still run.
  }
}

export async function saveLocal(session: LocalSession) {
  await delayLocalPersistenceForTest()
  await db.transaction('rw', db.sessions, async () => {
    const stored = await db.sessions.get(session.id)
    if (stored && stored.profile !== session.profile) throw new Error('This save belongs to another profile.')
    if (stored && (stored.revision !== session.revision || stored.updated > session.updated))
      throw new Error('This attempt changed in another tab. Reopen it before continuing.')
    const retired = stored?.retired ?? session.retired
    await db.sessions.put({ ...session, retired, sent: stored?.sent, dirty: session.profile !== localProfile && !retired })
  })
}

// Compare against the snapshot the player actually opened, including same-device edits.
export function writeAttempt(expected: LocalSession, data: LocalSession['data'], presentation?: PresentationFacts | null) {
  return delayLocalPersistenceForTest().then(() => db.transaction('rw', db.sessions, async () => {
    const current = await db.sessions.get(expected.id)
    if (!current || current.profile !== expected.profile || current.archived)
      throw new Error('This saved game was deleted.')
    // A sync can update the stored revision and timestamp without changing the
    // save. That is our own data, not a concurrent edit, so keep writing to the
    // same attempt instead of forking a conflict copy.
    const changed = current.revision !== expected.revision || current.updated !== expected.updated
    const concurrent = !expected.challenge && changed && !sameAttemptData(current.data, expected.data)
    const retired = current.retired
    const dirty = expected.profile !== localProfile && !retired
    const next: LocalSession = concurrent
      ? { ...expected, id: randomId(), parentId: expected.id, revision: 0, sent: undefined,
          updated: Date.now(), data, dirty, retired, archived: false,
          presentation: presentation ?? current.presentation }
      : { ...current, sent: current.sent, updated: Math.max(Date.now(), current.updated + 1), data, dirty, retired,
          presentation: presentation ?? current.presentation,
          ...(typeof expected.cartridgeVersion === 'number' ? { cartridgeVersion: expected.cartridgeVersion } : {}),
          ...(expected.versionPending !== undefined ? { versionPending: expected.versionPending } : {}) }
    await db.sessions.put(next)
    return next
  }))
}

export async function updatePreferences(profile: string, patch: Partial<ProfilePreferences>) {
  return db.transaction('rw', db.prefs, async () => {
    const current = await db.prefs.get(profile)
    const data = { ...current?.data, ...patch }
    await db.prefs.put({ profile, ...current, data,
      pending: profile === localProfile ? {} : { ...current?.pending, ...patch } })
    return data
  })
}

interface Progress {
  sessions: SavedAttempt[]
  completions: { level: string; revision: number }[]
  prefs: RemotePreferences
  levels: GameLevel[]
}
const synchronizing = new Map<string, Promise<void>>()
export function sync(profile: string, extras: MutationExtras) {
  if (profile === localProfile) return Promise.resolve()
  const current = synchronizing.get(profile)
  if (current) return current
  const pending = synchronize(profile, extras).finally(() => synchronizing.delete(profile))
  synchronizing.set(profile, pending)
  return pending
}

const syncingPreferences = new Map<string, Promise<void>>()
export function syncPreferences(profile: string) {
  const current = syncingPreferences.get(profile)
  if (current) return current
  const pending = sendPreferences(profile).finally(() => syncingPreferences.delete(profile))
  syncingPreferences.set(profile, pending)
  return pending
}

async function sendPreferences(profile: string) {
  while (true) {
    const prefs = await db.prefs.get(profile)
    if (!prefs || !Object.keys(prefs.pending).length) return
    const saved = await api<RemotePreferences>('/preferences', json('PATCH', prefs.pending), profile)
    await db.transaction('rw', db.prefs, async () => {
      const latest = await db.prefs.get(profile)
      if (!latest || saved.revision < (latest.revision ?? 0)) return
      // Pending values are structured-cloned by IndexedDB, so nested objects
      // such as `gameSettings` must be compared by value, not by reference.
      const pending = clearSentPreferences(latest.pending, prefs.pending)
      await db.prefs.put({ profile, revision: saved.revision, data: { ...saved.data, ...pending }, pending })
    })
  }
}

async function synchronize(profile: string, extras: MutationExtras) {
  // Earlier completions unlock later stops in an ordered pack.
  const dirty = (await listSessions(profile)).filter(session => session.dirty || session.sent).reverse()
  const deferred = new Map<string, string>()
  let deferredError: ApiError | undefined
  for (const pending of dirty) {
    const mutation = await db.transaction('rw', db.sessions, db.levels, async () => {
      const current = await db.sessions.get(pending.id)
      if (!current || current.retired || (!current.dirty && !current.sent)) return undefined
      if (current.sent) return current.sent
      const stored = await db.levels.get(levelKey(current.data.level, current.data.levelRevision))
      const mutation: QueuedMutation = { sessionId: current.id, mutationId: randomId(),
        baseRevision: current.revision, data: current.data, archived: current.archived, updatedAt: current.updated,
        archiveIfUnchanged: current.expired, ...extras(current.data.game, stored?.level),
        ...(typeof current.cartridgeVersion === 'number' ? { cartridgeVersion: current.cartridgeVersion } : {}),
        ...(current.presentation ? { presentation: current.presentation } : {}),
        ...(current.challenge ? { challenge: { attemptId: current.challenge.attemptId } } : {}) }
      await db.sessions.put({ ...current, sent: mutation, dirty: false })
      return mutation
    })
    if (!mutation) continue
    let saved: SavedAttempt
    try {
      saved = await api<SavedAttempt>('/progress', json('POST', mutation), profile)
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      if (error.status === 410 && error.code === 'level_version_retired') {
        await db.transaction('rw', db.sessions, async () => {
          const current = await db.sessions.get(mutation.sessionId)
          if (current?.sent?.mutationId === mutation.mutationId)
            await db.sessions.put({ ...current, retired: true, dirty: false, sent: undefined })
        })
        continue
      }
      if (error.status === 410 && error.code === 'game_release_retired') {
        const game = mutation.data.game
        await db.transaction('rw', db.sessions, db.levels, db.completions, db.leaderboardCache, async () => {
          const sessions = await db.sessions.toArray()
          await db.sessions.bulkDelete(sessions.filter(session => session.data.game === game).map(session => session.id))
          const levels = await db.levels.toArray()
          const levelKeys = new Set(levels.filter(row => row.level.game === game)
            .map(row => levelKey(row.level.id, row.level.revision)))
          const completions = await db.completions.toArray()
          await db.completions.bulkDelete(completions
            .filter(row => levelKeys.has(levelKey(row.level, row.revision)))
            .map(row => row.key))
          await db.leaderboardCache.where('game').equals(game).delete()
        })
        continue
      }
      // Validation rejected this particular mutation. Keep it for retry and
      // let the server validate subsequent saves in order.
      if (error.status !== 422 && !(error.status === 400 && error.code === 'invalid_request')) throw error
      deferredError ??= error
      deferred.set(mutation.sessionId, mutation.mutationId)
      continue
    }
    await db.transaction('rw', db.sessions, async () => {
      const current = await db.sessions.get(mutation.sessionId)
      if (current?.sent?.mutationId !== mutation.mutationId) return
      if (saved.id !== current.id) await db.sessions.delete(current.id)
      const terminal = saved.challenge?.status === 'completed' || saved.challenge?.status === 'closed'
      const challenge = saved.challenge
        ? { ...current.challenge, ...saved.challenge }
        : current.challenge
      await db.sessions.put({
        ...saved, challenge, profile,
        ...(current.versionPending && saved.cartridgeVersion === undefined ? { versionPending: true } : {}),
        updated: current.dirty ? current.updated : saved.updatedAt ?? current.updated,
        dirty: terminal ? false : current.dirty,
        data: current.dirty ? current.data : saved.data,
        archived: saved.archived || (current.dirty && current.archived),
        expired: current.dirty ? current.expired : undefined,
      })
    })
  }
  await syncPreferences(profile)
  const progress = await api<Progress>('/progress', undefined, profile)
  await cacheLevels(progress.levels)
  await db.transaction('rw', db.sessions, db.prefs, db.completions, async () => {
    for (const remote of progress.sessions) {
      const local = await db.sessions.get(remote.id)
      if (local?.retired) continue
      // Keep a deferred mutation even if the server has an older copy or archived the save.
      if (local?.sent && deferred.get(remote.id) === local.sent.mutationId) continue
      if (local && (local.revision >= remote.revision || (!remote.archived && (local.dirty || local.sent)))) continue
      await db.sessions.put({ ...remote, profile, updated: remote.updatedAt ?? local?.updated ?? 0, dirty: false,
        ...(local?.versionPending && remote.cartridgeVersion === undefined ? { versionPending: true } : {}) })
    }
    const current = await db.prefs.get(profile)
    if (progress.prefs.revision >= (current?.revision ?? 0)) {
      await db.prefs.put({ profile, revision: progress.prefs.revision,
        data: { ...progress.prefs.data, ...current?.pending }, pending: current?.pending ?? {} })
    }
    await db.completions.bulkPut(progress.completions.map(completion =>
      ({ ...completion, profile, key: profile + ':' + levelKey(completion.level, completion.revision) })))
  })
  if (deferredError) throw deferredError
}

export function downloadFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
