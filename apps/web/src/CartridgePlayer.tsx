import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, Pause, Play, RotateCcw, Share2, WandSparkles } from 'lucide-react'
import { useIntl } from 'react-intl'
import type { CartridgeLocaleResources, CartridgeManifest } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { GameResultSubmission } from '../../../packages/game-sdk/src/game.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { PackRevision } from '../../../packages/game-sdk/src/packs.js'
import type { GameAttempt, PlayOptions } from '../../../packages/game-sdk/src/progress.js'
import type { PresentationFacts } from '../../../packages/game-sdk/src/presentation.js'
import type {
  RuntimeControlAvailability, RuntimeHint, RuntimeHintAction, RuntimeSharePayload,
} from '../../../packages/cartridge-runtime/src/index.js'
import { knownMessage, useT } from './i18n.js'
import { usePlatformLabels } from './platform-labels.js'
import type { Game } from './game.js'
import type { LocalSession, ProfilePreferences } from './storage.js'
import { CartridgeHost, cartridgeNonce } from './cartridge-host.js'
import { PlatformHintPanel } from './PlatformHintPanel.js'
import { PlatformModal } from './PlatformModal.js'
import { runtimePreferences as selectRuntimePreferences } from './cartridge-preparation.js'
import { restrictGamePreferences } from './game-settings.js'
import '../../../packages/cartridge-design-system/src/design-system.css'
import './cartridge-player.css'
import './platform-hint.css'
import './platform-modal.css'

export interface CartridgePlayerProps {
  game: Game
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
  challengeRules?: Record<string, string | number | boolean | null>
  replay?: { label: string; backLabel?: string }
  personalBest?: number
  initialState?: GameAttempt
  review?: boolean
  reportResult: (result: GameResultSubmission) => void
  celebrateMilestone?: (label?: string) => Promise<void>
  persist: (data: GameAttempt, presentation?: PresentationFacts, cartridgeVersion?: number) => Promise<void>
  leave: () => void | Promise<void>
  newGame: (level: GameLevel, playOptions?: PlayOptions) => Promise<void> | void
}

type RuntimeStatus = { controls: RuntimeControlAvailability; completed: boolean }

export function CartridgePlayer(props: CartridgePlayerProps) {
  const { game, manifest, locales, session, level, pack, preferences, reader, theme, testMode, challenge, challengeRules,
    replay, personalBest, initialState, review, reportResult, celebrateMilestone, persist, leave, newGame } = props
  const t = useT()
  const { locale } = useIntl()
  const mode = review ? 'review' : 'gameplay'
  const playerRef = useRef<HTMLElement>(null)
  const topbarRef = useRef<HTMLDivElement>(null)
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
  const [hint, setHint] = useState<RuntimeHint>()
  const [hintLayout, setHintLayout] = useState<{ top: number; height: number }>()
  const [shuttingDown, setShuttingDown] = useState(false)

  const pausedRef = useRef(paused)
  const completedRef = useRef(status?.completed ?? false)
  const readyRef = useRef(ready)
  const packageVersionRef = useRef<number | undefined>(undefined)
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
  const runtimePreferenceKeys = useMemo(() => [
    ...(game.preferenceKeys ?? []), ...(game.playOptions ?? []).map(option => option.key),
  ], [game.preferenceKeys, game.playOptions])
  const runtimePreferences = useMemo(() => selectRuntimePreferences({
    ...restrictGamePreferences(preferences, runtimePreferenceKeys),
    ...(challengeRules ?? {}),
  }), [runtimePreferenceKeys, preferences, challengeRules])
  const reducedMotion = typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const actionsRef = useRef<{
    controlRequest: (action: 'back' | 'reset' | 'pause' | 'resume' | 'share' | 'newGame') => void
    leave: () => void | Promise<void>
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

  function focusHostAfterOverlay() {
    window.requestAnimationFrame(() => hostRef.current?.focus())
  }

  function cancelReset() {
    setOverlay(undefined)
    if (overlayPausedRef.current && hostRef.current?.sendCommand('resume')) {
      setPaused(false)
      focusHostAfterOverlay()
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
    focusHostAfterOverlay()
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
      focusHostAfterOverlay()
    }
    setOverlayPaused(false)
  }

  async function leavePlayer() {
    if (shuttingDownRef.current) return
    shuttingDownRef.current = true
    setShuttingDown(true)
    if (hostRef.current) {
      if (mode === 'gameplay' && readyRef.current && !completedRef.current) {
        // Give the runtime a bounded chance to flush its final checkpoint. The
        // platform waits for the resulting local write before navigating.
        await hostRef.current.shutdown(1000)
      } else {
        hostRef.current.sendCommand('shutdown')
      }
    }
    await leave()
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
    setHint(undefined)
    setHintLayout(undefined)
    setCapabilities(manifest.capabilities.optional)
    const host = new CartridgeHost({
      gameId: game.id, instanceId: crypto.randomUUID(), attemptId: session.id, mode,
      manifest, locales, locale, platformLabels,
      level, pack, initialState,
      preferences: runtimePreferences, playOptions: session.data.playOptions ?? {},
      reader, reducedMotion, themeMode: theme, testMode: Boolean(testMode),
      allowNewGame: mode === 'gameplay' && !challenge && !replay,
      challenge: Boolean(challenge), replay: Boolean(replay), personalBest,
      nonce: cartridgeNonce(), container,
      onReady: readyMessage => {
        if (cancelled) return
        packageVersionRef.current = readyMessage.packageVersion
        setCapabilities(manifest.capabilities.optional)
        setReady(true)
        setLoading(false)
      },
      onStatus: next => { if (!cancelled) setStatus(next) },
      onHint: nextHint => { if (!cancelled) setHint(nextHint) },
      onCheckpoint: async checkpoint => {
        await callbacksRef.current.persist(checkpoint.data as GameAttempt, checkpoint.presentation,
          packageVersionRef.current)
      },
      onResult: result => {
        if (cancelled) return
        callbacksRef.current.reportResult({
          ...(result.title ? { title: result.title } : {}),
          primary: result.primary,
          ...(result.metrics ? { metrics: result.metrics } : {}),
          celebrate: result.celebrate,
          ranked: result.ranked,
          ...(result.newGame && mode === 'gameplay' && !challenge && !replay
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
          setHint(undefined)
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
        if (cancelled) return
        setHint(undefined)
        if (!shuttingDownRef.current) setFatal(true)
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
  const openHint = hint?.open ? hint : undefined
  const hintPanelVisible = Boolean(openHint) && !paused && overlay === undefined && !loading && !fatal && ready && !completed
  const hintPlayAreaTop = openHint?.playAreaTop
  const backLabel = t('Back')
  useLayoutEffect(() => {
    if (!hintPanelVisible || hintPlayAreaTop === undefined) {
      setHintLayout(undefined)
      return
    }
    const measure = () => {
      const player = playerRef.current
      const topbar = topbarRef.current
      const stage = stageRef.current
      const iframe = stage?.querySelector<HTMLIFrameElement>('iframe.cartridge-frame')
      if (!player || !topbar || !iframe) return
      const playerRect = player.getBoundingClientRect()
      const topbarRect = topbar.getBoundingClientRect()
      const iframeRect = iframe.getBoundingClientRect()
      const top = Math.max(0, topbarRect.top - playerRect.top)
      // The runtime reports where playable content starts in its own viewport.
      // Aviarium owns the top bar/header space above it and keeps an 8px gap.
      const bottom = iframeRect.top - playerRect.top + hintPlayAreaTop - 8
      const height = Math.max(0, bottom - top)
      setHintLayout(current => current && Math.abs(current.top - top) < 0.5 && Math.abs(current.height - height) < 0.5
        ? current : { top, height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    for (const element of [playerRef.current, topbarRef.current, stageRef.current,
      stageRef.current?.querySelector('iframe.cartridge-frame')]) {
      if (element) observer.observe(element)
    }
    window.addEventListener('resize', measure)
    window.visualViewport?.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      window.visualViewport?.removeEventListener('resize', measure)
    }
  }, [hintPanelVisible, hintPlayAreaTop])

  const showAutoSolve = Boolean(testMode) && mode === 'gameplay'
  const showReset = mode === 'gameplay' && capabilities.reset
  const showShare = capabilities.seedSharing
  const showPause = mode === 'gameplay'

  return <section ref={playerRef} className={'cartridge-player' + (reader ? ' reader' : '')} style={style} data-theme={theme}
    data-hint-open={hintPanelVisible || undefined} aria-label={knownMessage(t, game.title, game.id)}>
    <div ref={topbarRef} className="cartridge-topbar cds"
      inert={overlay !== undefined || hintPanelVisible || undefined}
      aria-hidden={hintPanelVisible || undefined}>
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
    {notice && <p className="cartridge-notice" role="alert"
      inert={hintPanelVisible || undefined} aria-hidden={hintPanelVisible || undefined}>{notice}
      <button type="button" className="text-button" onClick={() => setNotice(undefined)}>{t('Close')}</button></p>}
    {replay && <p className="notice replay-notice" role="status" aria-hidden={hintPanelVisible || undefined}>{replay.label}</p>}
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
        <div className="cartridge-pause-card platform-modal-card">
          <h2 id="cartridge-pause-title">{t('Game paused')}</h2>
          <button type="button" className="cds-button cds-button--primary" autoFocus onClick={resumeGame}>
            <Play size={17} aria-hidden="true"/><span>{t('Resume game')}</span>
          </button>
        </div>
      </div>}
      <PlatformModal open={overlay === 'reset'} labelledBy="cartridge-reset-title" onClose={cancelReset}
        initialFocusRef={dialogRef} className={reader ? 'reader' : undefined} style={style}>
        {overlay === 'reset' && <div className="platform-modal-card" ref={dialogRef} tabIndex={-1}>
          <h2 id="cartridge-reset-title">{t('Reset')}</h2>
          <div className="platform-modal-actions">
            <button type="button" className="cds-button" onClick={cancelReset}>{t('Cancel')}</button>
            <button type="button" className="cds-button cds-button--primary" onClick={confirmReset}>{t('Reset')}</button>
          </div>
        </div>}
      </PlatformModal>
      <PlatformModal open={overlay === 'share' && Boolean(share)} labelledBy="cartridge-share-title" onClose={closeShare}
        initialFocusRef={dialogRef} className={reader ? 'reader' : undefined} style={style}>
        {share && <div className="platform-modal-card" ref={dialogRef} tabIndex={-1}>
          <h2 id="cartridge-share-title">{t('Share seed')}</h2>
          <p className="cartridge-share-code">{share.code}</p>
          <div className="platform-modal-actions">
            <button type="button" className="cds-button" onClick={closeShare}>{t('Close')}</button>
            <button type="button" className="cds-button" onClick={() => { void copyShare() }}>
              {shareCopied ? t('Copied') : t('Copy code')}
            </button>
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' &&
              <button type="button" className="cds-button cds-button--primary" onClick={() => { void nativeShare() }}>
                {t('Share')}
              </button>}
          </div>
        </div>}
      </PlatformModal>
    </div>
    {openHint && hintPanelVisible && hintLayout && hintLayout.height > 0 && <PlatformHintPanel
      labels={platformLabels}
      hint={{
        title: openHint.title, body: openHint.body,
        ...(openHint.step === undefined ? {} : { step: openHint.step }),
        ...(openHint.revealedStep === undefined ? {} : { revealedStep: openHint.revealedStep }),
        ...(openHint.steps === undefined ? {} : { steps: openHint.steps }),
        ...(openHint.coolingDown === undefined ? {} : { coolingDown: openHint.coolingDown }),
        ...(openHint.remainingMs === undefined ? {} : { remainingMs: openHint.remainingMs }),
        ...(openHint.durationMs === undefined ? {} : { durationMs: openHint.durationMs }),
        ...(openHint.glowKey === undefined ? {} : { glowKey: openHint.glowKey }),
        ...(openHint.nextShakeKey === undefined ? {} : { nextShakeKey: openHint.nextShakeKey }),
      }}
      revision={openHint.seq}
      compact={hintLayout.height < 120}
      style={{ top: hintLayout.top, height: hintLayout.height }}
      onAction={(action: RuntimeHintAction) => {
        // On ordinary dismissal, hand focus to the gameplay document before the
        // runtime focuses its Hint trigger. The runtime owns the trigger focus;
        // focusing the iframe afterwards would reset its active element to body.
        if (action === 'close') hostRef.current?.focus()
        hostRef.current?.sendHintAction(action)
      }}/>}
  </section>
}
