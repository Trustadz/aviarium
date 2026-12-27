import '../../../packages/cartridge-runtime/src/zod-config.js'
import './brand-select.css'
import { BrandSelect } from './BrandSelect.js'
import { betaGamesEnabled, showBetaGamesKey, visibleGames } from '../../../packages/game-sdk/src/preferences.js'
import { liveQuery } from 'dexie'
import type { Locale } from '../../../packages/game-sdk/src/locales.js'
import { I18n, LanguageSelector, knownMessage, useT } from './i18n.js'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { useIntl } from 'react-intl'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, BookOpen, CalendarDays, LogIn, LogOut, Trophy, Users, WifiOff } from 'lucide-react'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { GameResultSubmission } from '../../../packages/game-sdk/src/game.js'
import type { PresentationFacts } from '../../../packages/game-sdk/src/presentation.js'
import type { LeaderboardRemovalNotice } from '../../../packages/game-sdk/src/leaderboards.js'
import { chapterProgress, packProgress, packStopAt, packTheme, upgradePackRevision, type PackRevision } from '../../../packages/game-sdk/src/packs.js'
import type { GameAttempt, PlayOptions } from '../../../packages/game-sdk/src/progress.js'
import { api, ApiError, errorMessage, json, type SessionAccount, type TestRole } from './api.js'
import { AccountMenu, ProfileForm } from './AccountSettings.js'
import { ContinueGames, type ContinueGame } from './ContinueGames.js'
import { LibraryHero } from './LibraryHero.js'
import { GameCatalog } from './GameCatalog.js'
import { GameHistory } from './GameHistory.js'
import { GameLeaderboards, LeaderboardBoardView, LeaderboardCatalog, LeaderboardNotice, LeaderboardPackView } from './Leaderboards.js'
import { ChallengesPage, ChallengeBoard, formatChallengeDate, type ChallengeDayView, type ChallengeSlotView, type ChallengeReplayView } from './Challenges.js'
import type { WebGame } from './game-web.js'
import { GameHeading, GameMenu, GameMenuActionIcon, GameMenuLinks, type GameMenuItem } from './GameMenu.js'
import { GameGuide } from './GameGuide.js'
import { SeedScreen, SeedShare } from './SeedScreen.js'
import { CartridgeSeedScreen } from './CartridgeSeedScreen.js'
import { GameSettings } from './GameSettings.js'
import { GameQuickPlay } from './GameQuickPlay.js'
import { resolveAttemptGamePlayOptions, resolveGamePlayOptions } from './game-settings.js'
import { seedCode } from './seed.js'
import { CelebrationPreview } from './CelebrationPreview.js'
import type { CelebrationVariant } from './celebrations.js'
import { ResultSheet, type ResultSheetPhase } from './ResultSheet.js'
import { ResultLeaderboard } from './ResultLeaderboard.js'
import { MilestoneCelebration } from './MilestoneCelebration.js'
import { CartridgePlayer } from './CartridgePlayer.js'
import { presentationFactTexts } from './presentation-facts.js'
import { cartridgeLocales, cartridgeManifest, hasCartridgeRuntime } from './cartridge-runtime.js'
import { registerOffline, useGameDownloads } from './offline.js'
import { setSeedPoolAccount } from './seed-pool.js'
import { randomId } from './random.js'
import { findGame, games } from './registry.js'
import { useSession } from './session.js'
import { PackCatalog, PackChapters, PackRoadmap, PacksPrimary, chapterPath, packApi, packPath } from './GamePacks.js'
import { gameDefinition, packLevels } from './game-definitions.js'
import { canGoBack, navigationLayer, pushLayer, replaceLayer, seedHistory, type ScreenRef } from './navigation.js'
import { cacheLevels, db, deleteSavedGame, isResumable, levelKey, listSessions, packCompletionEvents, localProfile, saveLocal,
  sync, syncPreferences, updatePreferences, writeAttempt, type LocalSession, type MutationExtras, type ProfilePreferences } from './storage.js'
import { isUntouched } from './attempt.js'
import './styles.css'
import './generated-game-themes.css'

const mutationExtras: MutationExtras = (game, level) => {
  const legacy = findGame(game)?.mutationExtras?.(level)
  if (legacy) return legacy
  if (level && hasCartridgeRuntime(game) && level.source === 'Generated') return { level }
  return undefined
}
const Admin = lazy(() => import('./Admin.js'))

type ColorScheme = 'light' | 'dark'
type PackLoadStatus = 'loading' | 'ready' | 'failed'
const packGames = games.filter(game => game.packs)
type ThemePreference = 'auto' | ColorScheme

const themeKey = 'aviarium:theme'
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')

function themePreference(value: string | null): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'auto'
}

function readSystemTheme(): ColorScheme {
  return systemTheme.matches ? 'dark' : 'light'
}

function subscribeToSystemTheme(change: () => void) {
  systemTheme.addEventListener('change', change)
  return () => systemTheme.removeEventListener('change', change)
}

function AppleInstallHelp() {
  const t = useT()
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone ||
    window.matchMedia('(display-mode: standalone)').matches
  if (!appleMobile || standalone) return null

  return <details className="install-help">
    <summary>{t("Install Aviarium")}</summary>
    <p>{t('Open Aviarium in Safari. Tap Share, then Add to Home Screen. If offered, turn on Open as Web App, then tap Add.')}</p>
    <p>{t('If the action is missing, look under View More or Edit Actions in the Share menu.')}</p>
  </details>
}

function setBrowserTheme(element: HTMLElement | null, property: '--surface' | '--game-page' | '--bg') {
  if (!element) return
  const styles = getComputedStyle(element)
  const color = element.classList.contains('pack-palette') ? styles.backgroundColor : styles.getPropertyValue(property).trim()
  if (!color) return
  document.documentElement.style.setProperty('--window-background', color)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
}

function Application() {
  const session = useSession()
  const accountId = session.account?.id
  const profile = accountId ?? (session.localPlay ? localProfile : undefined)
  const [settings, setSettings] = useState<{ profile: string; locale?: Locale; pendingLocale?: Locale }>()
  const [languageError, setLanguageError] = useState<{ profile: string; message: string }>()
  const activeSettings = settings?.profile === profile ? settings : undefined

  useEffect(() => {
    if (!profile) return
    const subscription = liveQuery(() => db.prefs.get(profile)).subscribe({
      next: value => setSettings({ profile, locale: value?.data.locale, pendingLocale: value?.pending.locale }),
      error: error => setLanguageError({ profile, message: errorMessage(error) }),
    })
    return () => subscription.unsubscribe()
  }, [profile])

  useEffect(() => {
    if (!accountId || !session.online || !activeSettings?.pendingLocale) return
    void syncPreferences(accountId).then(
      () => setLanguageError(error => error?.profile === accountId ? undefined : error),
      error => setLanguageError({ profile: accountId, message: errorMessage(error) }),
    )
  }, [accountId, session.online, activeSettings?.pendingLocale])

  return <I18n profileLocale={activeSettings?.locale} onProfileLocale={profile ? value => {
    setLanguageError(undefined)
    void updatePreferences(profile, { locale: value })
      .catch(error => setLanguageError({ profile, message: errorMessage(error) }))
  } : undefined}>
    <App session={session} languageError={languageError?.profile === profile ? languageError?.message ?? '' : ''}/>
  </I18n>
}

function App({ session, languageError }: { session: ReturnType<typeof useSession>; languageError: string }) {
  const t = useT()
  const { account, localPlay, checking, online, signIn, testEnvironment, refresh, forget } = session
  const [preference, setPreference] = useState(() => themePreference(localStorage.getItem(themeKey)))
  const system = useSyncExternalStore(subscribeToSystemTheme, readSystemTheme)
  const theme = preference === 'auto' ? system : preference
  const signInPage = useRef<HTMLElement>(null)
  useLayoutEffect(() => setBrowserTheme(signInPage.current, '--surface'), [account, localPlay, theme])
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-offline', !online)
  }, [online])
  useGameDownloads(undefined, online, !checking && !account && !localPlay)
  const [activate, setActivate] = useState<() => void>()
  useEffect(() => {
    const controller = new AbortController()
    void registerOffline(handler => setActivate(() => handler), controller.signal).catch(() => undefined)
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (activate && online && !checking && !account && !localPlay) activate()
  }, [account, activate, checking, localPlay, online])

  if (account || localPlay) return <Library key={account?.id ?? localProfile} account={account} online={online} activate={activate}
    testEnvironment={testEnvironment} refreshSession={refresh} signOut={forget} languageError={languageError} theme={theme} preference={preference} onThemeChange={value => {
      localStorage.setItem(themeKey, value)
      setPreference(value)
    }}/>

  return <main ref={signInPage} className="app login-page" data-theme={theme}>
    <section className="panel login-panel" aria-labelledby="login-title">
      <img src={testEnvironment ? '/aviarium-test.svg' : '/aviarium.svg'} alt="" width="64" height="64"/>
      <h1 id="login-title">Aviarium</h1>
      {checking ? <p role="status">{t("Checking session…")}</p> : <>
        <a className="primary" href="/api/auth/login"><LogIn size={18}/>{" "}{t("Login with Pocket ID")}</a>
        {!online ? <p>{t("Connect to the internet to sign in.")}</p>
          : signIn === false && <p>{t("Pocket ID setup is required on this server.")}</p>}
      </>}
      <LanguageSelector/>
      <AppleInstallHelp/>
    </section>
  </main>
}

interface LibraryProps {
  account?: SessionAccount
  online: boolean
  activate?: () => void
  testEnvironment: boolean
  refreshSession: () => Promise<void>
  signOut: () => void
  languageError: string
  theme: ColorScheme
  preference: ThemePreference
  onThemeChange: (value: ThemePreference) => void
}

function Library({ account, online, activate, testEnvironment, refreshSession, signOut, languageError, theme, preference, onThemeChange }: LibraryProps) {
  const t = useT()
  const intl = useIntl()
  const accountId = account?.id
  setSeedPoolAccount(accountId)
  const profile = accountId ?? localProfile
  const packIndexKey = 'aviarium:pack-index:' + profile
  const [path, setPath] = useState(location.pathname.replace(/\/$/, '') || '/')
  const [sessions, setSessions] = useState<LocalSession[]>([])
  const [savedLevels, setSavedLevels] = useState<ReadonlyMap<string, GameLevel>>(new Map())
  const [packs, setPacks] = useState<PackRevision[]>([])
  const latestPacks = useRef(packs)
  const [packStatuses, setPackStatuses] = useState<Record<string, PackLoadStatus>>({})
  const [packRetry, setPackRetry] = useState(0)
  const [viewedPack, setViewedPack] = useState<PackRevision>()
  const [roadmapReturn, setRoadmapReturn] = useState<{ path: string; levelId: string; scrollY?: number }>()
  const [packProblem, setPackProblem] = useState('')
  const [completions, setCompletions] = useState<string[]>([])
  const [prefs, setPrefs] = useState<ProfilePreferences>()
  const showBetaGames = prefs !== undefined && betaGamesEnabled(prefs, testEnvironment)
  const packVisible = (pack: PackRevision) => showBetaGames || !findGame(pack.data.game)?.betaPacks?.includes(pack.id)
  const [reader, setReader] = useState(() => localStorage.getItem('aviarium:reader') === 'on')
  const [manageInstalls, setManageInstalls] = useState(() => localStorage.getItem('aviarium:manage-installs') === 'on')
  const [active, setActive] = useState<{ session: LocalSession; level: GameLevel; game: WebGame; head: LocalSession; pack?: PackRevision
    parent: string; from?: ScreenRef; roadmapScrollY?: number; persisted: boolean; playerPath?: string
    replay?: { label: string; backLabel?: string }
    review?: boolean
    challenge?: { occurrenceId: string; slotId: string; game: string; attemptId: string; endsAt: string
      rules?: Record<string, string | number | boolean | null> } }>()
  const [challengeSummary, setChallengeSummary] = useState<{ enabled: boolean; open: number }>()
  const featureChallenges = Boolean(accountId && online && challengeSummary?.enabled)
  const [challengeDay, setChallengeDay] = useState<ChallengeDayView>()
  const [challengeRefresh, setChallengeRefresh] = useState(0)
  const [query, setQuery] = useState('')
  const [dialog, showDialog] = useState<'display' | 'game' | 'account'>()
  const [celebrationPreview, setCelebrationPreview] = useState<CelebrationVariant>()
  const [resultSheet, setResultSheet] = useState<{ sessionId: string; result: GameResultSubmission }>()
  const [serverBoardKey, setServerBoardKey] = useState<{ sessionId: string; key: string }>()
  const [milestone, setMilestone] = useState<{ label?: string; resolve: () => void }>()
  const activeRef = useRef(active)
  activeRef.current = active
  const resultPhaseRef = useRef<ResultSheetPhase | undefined>(undefined)
  const navigationToken = useRef(0)
  const [localReady, setLocalReady] = useState(false)
  const [changingRole, setChangingRole] = useState(false)
  const [notice, setNotice] = useState('')
  const [networkNotice, setNetworkNotice] = useState('')
  const [removalNotices, setRemovalNotices] = useState<LeaderboardRemovalNotice[]>([])
  const openGame = games.find(game => path === game.url || path.startsWith(game.url + '/'))
  const packFacts = (facts: PresentationFacts | null | undefined) => openGame
    ? presentationFactTexts(facts, openGame.presentationFacts, openGame.locales ?? {}, intl.locale,
      openGame.defaultLocale ?? 'en', t)
    : []
  // The library and a game's top-level menu show Continue; subpages do not.
  const continueMenu = path === '/' || Boolean(openGame && path === openGame.url)
  const { installed, remove, recordActivity } = useGameDownloads(openGame?.id, online)
  const canPlay = (game: WebGame) => online || installed.includes(game.id)
  const saves = useRef<Promise<void>>(Promise.resolve())
  const refreshPacks = useCallback(async (signal?: AbortSignal) => {
    if (online) setPackStatuses(Object.fromEntries(packGames.map(game => [game.id, 'loading'])))
    const results = online ? await Promise.allSettled(packGames.map(game =>
      api<PackRevision[]>(packApi(game.id), { signal }, accountId))) : []
    const updated = new Map<string, PackRevision[]>()
    const statuses = Object.fromEntries(packGames.map((game, index): [string, PackLoadStatus] => {
      const result = results[index]
      if (result?.status === 'fulfilled') updated.set(game.id, result.value)
      return [game.id, result?.status === 'rejected' ? 'failed' : 'ready']
    }))
    let cached: PackRevision[] = []
    if (updated.size < packGames.length) {
      try {
        const index: unknown = JSON.parse(localStorage.getItem(packIndexKey) ?? '[]')
        if (Array.isArray(index) && index.every(key => typeof key === 'string')) {
          const records = await db.packs.bulkGet(index)
          cached = records.flatMap(record => record ? [upgradePackRevision(record.pack)] : [])
        }
      } catch { /* Pack cards can still use in-memory data. */ }
    }
    if (signal?.aborted) return
    const liveGames = new Set(latestPacks.current.map(pack => pack.data.game))
    const published = [
      ...latestPacks.current.filter(pack => !updated.has(pack.data.game)),
      ...cached.filter(pack => !updated.has(pack.data.game) && !liveGames.has(pack.data.game)),
      ...[...updated.values()].flat(),
    ]
    latestPacks.current = published
    setPacks(published)
    setPackStatuses(statuses)
    if (updated.size) {
      const records = published.map(pack => ({ key: levelKey(pack.id, pack.revision), pack }))
      void db.packs.bulkPut(records).then(() => {
        localStorage.setItem(packIndexKey, JSON.stringify(records.map(record => record.key)))
      }).catch(() => undefined)
    }
  }, [accountId, online, packIndexKey])
  const findPack = useCallback(async (game: WebGame, id: string, revision: number, review = false) => {
    const key = levelKey(id, revision)
    const stored = await db.packs.get(key).catch(() => undefined)
    const cached = stored ? upgradePackRevision(stored.pack) : undefined
    if (cached?.data.game === game.id && (!review || !online)) return cached
    if (!online) throw new Error('Connect to open this pack for the first time.')
    try {
      const pack = await api<PackRevision>(`${packApi(game.id)}/${id}/${revision}`, undefined, accountId)
      void db.packs.put({ key, pack }).catch(() => undefined)
      return pack
    } catch (error) {
      if (cached?.data.game === game.id) return cached
      throw error
    }
  }, [accountId, online])
  const refreshLocal = useCallback(async () => {
    const [items, settings, completed] = await Promise.all([
      listSessions(profile), db.prefs.get(profile), db.completions.where('profile').equals(profile).toArray(),
    ])
    const levelKeys = [...new Set(items.filter(item => isResumable(item) || item.data.completed)
      .map(item => levelKey(item.data.level, item.data.levelRevision)))]
    const levels = await db.levels.bulkGet(levelKeys)
    setSavedLevels(new Map(levels.flatMap(item => item ? [[item.key, item.level]] : [])))
    setSessions(items)
    setPrefs(settings?.data ?? {})
    setCompletions(completed.map(item => levelKey(item.level, item.revision)))
    setLocalReady(true)
  }, [profile])
  useLayoutEffect(() => {
    seedHistory(location.pathname, location.search, location.hash)
  }, [])
  useEffect(() => {
    const locationChanged = () => {
      navigationToken.current += 1
      const current = activeRef.current
      if (current && resultPhaseRef.current === 'folded') {
        const menu = current.game.url
        setActive(undefined)
        showDialog(undefined)
        setPath(menu)
        if ((location.pathname.replace(/\/$/, '') || '/') !== menu) pushLayer(menu)
        window.scrollTo(0, 0)
        return
      }
      setActive(undefined)
      showDialog(undefined)
      setPath(location.pathname.replace(/\/$/, '') || '/')
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) showDialog(undefined)
    }
    window.addEventListener('popstate', locationChanged)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('popstate', locationChanged)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    void refreshPacks(controller.signal)
    return () => controller.abort()
  }, [packRetry, refreshPacks])
  const packRoute = openGame?.packs
    ? /^\/packs\/([a-z0-9-]+)\/(\d+)(?:\/chapters\/([a-z0-9-]+))?$/.exec(path.slice(openGame.url.length))
    : null
  const viewedChapterId = packRoute?.[3]
  useEffect(() => {
    setRoadmapReturn(current => current?.path === path ? current : undefined)
  }, [path])
  useEffect(() => {
    if (!packRoute || !openGame) return
    let cancelled = false
    setViewedPack(current => current && current.id === packRoute[1] &&
      current.revision === Number(packRoute[2]) && current.data.game === openGame.id ? current : undefined)
    setPackProblem('')
    void findPack(openGame, packRoute[1], Number(packRoute[2]), true).then(pack => {
      if (!cancelled) setViewedPack(showBetaGames || !openGame.betaPacks?.includes(pack.id) ? pack : undefined)
    }, error => { if (!cancelled) setPackProblem(errorMessage(error)) })
    return () => { cancelled = true }
  }, [path, openGame, findPack, showBetaGames])
  useEffect(() => {
    void refreshLocal().catch(error => {
      setPrefs(current => current ?? {})
      setLocalReady(true)
      setNotice(errorMessage(error))
    })
  }, [refreshLocal, active])
  useEffect(() => {
    if (!accountId || !online) { setChallengeSummary(undefined); setChallengeDay(undefined); return }
    let current = true
    void api<{ enabled: boolean; open: number }>('/challenges/summary', undefined, accountId).then(
      value => { if (current) setChallengeSummary(value) },
      () => { if (current) setChallengeSummary(undefined) })
    return () => { current = false }
  }, [accountId, online, path, challengeRefresh])
  useEffect(() => {
    if (!accountId || !online || !continueMenu) { setChallengeDay(undefined); return }
    let current = true
    void api<ChallengeDayView>('/challenges', undefined, accountId).then(
      value => { if (current) setChallengeDay(value) },
      () => { if (current) setChallengeDay(undefined) })
    return () => { current = false }
  }, [accountId, online, continueMenu, path, challengeRefresh])
  useEffect(() => {
    if (!accountId || !online) return
    let current = true
    void api<{ notices: LeaderboardRemovalNotice[] }>('/leaderboards/notices', undefined, accountId).then(
      value => { if (current) setRemovalNotices(value.notices) }, () => undefined)
    return () => { current = false }
  }, [accountId, online])
  useEffect(() => {
    if (!accountId || !online || active) return
    let current = true
    const run = () => {
      if (document.hidden) return
      void saves.current.catch(() => undefined).then(() => sync(profile, mutationExtras)).then(() => {
        if (current) { setNetworkNotice(''); void refreshLocal() }
      }, error => {
        if (!current) return
        if (error instanceof ApiError && [401, 409].includes(error.status)) void refreshSession()
        else {
          const rejected = error instanceof ApiError &&
            (error.status === 422 || (error.status === 400 && error.code === 'invalid_request'))
          if (rejected) {
            setNetworkNotice(error.code === 'level_version_unavailable'
              ? 'Some progress is saved only on this device because a puzzle version is unavailable.'
              : 'Some progress could not sync and is still saved on this device.')
            void refreshLocal()
          } else setNetworkNotice(errorMessage(error))
        }
      })
    }
    run()
    const interval = setInterval(run, 20_000)
    document.addEventListener('visibilitychange', run)
    return () => { current = false; clearInterval(interval); document.removeEventListener('visibilitychange', run) }
  }, [accountId, active, online, profile, refreshLocal, refreshSession])

  function go(next: string) {
    navigationToken.current += 1
    setActive(undefined)
    if ((location.pathname.replace(/\/$/, '') || '/') !== next) {
      pushLayer(next)
      setPath(next)
      window.scrollTo(0, 0)
    }
  }
  function link(event: MouseEvent<HTMLAnchorElement>, next: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault(); go(next)
  }
  function back(fallback: string) {
    navigationToken.current += 1
    if (canGoBack()) history.back()
    else go(fallback)
  }
  function backLink(event: MouseEvent<HTMLAnchorElement>, fallback: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault(); back(fallback)
  }
  function record(attempt: NonNullable<typeof active>, data: GameAttempt, presentation?: PresentationFacts) {
    // Time checkpoints and other bookkeeping do not create a saved game. A
    // level opened by mistake stays absent from Continue and the roadmap.
    if (isUntouched(attempt.session.data, data)) return Promise.resolve()
    recordActivity(attempt.game.id)
    const result = saves.current.catch(() => undefined).then(async () => {
      if (!attempt.persisted) {
        await saveLocal(attempt.head)
        attempt.persisted = true
      }
      attempt.head = await writeAttempt(attempt.head, data, presentation)
      if (attempt.head.id !== attempt.session.id) setNotice('This attempt changed in another tab or device. Your moves are saved in a separate copy.')
      if (data.completed && attempt.challenge) {
        // Post immediately so the server has the verified completion, but do
        // not make local saves, results or navigation wait on the network.
        // Screens that need server state (Challenges/Leaderboard) await a sync.
        void sync(profile, mutationExtras).catch(() => undefined)
          .finally(() => setChallengeRefresh(value => value + 1))
      }
    })
    saves.current = result
    return result
  }
  async function open(game: WebGame, level: GameLevel, existing?: LocalSession, suppliedPack?: PackRevision,
    options: { replace?: boolean; parent?: string; roadmapScrollY?: number; replay?: { label: string; backLabel?: string };
      playOptions?: PlayOptions } = {}) {
    const openToken = navigationToken.current
    if (!canPlay(game)) throw new Error(t(game.connectMessage, { game: knownMessage(t, game.title) }))
    if (level.source === 'Challenge' && !existing?.challenge)
      throw new Error('Open this from Challenges.')
    const pack = suppliedPack ?? (level.pack && !level.pack.legacyStandalone ? await findPack(game, level.pack.id, level.pack.revision) : undefined)
    const location = pack && level.pack ? packStopAt(pack, level.pack.stop) : undefined
    const chapterId = location?.chapter.id ?? pack?.data.chapters[0]?.id
    const completionEvents = packCompletionEvents(completed, sessions)
    if (pack && location && chapterId && !chapterProgress(pack, completionEvents, chapterId).unlocked)
      throw new Error('Complete the previous chapter to unlock this chapter.')
    if (!existing && pack && location && chapterId &&
        !packProgress(pack, completionEvents, chapterId).playable[location.chapterStop - 1])
      throw new Error('Solve the previous stop in this chapter first.')
    const capturedPlayOptions = !existing && hasCartridgeRuntime(game.id)
      ? resolveGamePlayOptions(game.id, game.playOptions ?? [], prefs ?? {})
      : options.playOptions
    const freshData = hasCartridgeRuntime(game.id)
      ? placeholderAttempt(game.id, level, Object.keys(capturedPlayOptions ?? {}).length ? capturedPlayOptions : undefined)
      : await legacyAttempt(game, level, pack, options.playOptions)
    const session = existing ?? { id: randomId(), revision: 0, data: freshData,
      archived: false, profile, updated: Date.now(), dirty: true }
    if (openToken !== navigationToken.current) return false
    const parent = options.parent ?? (pack && chapterId ? chapterPath(pack, chapterId) : pack ? packPath(pack) : game.url)
    // A new attempt is only written on the first real move. This keeps a
    // mis-click from becoming a resumable game that Back can land on later.
    if (options.replace) {
      replaceLayer(game.url, { player: true })
    } else {
      pushLayer(game.url, { player: true, from: { path } })
    }
    const from = options.replace ? navigationLayer(history.state)?.from : { path }
    setNotice(''); setActive({ game, session, level, head: session, pack, parent, from, roadmapScrollY: options.roadmapScrollY, persisted: Boolean(existing),
      playerPath: game.url, replay: options.replay })
    setPath(game.url)
    void cacheLevels([level]).catch(() => undefined)
    window.scrollTo(0, 0)
    return true
  }

  async function openChallengeSession(session: LocalSession, level: GameLevel, game: WebGame,
    options: { review?: boolean; persisted?: boolean } = {}) {
    const claim = session.challenge
    const occurrenceId = claim?.occurrenceId
    const slotId = claim?.slotId
    const endsAt = claim?.endsAt
    if (!claim || !occurrenceId || !slotId || !endsAt) throw new Error('This daily challenge is unavailable.')
    const review = Boolean(options.review)
    const dayPath = '/challenges/' + occurrenceId
    const playerPath = dayPath + '/' + game.id + (review ? '/finished' : '/play')
    // A review returns to the screen the image was opened from; starting a
    // challenge still seeds the day it belongs to.
    const fromPath = review ? path : dayPath
    const challenge = { attemptId: claim.attemptId, status: claim.status, ranked: claim.ranked, invalid: claim.invalid,
      slotId, occurrenceId, endsAt, game: game.id, rules: claim.rules }
    if (!review && path !== dayPath) {
      if (path.startsWith('/challenges/')) replaceLayer(dayPath)
      else pushLayer(dayPath)
    }
    pushLayer(playerPath, { player: true, from: { path: fromPath } })
    recordActivity(game.id)
    setNotice('')
    setActive({ game, session, level, head: session, parent: fromPath, playerPath, challenge, review,
      from: { path: fromPath }, persisted: options.persisted ?? true })
    setPath(playerPath)
    if (!review) setChallengeRefresh(value => value + 1)
    window.scrollTo(0, 0)
  }

  interface ChallengeStartResponse {
    attemptId: string
    sessionId: string
    startedAt: string
    resumed: boolean
    occurrence: { id: string; periodKey: string; endsAt: string; timezone: string }
    save?: { data: GameAttempt; revision: number; archived: boolean; updatedAt?: number }
    slot: {
      id: string; game: string; position: number; level: GameLevel
      options: Record<string, unknown>; rules: Record<string, unknown>
    }
  }

  async function startChallenge(day: ChallengeDayView, slot: ChallengeSlotView) {
    if (!accountId || !online) throw new Error('Connect to start a daily challenge.')
    if (!day.occurrence) throw new Error('This daily challenge is unavailable.')
    const response = await api<ChallengeStartResponse>('/challenges/slots/' + encodeURIComponent(slot.id) + '/start',
      { method: 'POST' }, accountId)
    const game = findGame(response.slot.game)
    if (!game) throw new Error('This game is not available in this version.')
    const level = response.slot.level
    await cacheLevels([level])
    const challenge = {
      attemptId: response.attemptId,
      slotId: slot.id,
      occurrenceId: day.occurrence.id,
      endsAt: response.occurrence.endsAt,
      game: slot.game,
      rules: response.slot.rules as Record<string, string | number | boolean | null>,
    }
    const existing = await db.sessions.get(response.sessionId)
    const freshRuntime = hasCartridgeRuntime(game.id) && !existing && !response.save
    const session: LocalSession = existing
      ? { ...existing, challenge }
      : response.save
        ? { id: response.sessionId, revision: response.save.revision, data: response.save.data as GameAttempt,
            archived: response.save.archived, profile, updated: response.save.updatedAt ?? Date.now(), dirty: false, challenge }
        : { id: response.sessionId, revision: 0,
            data: hasCartridgeRuntime(game.id)
              ? placeholderAttempt(game.id, level, (() => {
                const settings = resolveGamePlayOptions(game.id, game.playOptions ?? [], prefs ?? {})
                return Object.keys(settings).length ? settings : undefined
              })())
              : await legacyAttempt(game, level),
            archived: false, profile, updated: Date.now(), dirty: true, challenge }
    if (!freshRuntime) await saveLocal(session)
    await openChallengeSession(session, level, game, { persisted: !freshRuntime })
  }

  /** Open a completed challenge attempt as a read-only finished puzzle. */
  async function openFinishedChallenge(day: ChallengeDayView, slot: ChallengeSlotView) {
    const occurrence = day.occurrence
    const level = slot.level
    const game = findGame(slot.game)
    const attemptId = slot.player.attemptId
    const sessionId = slot.player.sessionId
    if (!occurrence || !level || !game || !attemptId || !sessionId)
      throw new Error('This finished daily challenge is unavailable.')
    if (slot.player.status !== 'completed')
      throw new Error('This finished daily challenge is unavailable.')
    await saves.current.catch(() => undefined)
    let session = await db.sessions.get(sessionId)
    if ((!session || session.profile !== profile) && accountId && online) {
      await sync(profile, mutationExtras).catch(() => undefined)
      session = await db.sessions.get(sessionId)
    }
    if (!session || session.profile !== profile || !session.data.completed)
      throw new Error('This finished daily challenge is not available on this device.')
    await cacheLevels([level])
    await openChallengeSession({ ...session, challenge: {
      attemptId, status: 'completed', slotId: slot.id, occurrenceId: occurrence.id,
      endsAt: occurrence.endsAt, game: slot.game, rules: slot.rules,
    } }, level, game, { review: true })
  }

  async function playReplay(replay: ChallengeReplayView) {
    const game = findGame(replay.game)
    if (!game) throw new Error('This game is not available in this version.')
    const level = await api<GameLevel>('/games/' + encodeURIComponent(replay.game) + '/quick-play',
      json('POST', { ...replay.options, seed: replay.seed, version: replay.generatorVersion }), accountId)
    await open(game, level, undefined, undefined, {
      ...(replay.occurrenceId ? { parent: '/challenges/' + replay.occurrenceId } : {}),
      replay: { label: t('Replay · {date} · daily board closed', {
        date: replay.periodKey ? formatChallengeDate(intl, replay.periodKey + 'T12:00:00Z', replay.timeZone ?? 'UTC') : '' }) },
    })
  }

  async function finishGame(attempt: NonNullable<typeof active>) {
    const { pack, level } = attempt
    const chapter = level.pack?.chapter
    const target = pack ? chapter ? chapterPath(pack, chapter) : packPath(pack) : attempt.game.url
    if (pack && chapter) setRoadmapReturn({ path: target, levelId: level.id,
      scrollY: attempt.from?.path === target ? attempt.roadmapScrollY : undefined })
    setActive(undefined)
    if (attempt.from?.path === target) {
      back(target)
      return
    }
    replaceLayer(target)
    setPath(target)
    if (!pack || !chapter) window.scrollTo(0, 0)
  }
  async function resume(id: string, roadmapScrollY?: number) {
    const session = await db.sessions.get(id)
    if (!session || session.profile !== profile || !isResumable(session)) throw new Error('This saved game is unavailable.')
    const game = findGame(session.data.game)
    if (!game) throw new Error('This saved game is unavailable.')
    const stored = await db.levels.get(levelKey(session.data.level, session.data.levelRevision))
    if (!stored) throw new Error('This level revision is not downloaded yet.')
    if (session.challenge) {
      await openChallengeSession(session, stored.level, game)
      return
    }
    if (stored.level.pack && (!stored.level.pack.legacyStandalone || session.data.packRevision !== undefined)) {
      const pack = await findPack(game, stored.level.pack.id, session.data.packRevision ?? stored.level.pack.revision)
      const level = packLevels(game.id, pack).find(item => item.id === session.data.level && item.revision === session.data.levelRevision)
      if (level) { await open(game, level, session, pack, { roadmapScrollY }); return }
    }
    await open(game, stored.level, session, undefined, { roadmapScrollY })
  }
  async function deleteAttempt(id: string) {
    await saves.current.catch(() => undefined)
    await deleteSavedGame(profile, id)
  }
  function perform(task: () => Promise<unknown>) { void task().catch(error => setNotice(errorMessage(error))) }
  function syncSavedProgress() {
    return saves.current.catch(() => undefined).then(() => sync(profile, mutationExtras))
  }
  /** Flush the pending attempt and post it before opening a leaderboard. */
  function viewLeaderboard(href: string) {
    perform(async () => {
      await saves.current.catch(() => undefined)
      if (accountId && online) await sync(profile, mutationExtras).catch(() => undefined)
      go(href)
    })
  }
  function acknowledgeRemoval() {
    const removal = removalNotices[0]
    if (!removal) return
    perform(async () => {
      await api(`/leaderboards/notices/${removal.id}/ack`, { method: 'POST' }, accountId)
      setRemovalNotices(items => items.filter(item => item.id !== removal.id))
    })
  }
  function changePrefs(patch: Partial<ProfilePreferences>) {
    setPrefs(current => current ? { ...current, ...patch } : current)
    perform(async () => {
      try {
        const data = await updatePreferences(profile, patch)
        setPrefs(current => ({ ...current, ...data }))
      } catch (error) { await refreshLocal().catch(() => undefined); throw error }
      if (account && !active && online) await sync(profile, mutationExtras)
    })
  }
  function gameFavorite(game: WebGame) {
    const key = game.favorite
    if (!key) return undefined
    const active = Boolean(prefs?.[key])
    return { active, toggle: () => changePrefs({ [key]: !active }) }
  }
  function changeTestRole(role: TestRole) {
    if (!account?.testRole || !online || changingRole) return
    setChangingRole(true)
    perform(async () => {
      try {
        await api('/auth/test-role', json('POST', { role }), account.id)
        await refreshSession()
      } catch (error) {
        showDialog(undefined)
        throw error
      } finally {
        setChangingRole(false)
      }
    })
  }
  // listSessions orders saves by their latest update, so the row stays newest first.
  const continueCards = sessions.flatMap(session => {
    if (!isResumable(session) || session.challenge) return []
    const game = games.find(game => game.id === session.data.game)
    if (!game || (reader && !game.eReader)) return []
    const level = savedLevels.get(levelKey(session.data.level, session.data.levelRevision))
    return [{
      id: session.id,
      game: game.id,
      title: game.title,
      details: level ? (game.continueLabel?.(t, level) ?? game.levelTitle(t, level)) : '',
      art: game.continueArt ?? game.cardArt,
      canResume: Boolean(level) && canPlay(game),
    }]
  })
  // The daily card only offers a challenge that is still open. A completed
  // challenge's result lives on the Challenges page, so finishing every slot
  // leaves no card behind. A game menu chooses from that game's slots; the
  // library shows one.
  const playableDailySlots = challengeDay?.enabled
    ? challengeDay.slots.filter(slot => slot.status === 'ready' &&
        (slot.player.status === 'started' || slot.player.status === 'available'))
    : []
  const dailyEndsAt = challengeDay?.occurrence?.endsAt
  const dailyRemaining = (() => {
    if (!dailyEndsAt) return undefined
    const minutes = Math.ceil(Math.max(0, Date.parse(dailyEndsAt) - Date.now()) / 60_000)
    if (minutes <= 0) return t('Closed')
    const hours = Math.floor(minutes / 60)
    return hours > 0 ? t('{hours}h {minutes}m left', { hours, minutes: minutes % 60 }) : t('{minutes}m left', { minutes })
  })()
  function dailySlotFor(gameId?: string) {
    const slots = gameId ? playableDailySlots.filter(slot => slot.game === gameId) : playableDailySlots
    return slots.find(slot => slot.player.status === 'started') ??
      slots.find(slot => slot.player.status === 'available')
  }
  function dailyCard(slot: ChallengeSlotView): ContinueGame | undefined {
    const game = games.find(item => item.id === slot.game)
    const status = slot.player.status
    if (!game || !challengeDay?.occurrence || (status !== 'started' && status !== 'available')) return undefined
    return {
      id: 'daily:' + slot.id,
      game: slot.game,
      title: game.title,
      details: [status === 'started' ? t('In progress') : undefined, dailyRemaining].filter(Boolean).join(' · '),
      canResume: online,
      removable: false,
      daily: true,
      dailyStatus: status,
    }
  }
  function continueRow(gameId?: string) {
    const slot = dailySlotFor(gameId)
    const daily = slot && dailyCard(slot)
    const cards = [...(daily ? [daily] : []), ...continueCards.filter(card =>
      gameId ? card.game === gameId : showBetaGames || !findGame(card.game)?.beta)]
    return <ContinueGames games={cards}
      resume={id => {
        if (id.startsWith('daily:') && challengeDay) {
          const clicked = challengeDay.slots.find(slot => 'daily:' + slot.id === id)
          if (clicked) perform(() => startChallenge(challengeDay, clicked))
          return
        }
        perform(() => resume(id))
      }} remove={id => {
        if (id.startsWith('daily:')) return
        const card = continueCards.find(card => card.id === id)
        if (!card || !confirm(t('Delete the saved game for “{title}”?', { title: card.title }))) return
        perform(async () => {
          await deleteAttempt(id)
          await refreshLocal()
          if (accountId && online) {
            await sync(profile, mutationExtras)
            await refreshLocal()
          }
        })
      }}/>
  }
  const completed = new Set([...completions, ...sessions.filter(item => item.data.completed)
    .map(item => levelKey(item.data.level, item.data.levelRevision))])

  const inLibrary = path === '/'
  const inLeaderboards = path === '/leaderboards'
  const inAdmin = path === '/admin'
  const inAbout = path === '/about'
  const challengeParts = path.split('/').filter(Boolean)
  const inChallenges = challengeParts[0] === 'challenges'
  const challengeOccurrence = inChallenges ? challengeParts[1] : undefined
  const seedCodeParam = new URLSearchParams(location.search).get('code') ??
    new URLSearchParams(location.search).get('sharedSeed') ?? undefined
  const challengeBoard = Boolean(inChallenges && challengeOccurrence && challengeParts.length === 3)
  const challengeGame = challengeBoard ? challengeParts[2] : undefined
  const playingNow = active && path === (active.playerPath ?? active.game.url) ? active : undefined
  const inGame = Boolean(openGame) || Boolean(playingNow)
  const inGameLeaderboards = Boolean(openGame && path.startsWith(openGame.url + '/leaderboards'))
  const leaderboardTail = openGame && path.startsWith(openGame.url + '/leaderboards')
    ? path.slice((openGame.url + '/leaderboards').length) : undefined
  let leaderboardBoardKey: string | undefined
  let leaderboardPack: { id: string; revision: number } | undefined
  if (leaderboardTail?.startsWith('/board/')) {
    try { leaderboardBoardKey = decodeURIComponent(leaderboardTail.slice('/board/'.length)) } catch { leaderboardBoardKey = undefined }
  } else if (leaderboardTail?.startsWith('/pack/')) {
    const [id, revision] = leaderboardTail.slice('/pack/'.length).split('/')
    if (id && Number.isInteger(Number(revision))) leaderboardPack = { id: decodeURIComponent(id), revision: Number(revision) }
  }
  const activeRemoval = removalNotices[0]
  const playing = playingNow
  const LegacyPlayer = playing?.game.Player
  const playingSessionId = playing?.session.id
  const reportResult = useCallback((result: GameResultSubmission) => {
    if (!playingSessionId) return
    setResultSheet(current => current?.sessionId === playingSessionId ? current : { sessionId: playingSessionId, result })
  }, [playingSessionId])
  const celebrateMilestone = useCallback((label?: string) => {
    if (!playingSessionId || prefersReducedMotion()) return Promise.resolve()
    return new Promise<void>(resolve => setMilestone({ label, resolve }))
  }, [playingSessionId])
  useEffect(() => {
    setResultSheet(undefined)
    setMilestone(undefined)
    resultPhaseRef.current = undefined
  }, [playingSessionId])
  const result = playing && resultSheet?.sessionId === playing.session.id ? resultSheet.result : undefined
  const legacyBoardKey = playing && !playing.challenge ? (() => {
    const definition = gameDefinition(playing.game.id)
    if (!definition?.leaderboard) return undefined
    const board = definition.leaderboard.board?.(playing.level as never) ?? {
      key: 'level:' + playing.level.id + ':' + playing.level.revision,
    }
    return board.key
  })() : undefined
  const serverBoard = serverBoardKey && serverBoardKey.sessionId === playing?.session.id ? serverBoardKey.key : undefined
  const playingBoardKey = playing?.challenge ? 'challenge:' + playing.challenge.slotId : serverBoard ?? legacyBoardKey
  const playingLeaderboardPath = playing?.challenge
    ? '/challenges/' + playing.challenge.occurrenceId + '/' + playing.challenge.game
    : playing && (showBetaGames || !playing.game.beta)
      ? (serverBoard ? '/games/' + playing.game.id + '/leaderboards/board/' + encodeURIComponent(serverBoard)
        : playing.game.leaderboards?.boardHref?.(playing.level))
      : undefined
  const scoring = playing?.game.scoring
  useEffect(() => {
    if (!playing || playing.challenge || playing.replay || !playing.game.leaderboards ||
        playing.game.leaderboards.boardHref || !online) return
    const sessionId = playing.session.id
    const level = playing.level
    let active = true
    void api<{ boardKey?: string }>('/games/' + encodeURIComponent(playing.game.id) + '/leaderboard-key',
      json('POST', { level }), accountId).then(response => {
      if (active && typeof response.boardKey === 'string' && response.boardKey)
        setServerBoardKey({ sessionId, key: response.boardKey })
    }).catch(() => undefined)
    return () => { active = false }
  }, [playingSessionId, playing?.game.id, playing?.level, online, accountId])
  const inPackRoutes = Boolean(openGame?.packs && path.startsWith(openGame.url + '/packs/'))
  // Gameplay is the only immersive game mode. Pack browsing and selection use
  // the app shell so their navigation matches the game menu, history, guide,
  // and leaderboards.
  const immersive = Boolean(playing)
  const inShell = !immersive
  const playPack = playing?.pack
  const playLocation = playPack && playing?.level.pack ? packStopAt(playPack, playing.level.pack.stop) : undefined
  const playTheme = playLocation?.chapter.theme ?? (playPack ? packTheme(playPack) : undefined)
  const themeGame = openGame ?? playing?.game
  const runtimeGame = Boolean(themeGame && hasCartridgeRuntime(themeGame.id))
  const surface = immersive ? (runtimeGame ? 'runtime' : 'game') : 'library'
  const navLibrary = inLibrary || Boolean(inGame && !inGameLeaderboards && !inChallenges)
  const navChallenges = inChallenges
  const navLeaderboards = inLeaderboards || inGameLeaderboards
  const app = useRef<HTMLDivElement>(null)
  const gameSurface = useRef<HTMLElement>(null)
  const viewedChapter = viewedPack && viewedChapterId
    ? viewedPack.data.chapters.find(chapter => chapter.id === viewedChapterId)
    : undefined
  const packNavigation = inPackRoutes && openGame && viewedPack
    ? (label: string, leave: () => void) => <div className="game-navigation">
      <button className="text-button back" onClick={leave}><ArrowLeft size={17} aria-hidden="true"/>
        <span className="sr-only">{t('Back')} </span>{label}</button>
    </div>
    : undefined
  const packHeading = inPackRoutes && openGame
    ? (title: string) => <GameHeading title={title}/>
    : undefined
  useLayoutEffect(() => {
    if (runtimeGame) setBrowserTheme(app.current, '--game-page')
    else setBrowserTheme(immersive ? gameSurface.current : app.current, immersive ? '--game-page' : '--surface')
  }, [reader, surface, theme, themeGame?.id, playTheme, runtimeGame])
  function leaveGame(attempt: NonNullable<typeof playing>) {
    // Navigate immediately. The pending save chain and the local refresh keep
    // running after the game surface unmounts, so Back never waits on a
    // runtime shutdown handshake or an IndexedDB flush.
    void saves.current.catch(() => undefined).then(() => refreshLocal()).catch(() => undefined)
    if (resultPhaseRef.current === 'folded') go(attempt.game.url)
    else back(attempt.parent)
  }
  const playingCartridge = playing ? hasCartridgeRuntime(playing.game.id) : false
  const playingManifest = playing && playingCartridge ? cartridgeManifest(playing.game.id) : undefined
  const playingLocales = playing && playingCartridge ? cartridgeLocales(playing.game.id) : undefined
  const playingPreferences = playing
    ? { ...prefs, ...(hasCartridgeRuntime(playing.game.id)
      ? resolveAttemptGamePlayOptions(playing.game.id, playing.game.playOptions ?? [], prefs ?? {},
        playing.session.data.playOptions)
      : (playing.session.data.playOptions ?? {})) }
    : {}
  const bestMs = playing ? Math.min(...sessions.filter(item => item.id !== playing.session.id &&
    item.data.game === playing.game.id && item.data.level === playing.level.id &&
    item.data.levelRevision === playing.level.revision && item.data.completed).map(item => item.data.elapsedMs)) : Number.POSITIVE_INFINITY
  const playedSeedCode = playing && !hasCartridgeRuntime(playing.game.id) ? seedCode(playing.game, playing.level,
    { ...prefs, ...playing.session.data.playOptions }) : undefined
  const bestScore = playing ? sessions.reduce((best, item) => {
    if (item.id === playing.session.id || item.data.game !== playing.game.id || !item.data.completed) return best
    const score = (item.data as { score?: unknown }).score
    return typeof score === 'number' && Number.isFinite(score) ? Math.max(best, score) : best
  }, 0) : 0

  return <div ref={app} className={'app' + (reader ? ' reader' : '') + (inShell ? ' app-shell' : '')} data-theme={theme} data-surface={surface}>
    {inShell && <>
      <header className="site-header"><div className="frame header-frame">
        <a className="brand" href="/" aria-label={t("Aviarium home")} onClick={event => link(event, '/')}><img src={testEnvironment ? '/aviarium-test.svg' : '/aviarium.svg'} alt=""/>
          <span>Aviarium</span>
        </a>
        <div className="header-actions">
          {!online && <span className="offline-tag" aria-label={t("Offline")}><WifiOff size={16}/><span>{t("Offline")}</span></span>}
          <div className="header-account">
            <AccountMenu account={account} open={showDialog} about={() => go('/about')}
              administration={online && account?.role === 'admin' ? () => go('/admin') : undefined}/>
          </div>
        </div>
      </div></header>
      <div className="app-rail">
        <div className="rail-brand">
          <a className="brand" href="/" aria-label={t("Aviarium home")} onClick={event => link(event, '/')}><img src={testEnvironment ? '/aviarium-test.svg' : '/aviarium.svg'} alt=""/>
            <span>Aviarium</span>
          </a>
        </div>
        <nav aria-label={t("Main navigation")} className="app-destinations">
          <a href="/" aria-current={navLibrary ? 'page' : undefined} onClick={event => link(event, '/')}><BookOpen size={21}/><span>{t("Library")}</span></a>
          {account && challengeSummary?.enabled === true && <a href="/challenges" aria-current={navChallenges ? 'page' : undefined}
            aria-label={challengeSummary?.open ? t('Challenges, {count} open', { count: challengeSummary.open }) : t('Challenges')}
            onClick={event => link(event, '/challenges')}><span className="nav-icon"><CalendarDays size={21}/>
              {Boolean(challengeSummary?.open) && <span className="nav-badge" aria-hidden="true">{challengeSummary!.open > 9 ? '9+' : challengeSummary!.open}</span>}</span>
            <span>{t('Challenges')}</span></a>}
          {account && <a href="/leaderboards" aria-current={navLeaderboards ? 'page' : undefined}
            onClick={event => link(event, '/leaderboards')}><Trophy size={21}/><span>{t("Leaderboards")}</span></a>}
        </nav>
        <div className="rail-account">
          {!online && <span className="offline-tag" aria-label={t("Offline")}><WifiOff size={16}/><span>{t("Offline")}</span></span>}
          <AccountMenu account={account} open={showDialog} about={() => go('/about')}
            administration={online && account?.role === 'admin' ? () => go('/admin') : undefined}/>
        </div>
      </div>
    </>}
    <main ref={gameSurface} className={(immersive ? 'game-frame' : inGame ? 'main-frame game-content' : 'frame main-frame') +
      (themeGame ? ' game-theme ' + themeGame.theme : '') +
      (playPack ? ` pack-palette pack-${playTheme}` : '')}>
      {notice && <div className="notice" role="alert">{knownMessage(t, notice)}<button onClick={() => setNotice('')}>{t("Dismiss")}</button></div>}
      {inLibrary && networkNotice && <p role="status" className="network-notice">{t("Sync delayed.")}{" "}{knownMessage(t, networkNotice)}</p>}
      {inLibrary && online && activate && <div className="notice">{t("An Aviarium update is ready.")}<button onClick={activate}>{t("Reload")}</button></div>}
      {!localReady ? <p role="status">{t("Loading…")}</p> : <Suspense fallback={<p role="status">{t("Loading…")}</p>}>
      {inLibrary ? <>
        {continueRow()}
        <LibraryHero packs={packs} reader={reader} showBeta={showBetaGames} open={game => go(game.url)}
          openChallenges={featureChallenges ? () => go('/challenges') : undefined}/>
        <GameCatalog
          games={visibleGames(games, showBetaGames)
            .filter(game => !reader || game.eReader).map(game => {
            const favorite = gameFavorite(game)
            return {
              ...game, description: t(game.description), href: game.url,
              theme: game.theme,
              appIcon: theme === 'dark' ? game.darkAppIcon ?? game.appIcon : game.appIcon,
              cardArt: theme === 'dark' ? game.darkCardArt ?? game.cardArt : game.cardArt,
              favorite: favorite?.active ?? false, toggleFavorite: favorite?.toggle,
              removeDownload: manageInstalls && installed.includes(game.id) ? () => perform(() => remove(game.id)) : undefined,
            }
          })} query={query} setQuery={setQuery} link={link}/>
      </>
      : inLeaderboards ? <LeaderboardCatalog games={visibleGames(games, showBetaGames)} showBetaGames={showBetaGames}
        sessions={sessions} accountId={account?.id} online={online} link={link}/>
      : playing && playingManifest && playingLocales ? <CartridgePlayer key={playing.session.id + (playing.review ? ':review' : '')}
        game={playing.game} manifest={playingManifest} locales={playingLocales}
        session={playing.session} level={playing.level} pack={playing.pack}
        preferences={playingPreferences} reader={reader} theme={theme}
        testMode={Boolean(account?.testRole)} challenge={Boolean(playing.challenge)}
        challengeRules={playing.challenge?.rules} replay={playing.replay}
        bestMs={playing.challenge ? undefined : Number.isFinite(bestMs) ? bestMs : undefined}
        bestScore={playing.challenge ? undefined : bestScore || undefined}
        initialState={playing.review || playing.persisted ? playing.session.data : undefined}
        review={playing.review}
        reportResult={playing.review ? () => undefined : reportResult}
        celebrateMilestone={playing.review ? undefined : celebrateMilestone}
        persist={playing.review ? () => Promise.resolve() : (data, presentation) => record(playing, data, presentation)}
        leave={() => leaveGame(playing)}
        newGame={async (level, options) => {
          await saves.current.catch(() => undefined)
          try { await refreshLocal() } finally {
            await open(playing.game, level, undefined, playing.pack, { playOptions: options })
          }
        }}/>
      : playing && LegacyPlayer ? <LegacyPlayer key={playing.session.id} session={playing.session} level={playing.level} pack={playing.pack}
        preferences={playingPreferences} reader={reader} seedShare={playedSeedCode ? <SeedShare code={playedSeedCode} compact={playing.game.id === 'minesweeper' || playing.game.id === 'zip'}/> : undefined}
        bestMs={playing.challenge ? undefined : Number.isFinite(bestMs) ? bestMs : undefined}
        bestScore={playing.challenge ? undefined : bestScore || undefined}
        testMode={Boolean(account?.testRole)} reportResult={playing.review ? () => undefined : reportResult} celebrateMilestone={playing.review ? undefined : celebrateMilestone} persist={playing.review ? () => Promise.resolve() : data => record(playing, data)}
        launch={playing.challenge || playing.replay ? undefined : async level => {
          await saves.current.catch(() => undefined)
          try { await refreshLocal() } finally {
            await open(playing.game, level, undefined, playing.pack, { playOptions: playing.session.data.playOptions })
          }
        }}
        sync={syncSavedProgress}
        challenge={playing.challenge ? { occurrenceId: playing.challenge.occurrenceId, slotId: playing.challenge.slotId,
          game: playing.challenge.game, attemptId: playing.challenge.attemptId, endsAt: playing.challenge.endsAt,
          rules: playing.challenge.rules } : undefined}
        replay={playing.replay}
        leaderboard={playingLeaderboardPath ? { open: () => viewLeaderboard(playingLeaderboardPath) } : undefined}
        leave={() => leaveGame(playing)}
        finish={playing.challenge || playing.replay ? undefined : () => perform(async () => {
          await saves.current.catch(() => undefined)
          try { await refreshLocal() }
          finally { await finishGame(playing) }
        })}
        reset={playing.challenge ? () => undefined : () => perform(async () => {
          await deleteAttempt(playing.head.id)
          await open(playing.game, playing.level, undefined, playing.pack, { replace: true, roadmapScrollY: playing.roadmapScrollY })
        })}/>
      : inChallenges && challengeBoard ? <ChallengeBoard occurrenceId={challengeOccurrence!} gameId={challengeGame!}
        accountId={account?.id} online={online} back={() => back('/challenges/' + challengeOccurrence)}/>
      : inChallenges ? <ChallengesPage occurrenceId={challengeOccurrence} accountId={account?.id} online={online}
        start={(day, slot) => perform(() => startChallenge(day, slot))}
        replay={replay => perform(() => playReplay(replay))}
        finished={(day, slot) => perform(() => openFinishedChallenge(day, slot))}
        openDay={occurrenceId => go('/challenges/' + occurrenceId)}
        openToday={() => go('/challenges')}
        openBoard={(occurrenceId, game) => go('/challenges/' + occurrenceId + '/' + game)}/>
      : openGame && path === openGame.url + '/seed' &&
          (openGame.seed || (hasCartridgeRuntime(openGame.id) && openGame.playSeed))
        ? (hasCartridgeRuntime(openGame.id)
          ? <CartridgeSeedScreen key={openGame.id + ':' + (seedCodeParam ?? '')}
            game={openGame} manifest={cartridgeManifest(openGame.id)!} locales={cartridgeLocales(openGame.id)}
            initialCode={seedCodeParam} preferences={prefs ?? {}} theme={theme} reader={reader}
            launch={level => open(openGame, level, undefined, undefined)}
            back={() => back(openGame.url)}/>
          : <SeedScreen key={openGame.id + ':' + (seedCodeParam ?? '')} game={openGame} initialCode={seedCodeParam}
            launch={async (level, options) => { await open(openGame, level, undefined, undefined,
              { playOptions: options?.playOptions }) }}
            back={() => back(openGame.url)}/>)
      : openGame && path === openGame.url + '/settings' && hasCartridgeRuntime(openGame.id) &&
          (openGame.playOptions?.length ?? 0) > 0
        ? <GameSettings game={openGame} preferences={prefs ?? {}} updatePreferences={changePrefs}
          back={() => back(openGame.url)}/>
      : inGameLeaderboards && openGame?.beta && !showBetaGames ? <section className="panel">
        <h1>{t('Standings unavailable.')}</h1>
        <a className="secondary" href="/leaderboards" onClick={event => link(event, '/leaderboards')}>{t('Leaderboards')}</a>
      </section>
      : openGame?.leaderboards && path === openGame.url + '/leaderboards' ? <GameLeaderboards game={openGame}
        accountId={account?.id} online={online} link={link} back={() => back(openGame.url)}/>
      : openGame?.leaderboards && leaderboardBoardKey !== undefined ? <LeaderboardBoardView game={openGame}
        boardKey={leaderboardBoardKey} accountId={account?.id} online={online}
        back={() => back(openGame.url + '/leaderboards')} play={level => perform(() => open(openGame, level))}
        openGame={() => go(openGame.url)}/>
      : openGame?.leaderboards && leaderboardPack ? <LeaderboardPackView game={openGame} packId={leaderboardPack.id}
        revision={leaderboardPack.revision} accountId={account?.id} online={online}
        back={() => back(openGame.url + '/leaderboards')} link={link}/>
      : openGame?.guide && path === openGame.url + '/how-to' ? <GameGuide game={openGame.title} menuUrl={openGame.url}
        sections={openGame.guide} cardArt={openGame.cardArt} wideArt={openGame.wideArt} intro={openGame.guideIntro}
        theme={theme} reader={reader} leave={event => backLink(event, openGame.url)}/>
      : openGame?.history && path === openGame.url + '/history' ? <GameHistory game={openGame} sessions={sessions} levels={savedLevels} packs={packs}
        leave={() => back(openGame.url)} replay={level => perform(() => open(openGame, level))} canPlay={canPlay(openGame)}/>
      : openGame?.packs && path === openGame.url + '/packs' ? <PackCatalog gameTitle={openGame.title}
        presentation={openGame.packs} packs={packs.filter(pack => pack.data.game === openGame.id && packVisible(pack))}
        completed={completed} sessions={sessions} status={packStatuses[openGame.id] ?? 'loading'}
        retry={() => setPackRetry(attempt => attempt + 1)} leave={() => back(openGame.url)} facts={packFacts}
        open={pack => go(packPath(pack))}/>
      : openGame?.packs && path.startsWith(openGame.url + '/packs/') ? viewedPack && viewedChapterId &&
          path === chapterPath(viewedPack, viewedChapterId)
        ? <PackRoadmap game={openGame.id} presentation={openGame.packs} pack={viewedPack} chapterId={viewedChapterId}
          completed={completed} sessions={sessions} canPlay={canPlay(openGame)}
          playedLevelId={roadmapReturn?.path === path ? roadmapReturn.levelId : undefined}
          returnScrollY={roadmapReturn?.path === path ? roadmapReturn.scrollY : undefined}
          accountId={accountId} online={online} syncResult={syncSavedProgress} facts={packFacts}
          navigation={packNavigation?.(t('{pack} pack', { pack: openGame.packs.title(t, viewedPack) }),
            () => back(packPath(viewedPack)))}
          header={packHeading?.(viewedChapter
            ? t('{chapter} trail', { chapter: openGame.packs.chapterTitle(t, viewedPack, viewedChapter) })
            : t('Chapters'))}
          leave={() => back(packPath(viewedPack))} play={level => perform(() => {
            const roadmapScrollY = window.scrollY
            const existing = sessions.find(item => isResumable(item) && item.data.game === openGame.id &&
              item.data.level === level.id && item.data.levelRevision === level.revision)
            return existing ? resume(existing.id, roadmapScrollY) : open(openGame, level, undefined, viewedPack, { roadmapScrollY })
          })}/>
        : viewedPack && path === packPath(viewedPack)
          ? <PackChapters presentation={openGame.packs} pack={viewedPack} completed={completed} sessions={sessions}
            navigation={packNavigation?.(t('Packs'), () => back(openGame.url))}
            header={packHeading?.(openGame.packs.title(t, viewedPack))} facts={packFacts}
            leave={() => back(openGame.url)} open={chapterId => go(chapterPath(viewedPack, chapterId))}/>
          : <section className="catalog"><button className="text-button" onClick={() => back(openGame.url)}>{t(openGame.packs.menuLabel)}</button>
            <p role={packProblem ? 'alert' : 'status'}>{(packProblem && knownMessage(t, packProblem)) || t('Loading pack…')}</p></section>
      : openGame && path === openGame.url ? (() => {
        const menuItems: GameMenuItem[] = []
        if (openGame.menu) {
          if (openGame.seed) menuItems.push({ key: 'seed', label: t('Play a seed'),
            icon: <GameMenuActionIcon action="play-seed"/>, href: openGame.url + '/seed',
            open: event => link(event, openGame.url + '/seed') })
          if (openGame.packs) menuItems.push({ key: 'packs', label: t('Packs'),
            icon: <GameMenuActionIcon action="packs"/>, href: openGame.url + '/packs',
            open: event => link(event, openGame.url + '/packs') })
          if (openGame.leaderboards && (showBetaGames || !openGame.beta)) menuItems.push({ key: 'leaderboards', label: t('Leaderboards'),
            icon: <GameMenuActionIcon action="leaderboards"/>, href: openGame.url + '/leaderboards',
            open: event => link(event, openGame.url + '/leaderboards') })
          if (openGame.history) menuItems.push({ key: 'history', label: t('History'),
            icon: <GameMenuActionIcon action="history"/>, href: openGame.url + '/history',
            open: event => link(event, openGame.url + '/history') })
          if (openGame.guide) menuItems.push({ key: 'guide', label: t('How to play'),
            icon: <GameMenuActionIcon action="how-to-play"/>, href: openGame.url + '/how-to',
            open: event => link(event, openGame.url + '/how-to') })
        } else {
          for (const action of openGame.menuActions ?? []) {
            if (action.id === 'play-seed') {
              if (!openGame.playSeed) continue
              menuItems.push({ key: 'seed', label: t(action.label), icon: <GameMenuActionIcon action="play-seed"/>,
                href: openGame.url + '/seed', open: event => link(event, openGame.url + '/seed') })
            } else if (action.id === 'packs') {
              if (!openGame.packs) continue
              menuItems.push({ key: 'packs', label: t(action.label), icon: <GameMenuActionIcon action="packs"/>,
                href: openGame.url + '/packs', open: event => link(event, openGame.url + '/packs') })
            } else if (action.id === 'leaderboards') {
              if (!openGame.leaderboards || (!showBetaGames && openGame.beta)) continue
              menuItems.push({ key: 'leaderboards', label: t(action.label), icon: <GameMenuActionIcon action="leaderboards"/>,
                href: openGame.url + '/leaderboards', open: event => link(event, openGame.url + '/leaderboards') })
            } else if (action.id === 'history') {
              if (!openGame.history) continue
              menuItems.push({ key: 'history', label: t(action.label), icon: <GameMenuActionIcon action="history"/>,
                href: openGame.url + '/history', open: event => link(event, openGame.url + '/history') })
            } else if (action.id === 'how-to-play') {
              if (!openGame.guide) continue
              menuItems.push({ key: 'guide', label: t(action.label), icon: <GameMenuActionIcon action="how-to-play"/>,
                href: openGame.url + '/how-to', open: event => link(event, openGame.url + '/how-to') })
            }
          }
          if (hasCartridgeRuntime(openGame.id) && (openGame.playOptions?.length ?? 0) > 0) {
            menuItems.push({ key: 'settings', label: t('Game settings'), icon: <GameMenuActionIcon action="settings"/>,
              href: openGame.url + '/settings', open: event => link(event, openGame.url + '/settings') })
          }
        }
        const menuManifest = !openGame.menu ? cartridgeManifest(openGame.id) : undefined
        const quickPlay = !openGame.menu && openGame.menuActions?.some(action => action.id === 'quick-play')
        const menuPreferences = { ...prefs, [showBetaGamesKey]: showBetaGames }
        return <GameMenu title={openGame.title} gameId={openGame.id} mascot={openGame.mascot} beta={openGame.beta}
          favorite={gameFavorite(openGame)} leave={() => back('/')}>
          {continueRow(openGame.id)}
          {!canPlay(openGame) && <p className="notice">{t(openGame.connectMessage, { game: knownMessage(t, openGame.title) })}</p>}
          {openGame.menu?.({ canPlay: canPlay(openGame), online, profile,
            preferences: menuPreferences, updatePreferences: changePrefs,
            params: new URLSearchParams(location.search),
            launch: async (level, launchOptions) => { await open(openGame, level, undefined, undefined,
              { playOptions: launchOptions?.playOptions }) }, perform })}
          {quickPlay && menuManifest && <GameQuickPlay game={openGame} manifest={menuManifest}
            locales={cartridgeLocales(openGame.id)} profile={profile} canPlay={canPlay(openGame)}
            preferences={menuPreferences}
            launch={level => open(openGame, level, undefined, undefined)} theme={theme} reader={reader}/>}
          {!openGame.menu && !quickPlay && openGame.packs && <PacksPrimary gameTitle={openGame.title}
            packs={packs.filter(pack => pack.data.game === openGame.id && packVisible(pack))}
            status={packStatuses[openGame.id] ?? 'loading'} retry={() => setPackRetry(attempt => attempt + 1)}
            open={() => go(openGame.url + '/packs')}/>}
          <GameMenuLinks items={menuItems} label={t('{game} menu', { game: openGame.title })}/>
        </GameMenu>
      })()
      : inAbout ? <section className="panel about-page" aria-labelledby="about-heading">
        <h1 id="about-heading">{t("About Aviarium")}</h1>
        <p>{t('Version {version}', { version: import.meta.env.VITE_AVIARIUM_VERSION })}</p>
        <p>{t('Aviarium is a self-hosted puzzle library. Start with Sudoku, play the same published puzzles as everyone else, and pick up where you left off. You can download games to play offline.')}</p>
        <p>{t('2048 is based on the original game by Gabriele Cirulli, released under the MIT license.')} <a href="https://github.com/gabrielecirulli/2048">{t('Original 2048')}</a></p>
        <a className="secondary" href="https://github.com/Trustadz/aviarium">{t("Aviarium on GitHub")}</a>
      </section>
      : inAdmin && online && account?.role === 'admin' ? <Admin key={account.id} account={account}/>
      : <section className="panel"><h1>{t("Access required")}</h1><p>{t("Sign in with an authorized account.")}</p><button className="secondary" onClick={() => go('/')}>{t("Return to library")}</button></section>}
      </Suspense>}
    </main>
    {activeRemoval && <LeaderboardNotice notice={activeRemoval} onAcknowledge={acknowledgeRemoval}/>}
    {dialog && <div className="settings-overlay" onClick={() => showDialog(undefined)}>
      <section className={'settings-panel' + (dialog === 'game' && openGame ? ' game-theme ' + openGame.theme +
        (playPack ? ` pack-palette pack-${playTheme}` : '') : '')}
        role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={event => event.stopPropagation()}>
        <div className="section-heading"><h2 id="settings-title">
          {dialog === 'display' ? t('Device settings') : t(account ? 'Account settings' : 'Player settings')}
        </h2><button autoFocus className="secondary" onClick={() => showDialog(undefined)}>{t("Close")}</button></div>
        {dialog === 'display' && <>
          <label className="setting-row">{t("Theme")}<BrandSelect value={preference}
            onChange={event => onThemeChange(themePreference(event.target.value))}>
            <option value="auto">{t("Auto")}</option><option value="light">{t("Light")}</option><option value="dark">{t("Dark")}</option>
          </BrandSelect></label>
          <label className="setting-row">{t("E-reader mode")}<input type="checkbox" checked={reader} onChange={event => {
            localStorage.setItem('aviarium:reader', event.target.checked ? 'on' : 'off'); setReader(event.target.checked)
          }}/></label>
          <label className="setting-row">{t("Manage installs")}<input type="checkbox" checked={manageInstalls} onChange={event => {
            const enabled = event.target.checked
            localStorage.setItem('aviarium:manage-installs', enabled ? 'on' : 'off')
            setManageInstalls(enabled)
          }}/></label>
          <p className="muted">{t("These settings apply to this device.")}</p>
          {account?.testRole && <>
            <h3>{t("Test environment")}</h3>
            <label className="setting-row">{t("Test user role")}<BrandSelect value={account.testRole} disabled={!online || changingRole}
              onChange={event => changeTestRole(event.target.value as TestRole)}>
              <option value="user">{t("User")}</option><option value="admin">{t("Admin")}</option>
            </BrandSelect></label>
            <h3>{t("Preview puzzle celebration")}</h3>
            <div className="celebration-test-grid">
              <button type="button" className="secondary" onClick={() => setCelebrationPreview('budgies')}>{t("Budgies")}</button>
              <button type="button" className="secondary" onClick={() => setCelebrationPreview('cockatiel')}>{t("Cockatiel Landing")}</button>
            </div>
          </>}
        </>}
        {dialog === 'account' && <>
          <LanguageSelector/>
          {languageError && <p role="status" className="error">{knownMessage(t, languageError)}</p>}
          <label className="setting-row">
            <span>{t('Show beta games')}</span>
            <input className="switch-control" type="checkbox" role="switch" checked={showBetaGames}
              aria-describedby="beta-games-help"
              onChange={event => changePrefs({ [showBetaGamesKey]: event.target.checked })}/>
          </label>
          <p id="beta-games-help" className="settings-explainer">
            {t('Beta games are not fully tested and may change.')}
          </p>
        </>}
        {dialog === 'account' && account && <>
          <ProfileForm account={account} online={online} refresh={refreshSession}/>
          {!account.testRole && (online ? <div className="button-bar settings-actions">
            <a className="primary" href="/api/auth/login?switch=1" onClick={event => {
              event.preventDefault()
              perform(async () => {
                await saves.current
                await sync(profile, mutationExtras).catch(() => undefined)
                location.assign('/api/auth/login?switch=1')
              })
            }}><Users size={17}/>{" "}{t("Switch account")}</a>
            <button className="secondary" onClick={() => perform(async () => {
              await saves.current
              await sync(profile, mutationExtras).catch(() => undefined)
              await api('/auth/logout', { method: 'POST' }, account.id)
              go('/')
              signOut()
            })}><LogOut size={16}/>{" "}{t("Sign out")}</button>
          </div> : <p>{t("Reconnect to switch accounts or sign out.")}</p>)}
          <AppleInstallHelp/>
        </>}
      </section>
    </div>}
    {celebrationPreview && <CelebrationPreview reader={reader} variant={celebrationPreview}
      onClose={() => setCelebrationPreview(undefined)}/>}
    {playing && result && scoring && <ResultSheet key={playing.session.id} result={result} scoring={scoring}
      reader={reader} theme={playing.game.theme}
      onPhaseChange={phase => { resultPhaseRef.current = phase }}
      context={playing.challenge ? 'challenge' : playing.replay ? 'replay' : playing.pack ? 'pack' : 'quick'}
      handlers={{
        onNewGame: result.newGame,
        onToPack: playing.pack ? async () => {
          await saves.current.catch(() => undefined)
          await refreshLocal().catch(() => undefined)
          await finishGame(playing)
        } : undefined,
        onShowChallenges: playing.challenge ? async () => {
          await saves.current.catch(() => undefined)
          await sync(profile, mutationExtras).catch(() => undefined)
          await refreshLocal().catch(() => undefined)
          go('/challenges')
        } : undefined,
        onBackToMenu: async () => {
          await saves.current.catch(() => undefined)
          await refreshLocal().catch(() => undefined)
          go(playing.game.url)
        },
        onLeaderboard: result.ranked && !playing.replay && playingLeaderboardPath
          ? () => viewLeaderboard(playingLeaderboardPath)
          : undefined,
      }}
      leaderboard={result.ranked && !playing.replay && playingLeaderboardPath && playingBoardKey
        ? <ResultLeaderboard game={playing.game.id} board={playingBoardKey} value={result.primary}
          unit={scoring.format === 'time' ? 'ms' : 'score'}
          direction={scoring.lowerIsBetter ? 'lower' : 'higher'}
          challengeType={playing.challenge ? 'daily' : undefined}
          accountId={accountId} online={online} syncResult={syncSavedProgress}/>
        : undefined}/>
    }
    {milestone && <MilestoneCelebration reader={reader} label={milestone.label} onFinished={() => {
      const finished = milestone.resolve
      setMilestone(undefined)
      finished()
    }}/>}
  </div>
}


async function legacyAttempt(game: WebGame, level: GameLevel, pack?: PackRevision, playOptions?: PlayOptions) {
  if (!game.createAttempt) throw new Error('This game is not available in this version.')
  return game.createAttempt(level, pack, playOptions)
}

function placeholderAttempt(gameId: string, level: GameLevel, playOptions?: PlayOptions): GameAttempt {
  return {
    game: gameId, level: level.id, levelRevision: level.revision, ruleset: level.ruleset, format: 1,
    elapsedMs: 0, completed: false, ...(playOptions ? { playOptions } : {}),
  } as GameAttempt
}

function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

createRoot(document.getElementById('root')!).render(<Application/>)
