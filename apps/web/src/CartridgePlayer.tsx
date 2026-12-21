import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, Pause, Play, RotateCcw, Share2, WandSparkles } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { CartridgeLocaleResources, CartridgeManifest } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { GameResultSubmission } from '../../../packages/game-sdk/src/game.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { PackRevision } from '../../../packages/game-sdk/src/packs.js'
import type { GameAttempt, PlayOptions } from '../../../packages/game-sdk/src/progress.js'
import type { PresentationFacts } from '../../../packages/game-sdk/src/presentation.js'
import type { RuntimeControlAvailability, RuntimeSharePayload } from '../../../packages/cartridge-runtime/src/index.js'
import { useT } from './i18n.js'
import { usePlatformLabels } from './platform-labels.js'
import type { WebGame } from './game-web.js'
import type { LocalSession, ProfilePreferences } from './storage.js'
import { CartridgeHost, cartridgeNonce } from './cartridge-host.js'
import '../../../packages/cartridge-design-system/src/design-system.css'
import './cartridge-player.css'

export interface CartridgePlayerProps {
  game: WebGame
  manifest: CartridgeManifest
  locales: CartridgeLocaleResources
  session: LocalSession
  level: GameLevel
  pack?: PackRevision
  preferences: ProfilePreferences
  reader: boolean
  theme: 'light' | 'dark'
  testMode?: boolean
  challenge?: boolean
  replay?: { label: string; backLabel?: string }
  bestMs?: number
  bestScore?: number
  initialState?: GameAttempt
  review?: boolean
  reportResult: (result: GameResultSubmission) => void
  celebrateMilestone?: (label?: string) => Promise<void>
  persist: (data: GameAttempt, presentation?: PresentationFacts) => Promise<void>
  leave: () => void
  newGame: (level: GameLevel, playOptions?: PlayOptions) => Promise<void> | void
}

type RuntimeStatus = { controls: RuntimeControlAvailability; completed: boolean }

export function CartridgePlayer(props: CartridgePlayerProps) {
  const { game, manifest, locales, session, level, pack, preferences, reader, theme, testMode, challenge, replay,
    bestMs, bestScore, initialState, review, reportResult, celebrateMilestone, persist, leave, newGame } = props
  const t = useT()
  const { locale } = useIntl()
  const mode = review ? 'review' : 'gameplay'
  const stageRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<CartridgeHost | undefined>(undefined)
  const callbacksRef = useRef<{
    reportResult: CartridgePlayerProps['reportResult']
    celebrateMilestone?: CartridgePlayerProps['celebrateMilestone']
    persist: CartridgePlayerProps['persist']
    leave: CartridgePlayerProps['leave']
    newGame: CartridgePlayerProps['newGame']
  }>({ reportResult, celebrateMilestone, persist, leave, newGame })
  callbacksRef.current = { reportResult, celebrateMilestone, persist, leave, newGame }

  const [loading, setLoading] = useState(true)
  const [ready, setReady] = useState(false)
  const [fatal, setFatal] = useState(false)
  const [notice, setNotice] = useState<string>()
  const [status, setStatus] = useState<RuntimeStatus>()
  const [capabilities, setCapabilities] = useState(manifest.capabilities.optional)
  const [paused, setPaused] = useState(false)
  const [overlay, setOverlay] = useState<'reset' | 'share'>()
  const [overlayPaused, setOverlayPaused] = useState(false)
  const [share, setShare] = useState<RuntimeSharePayload>()
  const [shareCopied, setShareCopied] = useState(false)
  const [shuttingDown, setShuttingDown] = useState(false)

  const pausedRef = useRef(paused)
  const completedRef = useRef(status?.completed ?? false)
  const readyRef = useRef(ready)
  const overlayRef = useRef(overlay)
  const overlayPausedRef = useRef(overlayPaused)
  const shuttingDownRef = useRef(shuttingDown)
  pausedRef.current = paused
  completedRef.current = status?.completed ?? false
  readyRef.current = ready
  overlayRef.current = overlay
  overlayPausedRef.current = overlayPaused
  shuttingDownRef.current = shuttingDown

  const platformLabels = usePlatformLabels()
  const runtimePreferences = useMemo(() => Object.fromEntries(Object.entries(preferences)
    .filter(([, value]) => value !== undefined)) as Record<string, string | number | boolean | null>, [preferences])
  const reducedMotion = typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const actionsRef = useRef<{
    controlRequest: (action: 'back' | 'reset' | 'pause' | 'resume' | 'share' | 'newGame') => void
    leave: () => void
  } | undefined>(undefined)

  function pauseGame() {
    if (!hostRef.current || mode !== 'gameplay' || completedRef.current || pausedRef.current) return
    if (hostRef.current.sendCommand('pause')) setPaused(true)
  }

  function resumeGame() {
    if (!hostRef.current || !pausedRef.current) return
    if (hostRef.current.sendCommand('resume')) {
      setPaused(false)
      setOverlayPaused(false)
      hostRef.current.focus()
    }
  }

  function openReset() {
    if (!hostRef.current || mode !== 'gameplay' || completedRef.current || overlayRef.current) return
    if (!pausedRef.current) {
      if (!hostRef.current.sendCommand('pause')) return
      setPaused(true)
      setOverlayPaused(true)
    }
    setOverlay('reset')
  }

  function cancelReset() {
    setOverlay(undefined)
    if (overlayPausedRef.current && hostRef.current?.sendCommand('resume')) {
      setPaused(false)
      hostRef.current.focus()
    }
    setOverlayPaused(false)
  }

  function confirmReset() {
    setOverlay(undefined)
    const host = hostRef.current
    if (!host) return
    host.sendCommand('resume')
    setPaused(false)
    host.sendCommand('reset')
    setOverlayPaused(false)
    host.focus()
  }

  function openShare() {
    const host = hostRef.current
    if (!host || overlayRef.current) return
    let pausedHere = false
    if (!pausedRef.current) {
      if (!host.sendCommand('pause')) return
      setPaused(true)
      setOverlayPaused(true)
      pausedHere = true
    }
    if (!host.sendCommand('requestShare')) {
      if (pausedHere) {
        host.sendCommand('resume')
        setPaused(false)
        setOverlayPaused(false)
      }
      setNotice(t('The game could not complete that action.'))
    }
  }

  function closeShare() {
    setOverlay(undefined)
    setShare(undefined)
    setShareCopied(false)
    if (overlayPausedRef.current && hostRef.current?.sendCommand('resume')) {
      setPaused(false)
      hostRef.current.focus()
    }
    setOverlayPaused(false)
  }

  function leavePlayer() {
    if (shuttingDownRef.current) return
    shuttingDownRef.current = true
    setShuttingDown(true)
    // Leave immediately. Asking the runtime to checkpoint is best-effort; a
    // slow or stuck runtime must never trap the player behind the Back
    // button. Per-move checkpoints are already owned by the platform.
    if (hostRef.current) {
      if (mode === 'gameplay' && readyRef.current && !completedRef.current) {
        void hostRef.current.shutdown(250)
      } else {
        hostRef.current.sendCommand('shutdown')
      }
    }
    leave()
  }

  function controlRequest(action: 'back' | 'reset' | 'pause' | 'resume' | 'share' | 'newGame') {
    switch (action) {
      case 'back': void leavePlayer(); break
      case 'reset': openReset(); break
      case 'pause': pauseGame(); break
      case 'resume': resumeGame(); break
      case 'share': openShare(); break
      case 'newGame': void hostRef.current?.requestNewGame(); break
    }
  }

  actionsRef.current = { controlRequest, leave: () => { void leavePlayer() } }

  useEffect(() => {
    const container = stageRef.current
    if (!container) return
    let cancelled = false
    setLoading(true)
    setReady(false)
    setFatal(false)
    setStatus(undefined)
    setPaused(false)
    setOverlay(undefined)
    setShare(undefined)
    setCapabilities(manifest.capabilities.optional)
    const host = new CartridgeHost({
      gameId: game.id, instanceId: crypto.randomUUID(), attemptId: session.id, mode,
      manifest, locales, locale, platformLabels,
      level, pack, initialState,
      preferences: runtimePreferences, playOptions: session.data.playOptions ?? {},
      reader, reducedMotion, themeMode: theme, testMode: Boolean(testMode),
      allowNewGame: mode === 'gameplay' && !challenge && !replay,
      challenge: Boolean(challenge), replay: Boolean(replay), bestMs, bestScore,
      nonce: cartridgeNonce(), container,
      onReady: readyMessage => {
        if (cancelled) return
        setCapabilities(readyMessage.capabilities)
        setReady(true)
        setLoading(false)
      },
      onStatus: next => { if (!cancelled) setStatus(next) },
      onCheckpoint: async checkpoint => {
        await callbacksRef.current.persist(checkpoint.data as GameAttempt, checkpoint.presentation)
      },
      onResult: result => {
        if (cancelled) return
        callbacksRef.current.reportResult({
          ...(result.title ? { title: result.title } : {}),
          primary: result.primary,
          ...(result.metrics ? { metrics: result.metrics } : {}),
          celebrate: result.celebrate,
          ranked: result.ranked,
          ...(result.newGame && mode === 'gameplay'
            ? { newGame: () => hostRef.current?.requestNewGame() ?? Promise.resolve() } : {}),
        })
      },
      onMilestone: async label => {
        await callbacksRef.current.celebrateMilestone?.(label)
      },
      onShare: payload => {
        if (cancelled) return
        setShare(payload)
        setShareCopied(false)
        setOverlay('share')
      },
      onPrepared: () => undefined,
      onControlRequest: action => { actionsRef.current?.controlRequest(action) },
      onNewGame: async (nextLevel, playOptions) => {
        await callbacksRef.current.newGame(nextLevel as GameLevel, playOptions as PlayOptions | undefined)
      },
      onError: error => {
        if (cancelled) return
        if (error.fatal) {
          setFatal(true)
          setLoading(false)
          return
        }
        if (error.code === 'share_unavailable' && overlayPausedRef.current && !overlayRef.current) {
          if (hostRef.current?.sendCommand('resume')) {
            setPaused(false)
            setOverlayPaused(false)
            hostRef.current.focus()
          }
        }
        setNotice(error.code === 'checkpoint_failed'
          ? t('The game could not save your progress.') : t('The game could not complete that action.'))
      },
      onClosed: () => {
        if (!cancelled && !shuttingDownRef.current) setFatal(true)
      },
    })
    hostRef.current = host
    void host.start().then(
      () => { if (!cancelled) setLoading(false) },
      () => { if (!cancelled) { setLoading(false); setFatal(true) } },
    )
    return () => {
      cancelled = true
      hostRef.current = undefined
      host.destroy()
    }
    // The host lives for one attempt, level revision and localized shell. Theme,
    // reader and preference changes are sent as settings without restarting it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id, level.id, level.revision, locale, mode])

  const settingsKey = JSON.stringify({ preferences: runtimePreferences, reader, theme, locale })
  const settingsRef = useRef(settingsKey)
  useEffect(() => {
    if (settingsRef.current === settingsKey) return
    settingsRef.current = settingsKey
    hostRef.current?.setSettings({ preferences: runtimePreferences, reader, reducedMotion, themeMode: theme, locale })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsKey])

  useEffect(() => {
    const visibility = () => {
      if (!document.hidden || mode !== 'gameplay' || pausedRef.current || completedRef.current) return
      if (hostRef.current?.sendCommand('pause')) setPaused(true)
    }
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [mode])

  useEffect(() => {
    if (!overlay) return
    const frame = window.requestAnimationFrame(() => dialogRef.current?.focus())
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      if (overlay === 'reset') cancelReset()
      else closeShare()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('keydown', closeOnEscape)
    }
    // The dialog actions use the current render's overlay state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlay])

  async function copyShare() {
    if (!share) return
    try {
      await navigator.clipboard.writeText(share.code)
      setShareCopied(true)
    } catch {
      window.prompt(t('Copy code'), share.code)
    }
  }

  async function nativeShare() {
    if (!share || typeof navigator.share !== 'function') return
    try {
      await navigator.share({ text: share.code })
      closeShare()
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) await copyShare()
    }
  }

  const palette = manifest.theme.palette[theme]
  const style = {
    '--surface': palette.surface, '--text': palette.text, '--muted': palette.muted,
    '--accent': palette.accent, '--accent-strong': palette.accentStrong,
    '--button-text': palette.buttonText, '--tint': palette.tint, '--border': palette.border,
    '--game-page': palette.surface,
    ...(palette.errorBackground ? { '--error-background': palette.errorBackground } : {}),
    ...(palette.errorText ? { '--error-text': palette.errorText } : {}),
    ...(palette.feedback ? { '--feedback': palette.feedback } : {}),
  } as CSSProperties
  const controls = status?.controls
  const completed = status?.completed ?? false
  const hidden = paused || overlay !== undefined
  const backLabel = replay?.backLabel ?? t(challenge ? 'Back to challenges' : 'Back')
  const showAutoSolve = Boolean(testMode) && mode === 'gameplay'
  const showReset = mode === 'gameplay' && capabilities.reset
  const showShare = capabilities.seedSharing
  const showPause = mode === 'gameplay'

  return <section className={'cartridge-player' + (reader ? ' reader' : '')} style={style} data-theme={theme}
    aria-label={game.title}>
    <div className="cartridge-topbar cds" inert={overlay !== undefined || undefined}>
      <button type="button" className="cds-button cds-button--quiet cartridge-topbar-back"
        onClick={() => { void leavePlayer() }}>
        <ArrowLeft size={17} aria-hidden="true"/><span>{backLabel}</span>
      </button>
      <div className="cartridge-topbar-actions">
        {showAutoSolve && <button type="button" className="cds-button cds-button--stacked" disabled={!ready || completed || paused || !controls?.autoSolve}
          onClick={() => { hostRef.current?.sendCommand('testComplete') }}>
          <WandSparkles size={17} aria-hidden="true"/><span className="cds-button-label">{t('Auto solve')}</span>
        </button>}
        {showReset && <button type="button" className="cds-button cds-button--stacked" disabled={!ready || completed || paused || !controls?.reset}
          onClick={openReset}>
          <RotateCcw size={17} aria-hidden="true"/><span className="cds-button-label">{t('Reset')}</span>
        </button>}
        {showShare && <button type="button" className="cds-button cds-button--stacked" disabled={!ready || !controls?.share}
          onClick={openShare}>
          <Share2 size={17} aria-hidden="true"/><span className="cds-button-label">{t('Share')}</span>
        </button>}
        {showPause && <button type="button" className="cds-button cds-button--stacked"
          aria-label={paused ? t('Resume') : t('Pause')} disabled={!ready || completed || !controls?.pauseResume}
          onClick={() => { if (paused) resumeGame(); else pauseGame() }}>
          {paused ? <Play size={17} aria-hidden="true"/> : <Pause size={17} aria-hidden="true"/>}
          <span className="cds-button-label">{paused ? t('Resume') : t('Pause')}</span>
        </button>}
      </div>
    </div>
    {notice && <p className="cartridge-notice" role="alert">{notice}
      <button type="button" className="text-button" onClick={() => setNotice(undefined)}>{t('Close')}</button></p>}
    <div className="cartridge-stage">
      <div ref={stageRef} className="cartridge-frame-host" data-hidden={hidden ? 'true' : 'false'}
        inert={hidden || undefined} aria-hidden={hidden || undefined}/>
      {fatal && <div className="cartridge-handoff">
        <div role="alert"><p>{t('This game is not available in this version.')}</p>
          <button type="button" className="cds-button" onClick={() => { void leavePlayer() }}>{t('Back')}</button></div>
      </div>}
      {loading && !fatal && <div className="cartridge-handoff"><p role="status">{t('Loading…')}</p></div>}
      {!loading && !fatal && paused && !overlay && mode === 'gameplay' && <div className="cartridge-pause"
        role="dialog" aria-modal="true" aria-labelledby="cartridge-pause-title">
        <div className="cartridge-pause-card">
          <h2 id="cartridge-pause-title">{t('Game paused')}</h2>
          <button type="button" className="cds-button cds-button--primary" autoFocus onClick={resumeGame}>
            <Play size={17} aria-hidden="true"/><span>{t('Resume game')}</span>
          </button>
        </div>
      </div>}
      {overlay === 'reset' && <div className="cartridge-dialog" role="dialog" aria-modal="true"
        aria-labelledby="cartridge-reset-title">
        <div className="cartridge-dialog-card" ref={dialogRef} tabIndex={-1}>
          <h2 id="cartridge-reset-title">{t('Reset')}</h2>
          <div className="cartridge-dialog-actions">
            <button type="button" className="cds-button" onClick={cancelReset}>{t('Cancel')}</button>
            <button type="button" className="cds-button cds-button--primary" onClick={confirmReset}>{t('Reset')}</button>
          </div>
        </div>
      </div>}
      {overlay === 'share' && share && <div className="cartridge-dialog" role="dialog" aria-modal="true"
        aria-labelledby="cartridge-share-title">
        <div className="cartridge-dialog-card" ref={dialogRef} tabIndex={-1}>
          <h2 id="cartridge-share-title">{t('Share seed')}</h2>
          <p className="cartridge-share-code">{share.code}</p>
          <div className="cartridge-dialog-actions">
            <button type="button" className="cds-button" onClick={closeShare}>{t('Close')}</button>
            <button type="button" className="cds-button" onClick={() => { void copyShare() }}>
              {shareCopied ? t('Copied') : t('Copy code')}
            </button>
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' &&
              <button type="button" className="cds-button cds-button--primary" onClick={() => { void nativeShare() }}>
                {t('Share')}
              </button>}
          </div>
        </div>
      </div>}
    </div>
  </section>
}
