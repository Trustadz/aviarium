import {
  useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { formatPlatformLabel, platformLabel } from '../../../packages/cartridge-design-system/src/index.js'
import type { RuntimeHintAction } from '../../../packages/cartridge-runtime/src/index.js'

const shakeDurationMs = 360
const glowDurationMs = 760
const swipeThreshold = 48
const ringRadius = 20
const ringCircumference = 2 * Math.PI * ringRadius

/** Apply a one-shot feedback class so CSS can animate or style it without layout shift. */
function useOneShotClass<T extends HTMLElement>(
  ref: { current: T | null }, key: number | undefined, className: string, duration: number,
) {
  useEffect(() => {
    if (!key) return
    const element = ref.current
    if (!element) return
    element.classList.remove(className)
    void element.offsetWidth
    element.classList.add(className)
    const timer = window.setTimeout(() => element.classList.remove(className), duration)
    return () => {
      window.clearTimeout(timer)
      element.classList.remove(className)
    }
  }, [className, duration, key, ref])
}

/**
 * The hint presentation the runtime owns and the platform renders. Content,
 * stage count/progression, cooldown values, validity and accounting stay in the
 * runtime; this type is only the data needed to draw the panel.
 */
export interface PlatformHintPresentation {
  title: string
  body: string
  step?: number
  revealedStep?: number
  steps?: number
  coolingDown?: boolean
  remainingMs?: number
  durationMs?: number
  glowKey?: number
  nextShakeKey?: number
}

export interface PlatformHintPanelProps {
  labels: Readonly<Record<string, string>>
  hint: PlatformHintPresentation
  /**
   * Changes whenever the runtime sends a fresh hint snapshot. The local visual
   * cooldown countdown restarts from the snapshot without per-tick messages.
   */
  revision: number
  /** Whole-panel scroll fallback when the available slot cannot fit close, copy and navigation. */
  compact?: boolean
  style?: CSSProperties
  onAction: (action: RuntimeHintAction) => void
}

/**
 * Aviarium-owned strategic hint panel. The platform renders, positions and
 * styles the panel over its top bar and the runtime header while the game
 * remains authoritative over the hint itself. Navigation only sends intents
 * back to the game; the panel reflects the game's returned state. The board
 * and gameplay controls stay interactive, so this is a non-modal dialog.
 */
export function PlatformHintPanel({ labels, hint, revision, compact = false, style, onAction }: PlatformHintPanelProps) {
  const panel = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const [nextShake, setNextShake] = useState(0)
  const [motion, setMotion] = useState<'next' | 'previous'>()
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null)
  const suppressClick = useRef(false)
  const closeRef = useRef(onAction)
  closeRef.current = onAction
  const titleId = useId()
  const bodyId = useId()

  const { title, body, step, coolingDown = false, durationMs = 0, remainingMs = 0, glowKey, nextShakeKey } = hint
  const steps = Math.max(1, Math.min(8, hint.steps ?? 3))
  const revealed = Math.min(steps, Math.max(0, hint.revealedStep ?? step ?? 0))
  const nextMode = !step ? 'none' : step < revealed ? 'revealed' : revealed < steps ? 'reveal' : 'none'
  const canPrevious = Boolean(step && step > 1)
  const canNext = Boolean(step && (step < revealed || revealed < steps))

  // The game owns cooldown duration and enforcement. It sends a snapshot on
  // hint state changes; the platform only interpolates the ring/label locally
  // and freezes the visual state while the panel is unmounted (paused/covered).
  const [remaining, setRemaining] = useState(() => coolingDown ? Math.max(0, remainingMs) : 0)
  useEffect(() => {
    const start = coolingDown ? Math.max(0, remainingMs) : 0
    setRemaining(start)
    if (!coolingDown || start <= 0) return
    const endsAt = Date.now() + start
    const timer = window.setInterval(() => {
      const nextRemaining = Math.max(0, endsAt - Date.now())
      setRemaining(nextRemaining)
      if (nextRemaining <= 0) window.clearInterval(timer)
    }, 100)
    return () => window.clearInterval(timer)
  }, [coolingDown, remainingMs, durationMs, revision])

  const cooling = Boolean(coolingDown && remaining > 0)
  const nextLocked = nextMode === 'reveal' && cooling
  const nextUnavailable = nextMode === 'none' || nextLocked
  const seconds = Math.ceil(remaining / 1000)
  const progress = durationMs > 0 ? Math.max(0, Math.min(1, remaining / durationMs)) : 0
  const stageLabel = step
    ? formatPlatformLabel(labels, 'Hint, step {step} of {steps}', { step, steps })
    : undefined
  const previousLabel = platformLabel(labels, 'Previous hint stage')
  const nextLabel = nextMode === 'reveal'
    ? platformLabel(labels, 'Reveal next hint stage')
    : platformLabel(labels, 'Next hint stage')

  useOneShotClass(panel, glowKey, 'is-glowing', glowDurationMs)
  useOneShotClass(next, nextShake, 'is-shaking', shakeDurationMs)

  // Stage transitions only animate after the game returns the new stage; the
  // panel never moves ahead of game state.
  const previousStep = useRef(step)
  useEffect(() => {
    const previous = previousStep.current
    previousStep.current = step
    if (!step || !previous || previous === step) return
    setMotion(step > previous ? 'next' : 'previous')
    const timer = window.setTimeout(() => setMotion(undefined), 200)
    return () => window.clearTimeout(timer)
  }, [step])

  // A rejected forward request from the game still produces shuffle feedback.
  const seenShakeKey = useRef(nextShakeKey ?? 0)
  useEffect(() => {
    const key = nextShakeKey ?? 0
    if (key === seenShakeKey.current) return
    seenShakeKey.current = key
    setNextShake(value => value + 1)
  }, [nextShakeKey])

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }))
    return () => window.cancelAnimationFrame(frame)
  }, [])

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      closeRef.current('close')
    }
    document.addEventListener('keydown', keydown)
    return () => document.removeEventListener('keydown', keydown)
  }, [])

  function moveToRevealed(direction: -1 | 1) {
    if (!step) return false
    if (direction < 0 && step < revealed) {
      onAction('next')
      return true
    }
    if (direction > 0 && step > 1) {
      onAction('previous')
      return true
    }
    return false
  }

  function previous() {
    moveToRevealed(1)
  }

  function forward() {
    if (!step) return
    if (step < revealed) {
      moveToRevealed(-1)
      return
    }
    if (nextMode === 'reveal' && !cooling) {
      onAction('reveal')
      return
    }
    setNextShake(value => value + 1)
  }

  function isInteractive(target: EventTarget | null) {
    return target instanceof Element && Boolean(target.closest('button, a, input, select, textarea'))
  }

  function pointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!step || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0) ||
      isInteractive(event.target)) return
    gesture.current = { x: event.clientX, y: event.clientY, id: event.pointerId }
    suppressClick.current = false
  }

  function pointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const start = gesture.current
    if (!start || start.id !== event.pointerId) return
    gesture.current = null
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.abs(dx) < swipeThreshold || Math.abs(dx) <= Math.abs(dy) * 1.5) return
    suppressClick.current = true
    window.setTimeout(() => { suppressClick.current = false }, 400)
    // Swiping only revisits revealed stages; unlocking is reserved for the forward arrow.
    moveToRevealed(dx < 0 ? -1 : 1)
  }

  function pointerCancel() {
    gesture.current = null
  }

  function clickCapture(event: ReactMouseEvent<HTMLDivElement>) {
    if (!suppressClick.current) return
    suppressClick.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  function keyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || isInteractive(event.target)) return
    if (event.key === 'ArrowLeft') {
      if (step && step > 1) {
        event.preventDefault()
        moveToRevealed(1)
      }
    } else if (event.key === 'ArrowRight') {
      if (step && step < revealed) {
        event.preventDefault()
        moveToRevealed(-1)
      }
    }
  }

  return <div ref={panel} id="platform-hint-panel" role="dialog" aria-modal="false"
    aria-labelledby={titleId} aria-describedby={bodyId} tabIndex={-1} data-open="true" data-platform-hint="true"
    className={'cds cds-hint-panel platform-hint-panel' + (compact ? ' is-compact' : '')} style={style}
    onPointerDown={pointerDown} onPointerUp={pointerUp} onPointerCancel={pointerCancel}
    onKeyDown={keyDown} onClickCapture={clickCapture}>
    <div className="cds-hint-panel-content">
      <header className="cds-hint-panel-head">
        <button type="button" className="cds-button cds-button--quiet cds-button--icon cds-hint-panel-close"
          aria-label={formatPlatformLabel(labels, 'Close hint')} onClick={() => onAction('close')}>
          <X size={18} aria-hidden="true"/>
        </button>
        <div key={step ?? 'message'} className={'cds-hint-panel-heading' + (motion ? ' is-entering-' + motion : '')}>
          <h2 id={titleId}>{title}</h2>
          <span className="cds-hint-dash" aria-hidden="true"> – </span>
          <p id={bodyId} className="cds-hint-panel-body" aria-live="polite">{body}</p>
        </div>
      </header>
    </div>
    {step && <nav className="cds-hint-nav">
      <button type="button" className={'cds-button cds-button--quiet cds-hint-nav-button cds-hint-previous' +
        (canPrevious ? '' : ' is-hidden')}
        aria-label={previousLabel} aria-hidden={canPrevious ? undefined : true}
        aria-disabled={!canPrevious || undefined} tabIndex={canPrevious ? undefined : -1} onClick={previous}>
        <ChevronLeft size={22} aria-hidden="true"/>
      </button>
      <span className="cds-hint-nav-center">
        <span className="visually-hidden">{stageLabel}</span>
        <span className="cds-hint-dots" aria-hidden="true">
          {Array.from({ length: steps }, (_, index) => <span key={index}
            className={'cds-hint-dot' + (index + 1 <= revealed ? ' is-revealed' : '') +
              (index + 1 === step ? ' is-current' : '')}/>)}
        </span>
      </span>
      <button ref={next} type="button" className={'cds-button cds-button--quiet cds-hint-nav-button cds-hint-next' +
        (canNext ? '' : ' is-hidden')}
        aria-label={nextLocked ? nextLabel + '. ' + formatPlatformLabel(labels, 'Hint available in {count}s', { count: seconds }) : nextLabel}
        aria-hidden={canNext ? undefined : true} tabIndex={canNext ? undefined : -1}
        aria-disabled={nextUnavailable || undefined} data-cooling={nextLocked || undefined} onClick={forward}>
        <span className="cds-hint-next-icon">
          {cooling && canNext && <svg className="cds-hint-ring" viewBox="0 0 48 48" aria-hidden="true">
            <circle className="cds-hint-ring-track" cx="24" cy="24" r={ringRadius}/>
            <circle className="cds-hint-ring-progress" cx="24" cy="24" r={ringRadius}
              strokeDasharray={ringCircumference} strokeDashoffset={ringCircumference * (1 - progress)}/>
          </svg>}
          <ChevronRight size={22} aria-hidden="true"/>
        </span>
      </button>
    </nav>}
  </div>
}
