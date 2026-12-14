import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, X } from 'lucide-react'
import { useIntl } from 'react-intl'
import type {
  GameResultFormat, GameResultSubmission, GameScoring,
} from '../../../packages/game-sdk/src/game.js'
import {
  BudgieFlock, CelebrationBurst, CelebrationSparkle, Cockatiel, pickCelebration,
} from './celebrations.js'
import { knownMessage, useT } from './i18n.js'
import { formatResultValue } from './result-format.js'
import './celebrations.css'
import './result-sheet.css'

export type ResultSheetContext = 'quick' | 'pack' | 'challenge' | 'replay' | 'trial'

export interface ResultSheetHandlers {
  onNewGame?: () => void | Promise<void>
  onToPack?: () => void
  onShowChallenges?: () => void
  onBackToMenu?: () => void
  onLeaderboard?: () => void
  onBackToEditor?: () => void
}

interface ResultSheetProps {
  result: GameResultSubmission
  scoring: GameScoring
  reader: boolean
  context: ResultSheetContext
  handlers: ResultSheetHandlers
  leaderboard?: ReactNode
  theme?: string
  onPhaseChange?: (phase: ResultSheetPhase) => void
}

export type ResultSheetPhase = 'reveal' | 'expanded' | 'folded'

/** The compact score-only state gets this long before an uncelebrated result expands. */
const quietRevealMs = 1000

interface SheetAction {
  label: string
  onClick: () => void | Promise<void>
  primary?: boolean
}

/** Aviarium's shared end-of-run experience. Games only submit data to it. */
export function ResultSheet({ result, scoring, reader, context, handlers, leaderboard, theme, onPhaseChange }: ResultSheetProps) {
  const t = useT()
  const intl = useIntl()
  const [phase, setPhase] = useState<ResultSheetPhase>('reveal')
  const [animation] = useState(() => result.celebrate && !prefersReducedMotion() ? pickCelebration() : undefined)
  const [animationVisible, setAnimationVisible] = useState(Boolean(animation))
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState(false)
  const overlay = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const openButton = useRef<HTMLButtonElement>(null)
  const pageState = useRef<{ game: HTMLElement | null; previous?: HTMLElement; hidden: string | null; overflow: string } | undefined>(undefined)
  const handlersRef = useRef(handlers)
  const phaseRef = useRef(phase)
  handlersRef.current = handlers
  phaseRef.current = phase
  const title = result.title?.trim() || t('Run complete')
  const primaryLabel = knownMessage(t, scoring.label)
  const primaryValue = formatResultValue(result.primary, scoring.format, intl.locale)
  const metrics = (result.metrics ?? []).slice(0, 4)
  const titleId = 'result-sheet-title'

  useEffect(() => { onPhaseChange?.(phase) }, [onPhaseChange, phase])

  useEffect(() => {
    if (!animation) {
      const reveal = window.setTimeout(() => setPhase(current => current === 'reveal' ? 'expanded' : current), quietRevealMs)
      return () => window.clearTimeout(reveal)
    }
    const reveal = window.setTimeout(() => setPhase(current => current === 'reveal' ? 'expanded' : current), animation.finishedAtMs)
    const finish = window.setTimeout(() => setAnimationVisible(false), animation.durationMs)
    return () => {
      window.clearTimeout(reveal)
      window.clearTimeout(finish)
    }
  }, [animation])

  useEffect(() => {
    const game = document.querySelector<HTMLElement>('main')
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    const hidden = game?.getAttribute('aria-hidden') ?? null
    const overflow = document.body.style.overflow
    pageState.current = { game, previous, hidden, overflow }
    const frame = window.requestAnimationFrame(() => {
      if (phaseRef.current !== 'folded') sheet.current?.focus()
    })
    return () => {
      window.cancelAnimationFrame(frame)
      const state = pageState.current
      if (!state) return
      state.game?.removeAttribute('inert')
      if (state.hidden === null) state.game?.removeAttribute('aria-hidden')
      else if (state.game) state.game.setAttribute('aria-hidden', state.hidden)
      document.body.style.overflow = state.overflow
      state.previous?.focus()
    }
  }, [])

  useEffect(() => {
    const state = pageState.current
    if (!state) return
    if (phase === 'folded') {
      state.game?.removeAttribute('inert')
      if (state.hidden === null) state.game?.removeAttribute('aria-hidden')
      else if (state.game) state.game.setAttribute('aria-hidden', state.hidden)
      document.body.style.overflow = state.overflow
      return
    }
    state.game?.setAttribute('inert', '')
    state.game?.setAttribute('aria-hidden', 'true')
    document.body.style.overflow = 'hidden'
  }, [phase])

  useEffect(() => {
    if (phase === 'folded') openButton.current?.focus()
  }, [phase])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const root = overlay.current
      if (!root) return
      if (event.key === 'Escape') {
        event.preventDefault()
        if (phaseRef.current === 'expanded') fold()
        else if (phaseRef.current === 'folded') back()
        return
      }
      if (phaseRef.current === 'folded') return
      if (event.key !== 'Tab') return
      const items = [...root.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], select:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter(element => element.getClientRects().length > 0 && !element.closest('[inert]'))
      if (!items.length) {
        event.preventDefault()
        sheet.current?.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  function fold() {
    setAnimationVisible(false)
    setPhase('folded')
  }

  function open() {
    setPhase('expanded')
    window.requestAnimationFrame(() => closeButton.current?.focus())
  }

  function back() {
    if (context === 'trial') handlersRef.current.onBackToEditor?.()
    else handlersRef.current.onBackToMenu?.()
  }

  function makeAction(label: string, onClick?: () => void | Promise<void>, primary = false): SheetAction | undefined {
    if (!onClick) return undefined
    return { label, onClick, ...(primary ? { primary: true } : {}) }
  }

  let primary: SheetAction | undefined
  if (context === 'trial') primary = makeAction(t('Back to editor'), handlers.onBackToEditor, true)
  else if (context === 'pack') primary = makeAction(t('To pack'), handlers.onToPack, true)
  else if (context === 'challenge') primary = makeAction(t('Show Challenges'), handlers.onShowChallenges, true)
  else if (context === 'quick') primary = makeAction(t('New game'), handlers.onNewGame, true)
  else primary = makeAction(t('Back to menu'), handlers.onBackToMenu, true)

  if (!primary && context !== 'trial' && handlers.onBackToMenu)
    primary = makeAction(t('Back to menu'), handlers.onBackToMenu, true)

  const secondaries: SheetAction[] = []
  if (context !== 'trial' && handlers.onBackToMenu && primary?.label !== t('Back to menu'))
    secondaries.push({ label: t('Back to menu'), onClick: handlers.onBackToMenu })
  if (result.ranked && context !== 'trial') {
    const leaderboardAction = makeAction(t('Leaderboard'), handlers.onLeaderboard)
    if (leaderboardAction) secondaries.push(leaderboardAction)
  }

  async function run(action: SheetAction) {
    if (busy) return
    setActionError(false)
    const value = action.onClick()
    if (!(value instanceof Promise)) return
    setBusy(true)
    try {
      await value
    } catch {
      setActionError(true)
    } finally {
      setBusy(false)
    }
  }

  return createPortal(<div ref={overlay} className={'result-sheet-overlay' + (theme ? ' game-theme ' + theme : '')}
    data-reader={reader} data-variant={animation?.variant} data-phase={phase}
    role="dialog" aria-modal={phase === 'folded' ? undefined : true}
    aria-label={phase === 'expanded' ? undefined : title}
    aria-labelledby={phase === 'expanded' ? titleId : undefined}>
    <div className="result-sheet-scrim" aria-hidden="true"/>
    <div className="result-sheet-glow" aria-hidden="true"/>
    {animation && animationVisible && phase !== 'folded' && animation.variant === 'budgies' && <BudgieFlock/>}
    {animation && animationVisible && phase !== 'folded' && <>
      <div className="celebration-burst" aria-hidden="true"><CelebrationBurst/></div>
      <div className="celebration-sparkle" aria-hidden="true"><CelebrationSparkle/></div>
      <div className="celebration-flash" aria-hidden="true"/>
    </>}
    <section ref={sheet} className="result-sheet-stage" tabIndex={-1}>
      <div className="result-sheet-frame">
        {animation && animationVisible && phase !== 'folded' && animation.variant === 'cockatiel' && <Cockatiel/>}
        <div className="result-sheet-card" role="document">
          {phase === 'expanded' && <button ref={closeButton} type="button" className="result-sheet-close"
            aria-label={t('Hide result details')} onClick={fold}><X size={20} aria-hidden="true"/></button>}
          {phase === 'expanded' && <h2 id={titleId} className="result-sheet-title">{title}</h2>}
          <div className="result-primary">
            <span>{primaryLabel}</span>
            <strong>{primaryValue}</strong>
          </div>
          <div className="result-sheet-details" data-open={phase === 'expanded'} inert={phase !== 'expanded'}
            aria-hidden={phase !== 'expanded'}>
            <div className="result-sheet-details-inner">
              {metrics.length > 0 && <dl className="result-metrics">
                {metrics.map((metric, index) => <div key={index}>
                  <dt>{metric.label}</dt>
                  <dd>{formatResultValue(metric.value, metric.format ?? 'number', intl.locale)}</dd>
                </div>)}
              </dl>}
              {result.ranked && leaderboard}
              {actionError && <p className="result-sheet-error" role="alert">{t('Something went wrong.')}</p>}
              {(primary || secondaries.length > 0) && <div className="result-sheet-actions">
                {primary && <button type="button" className="primary result-sheet-primary" disabled={busy}
                  aria-busy={busy || undefined} onClick={() => { void run(primary) }}>
                  <ArrowRight size={17} aria-hidden="true"/>{' '}{primary.label}
                </button>}
                {secondaries.length > 0 && <div className="result-sheet-secondary">
                  {secondaries.map(action => <button key={action.label} type="button" className="secondary"
                    onClick={() => { void run(action) }}>{action.label}</button>)}
                </div>}
              </div>}
            </div>
          </div>
          {phase === 'folded' && <button ref={openButton} type="button" className="result-sheet-open"
            aria-label={t('Show result details')} onClick={open}/>}
        </div>
      </div>
    </section>
  </div>, host())
}

function host() {
  return document.querySelector<HTMLElement>('.app') ?? document.body
}

function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}
