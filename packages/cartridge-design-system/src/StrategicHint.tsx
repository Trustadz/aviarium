import {
  useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { ChevronLeft, ChevronRight, Lightbulb, X } from 'lucide-react'
import { formatPlatformLabel, platformLabel } from './labels.js'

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

export interface StrategicHintTriggerProps {
  labels: Readonly<Record<string, string>>
  /** Whether the hint panel is currently visible. */
  open: boolean
  /** Whether an unresolved hint exists, including a dismissed one. */
  hasHint: boolean
  step?: 1 | 2 | 3
  steps?: 1 | 2 | 3
  /** True while the current hint's stage cooldown is running. */
  coolingDown?: boolean
  cooldownRemainingMs?: number
  /** Configured duration of the active cooldown, used only for the closed trigger fill. */
  cooldownDurationMs?: number
  /** Actual unavailable state (paused/solving). Cooldowns stay interactive. */
  disabled?: boolean
  /** Semantically unavailable, but still clickable for feedback. */
  ariaDisabled?: boolean
  controlsId?: string
  id?: string
  className?: string
  onClick: () => void
  /** Increment to request a short horizontal shake. */
  shakeKey?: number
}

/**
 * The gameplay Hint button. It opens or reopens a hint, or provides
 * highlight/shake feedback, but never advances a hint. The game owns that
 * decision and supplies shakeKey when the action is unavailable.
 *
 * When the panel is closed, the remaining cooldown fills the button from the
 * bottom. While the panel is open the active state is shown instead; the fill
 * is presentational and does not affect the button's dimensions.
 */
export function StrategicHintTrigger({
  labels, open, hasHint, step, steps = 3, coolingDown, cooldownRemainingMs = 0,
  cooldownDurationMs = 0, disabled, ariaDisabled, controlsId, id, className, onClick, shakeKey,
}: StrategicHintTriggerProps) {
  const ref = useRef<HTMLButtonElement>(null)
  useOneShotClass(ref, shakeKey, 'is-shaking', shakeDurationMs)
  const seconds = Math.ceil(Math.max(0, cooldownRemainingMs) / 1000)
  const label = coolingDown && !hasHint && seconds > 0
    ? formatPlatformLabel(labels, 'Hint available in {count}s', { count: seconds })
    : hasHint && step
      ? formatPlatformLabel(labels, 'Hint, step {step} of 3', { step })
      : platformLabel(labels, 'Hint')
  const showFill = Boolean(coolingDown && !open && cooldownDurationMs > 0)
  const fill = showFill
    ? Math.min(1, Math.max(0, 1 - Math.max(0, cooldownRemainingMs) / cooldownDurationMs))
    : 0
  return <button ref={ref} id={id} type="button"
    className={'cds-button cds-hint-trigger' + (className ? ' ' + className : '')}
    disabled={disabled} aria-disabled={ariaDisabled || undefined} aria-label={label}
    aria-haspopup="dialog" aria-controls={open ? controlsId : undefined} aria-expanded={open} onClick={onClick}>
    {showFill && <span className="cds-hint-trigger-fill"
      style={{ width: `${Math.round(fill * 100)}%` }} aria-hidden="true"/>}
    <Lightbulb size={18} aria-hidden="true"/>
    <span className="cds-hint-trigger-label">{platformLabel(labels, 'Hint')}</span>
  </button>
}

export interface StrategicHintAction {
  label: string
  onClick: () => void
}

export interface StrategicHintPanelProps {
  labels: Readonly<Record<string, string>>
  open: boolean
  title: string
  body: string
  /** Currently viewed stage. Omit for a non-stage hint message. */
  step?: 1 | 2 | 3
  /** Highest stage the game has revealed. Defaults to the viewed stage. */
  revealedStep?: 1 | 2 | 3
  steps?: 1 | 2 | 3
  coolingDown?: boolean
  remainingMs?: number
  durationMs?: number
  /** Revisit an already revealed stage. Never called for an unrevealed stage. */
  onStepChange?: (step: 1 | 2 | 3) => void
  /** Reveal a new stage. Only the forward arrow calls this. */
  onRevealNext?: () => boolean | void
  /** An explicit game action such as applying an elimination, not a progression. */
  action?: StrategicHintAction
  onClose: () => void
  /** Increment to request the brief attention glow. */
  glowKey?: number
  controlsId?: string
  className?: string
  style?: CSSProperties
}

/**
 * Shared strategic-hint panel.
 *
 * One panel contains the title/close row, the current stage explanation and a
 * compact navigation row. Revealed stages are freely revisitable through the
 * arrows, keyboard or simple horizontal swipes; only the forward arrow can
 * reveal a new stage and only when the game's cooldown permits. The game owns
 * solving, stage text, validation, cooldown durations and accounting. This
 * component owns presentation, navigation, stage motion, feedback and
 * accessibility.
 */
export function StrategicHintPanel({
  labels, open, title, body, step, revealedStep, steps = 3, coolingDown = false, remainingMs = 0,
  durationMs = 0, onStepChange, onRevealNext, action, onClose, glowKey, controlsId, className, style,
}: StrategicHintPanelProps) {
  const panel = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const [nextShake, setNextShake] = useState(0)
  const [motion, setMotion] = useState<'next' | 'previous'>()
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null)
  const suppressClick = useRef(false)
  const titleId = useId()
  const bodyId = useId()
  const revealed = revealedStep ?? step
  const nextMode = !step ? 'none' : step < (revealed ?? step) ? 'revealed' : (revealed ?? step) < steps ? 'reveal' : 'none'
  const canPrevious = Boolean(step && step > 1)
  const canNext = Boolean(step && (step < (revealed ?? step) || (revealed ?? step) < steps))
  const nextLocked = nextMode === 'reveal' && coolingDown
  const nextUnavailable = nextMode === 'none' || nextLocked
  const seconds = Math.ceil(Math.max(0, remainingMs) / 1000)
  const progress = durationMs > 0 ? Math.max(0, Math.min(1, remainingMs / durationMs)) : 0
  const stageLabel = step
    ? formatPlatformLabel(labels, 'Hint, step {step} of 3', { step })
    : undefined
  const previousLabel = platformLabel(labels, 'Previous hint stage')
  const nextLabel = nextMode === 'reveal'
    ? platformLabel(labels, 'Reveal next hint stage')
    : platformLabel(labels, 'Next hint stage')
  useOneShotClass(panel, glowKey, 'is-glowing', glowDurationMs)
  useOneShotClass(next, nextShake, 'is-shaking', shakeDurationMs)

  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => panel.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [open])

  useEffect(() => {
    if (!open) return
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    document.addEventListener('keydown', keydown)
    return () => document.removeEventListener('keydown', keydown)
  }, [onClose, open])

  if (!open) return null

  function moveToRevealed(direction: -1 | 1) {
    if (!step) return false
    if (direction < 0 && step < (revealed ?? step)) {
      setMotion('next')
      onStepChange?.((step + 1) as 1 | 2 | 3)
      return true
    }
    if (direction > 0 && step > 1) {
      setMotion('previous')
      onStepChange?.((step - 1) as 1 | 2 | 3)
      return true
    }
    return false
  }

  function previous() {
    moveToRevealed(1)
  }

  function forward() {
    if (!step) return
    if (step < (revealed ?? step)) {
      moveToRevealed(-1)
      return
    }
    if (nextMode === 'reveal' && !coolingDown) {
      setMotion('next')
      const result = onRevealNext?.()
      if (result !== false) return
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
      if (step && step < (revealed ?? step)) {
        event.preventDefault()
        moveToRevealed(-1)
      }
    }
  }

  return <div ref={panel} id={controlsId} role="dialog" aria-modal="false" aria-labelledby={titleId}
    aria-describedby={bodyId} tabIndex={-1} data-open={open}
    className={'cds-hint-panel' + (className ? ' ' + className : '')} style={style}
    onPointerDown={pointerDown} onPointerUp={pointerUp} onPointerCancel={pointerCancel}
    onKeyDown={keyDown} onClickCapture={clickCapture}>
    <header className="cds-hint-panel-head">
      <span className="cds-hint-icon" aria-hidden="true"><Lightbulb size={20}/></span>
      <div className="cds-hint-panel-heading">
        <h2 id={titleId}>{title}</h2>
      </div>
      <button type="button" className="cds-button cds-button--quiet cds-button--icon cds-hint-panel-close"
        aria-label={formatPlatformLabel(labels, 'Close hint')} onClick={onClose}><X size={18} aria-hidden="true"/></button>
    </header>
    <div key={step ?? 'message'} className={'cds-hint-panel-content' + (motion ? ' is-entering-' + motion : '')}>
      <p id={bodyId} className="cds-hint-panel-body" aria-live="polite">{body}</p>
      {action && <button type="button" className="cds-button cds-button--primary cds-hint-apply"
        onClick={action.onClick}>{action.label}</button>}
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
            className={'cds-hint-dot' + (index + 1 <= (revealed ?? step) ? ' is-revealed' : '') +
              (index + 1 === step ? ' is-current' : '')}/>)}
        </span>
      </span>
      <button ref={next} type="button" className={'cds-button cds-button--quiet cds-hint-nav-button cds-hint-next' +
        (canNext ? '' : ' is-hidden')}
        aria-label={nextLocked ? nextLabel + '. ' + formatPlatformLabel(labels, 'Hint available in {count}s', { count: seconds }) : nextLabel}
        aria-hidden={canNext ? undefined : true} tabIndex={canNext ? undefined : -1}
        aria-disabled={nextUnavailable || undefined} data-cooling={nextLocked || undefined} onClick={forward}>
        <span className="cds-hint-next-icon">
          {coolingDown && canNext && <svg className="cds-hint-ring" viewBox="0 0 48 48" aria-hidden="true">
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
