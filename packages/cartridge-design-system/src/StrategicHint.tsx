import { useEffect, useRef } from 'react'
import { Lightbulb } from 'lucide-react'
import { formatPlatformLabel, platformLabel } from './labels.js'

const shakeDurationMs = 360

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
  step?: number
  steps?: number
  /** True while the current hint's stage cooldown is running. */
  coolingDown?: boolean
  cooldownRemainingMs?: number
  /** Configured duration of the active cooldown, used only for the closed trigger fill. */
  cooldownDurationMs?: number
  /** Actual unavailable state (paused/solving). Cooldowns stay interactive. */
  disabled?: boolean
  /** Semantically unavailable, but still clickable for feedback. */
  ariaDisabled?: boolean
  /**
   * Retained only for compatibility with old in-iframe panels. New platform
   * panels live in another document, so ARIA IDREFs cannot cross to them.
   */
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
 * decision and supplies shakeKey when a new hint is unavailable.
 *
 * The platform owns and renders the strategic hint panel itself (Aviarium host).
 * This trigger stays game-placed because it is part of the gameplay controls;
 * the game supplies its open/step/cooldown/availability state.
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
      ? formatPlatformLabel(labels, 'Hint, step {step} of {steps}', { step, steps })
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
