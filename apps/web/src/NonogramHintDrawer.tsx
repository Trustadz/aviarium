import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import { Lightbulb, X } from 'lucide-react'
import type { HintDeduction, HintLine } from '../../../packages/nonograms/src/puzzles.js'
import { hintCooldownMs } from '../../../packages/nonograms/src/contracts.js'
import { colorName } from './nonogram-color.js'
import { useT } from './i18n.js'
import type { Message } from './messages.js'

/** One visible Nonogram hint. Messages describe a conflicting line or a board
 * where line deduction cannot force another square. */
export type NonogramHintView =
  | { kind: 'deduction'; deduction: HintDeduction; stage: 1 | 2 | 3 }
  | { kind: 'conflict'; conflict: HintLine }
  | { kind: 'none' }

export interface HintCooldown {
  /** Milliseconds left before another new hint can be requested. */
  remaining: number
  /** Zero at the start of the cooldown, one when a new hint is available. */
  progress: number
}

/** Track a cooldown without re-rendering the board on every frame. */
export function useHintCooldown(until: number | undefined): HintCooldown | undefined {
  const [now, setNow] = useState(() => Date.now())
  const remaining = Math.max(0, (until ?? 0) - now)
  const cooling = remaining > 0
  useEffect(() => {
    setNow(Date.now())
  }, [until])
  useEffect(() => {
    if (!cooling) return
    const timer = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(timer)
  }, [cooling, until])
  if (!cooling) return undefined
  return { remaining, progress: Math.max(0, Math.min(1, 1 - remaining / hintCooldownMs)) }
}

const techniqueTitles = {
  single: 'Only one placement',
  full: 'Full line',
  empty: 'Empty line',
  overlap: 'Simple overlap',
  marks: 'Marks narrow the line',
  unreachable: 'Unreachable square',
} as const satisfies Record<HintDeduction['technique'], Message>

function lineName(t: ReturnType<typeof useT>, line: HintLine) {
  return line.orientation === 'row'
    ? t('row {line}', { line: line.line + 1 })
    : t('column {line}', { line: line.line + 1 })
}

function techniqueExplanation(t: ReturnType<typeof useT>, deduction: HintDeduction) {
  const line = lineName(t, deduction)
  switch (deduction.technique) {
    case 'single': return t('Look at {line}. Only one placement of its runs fits the clues and marks, so the highlighted squares are forced.', { line })
    case 'full': return t('Look at {line}. Its clues fill the entire line, so every square is filled.', { line })
    case 'empty': return t('Look at {line}. Its clue is 0, so every square stays blank.', { line })
    case 'overlap': return deduction.orientation === 'row'
      ? t('Look at {line}. Compare the leftmost and rightmost possible placements of its runs. A square covered by every placement must be filled.', { line })
      : t('Look at {line}. Compare the topmost and bottommost possible placements of its runs. A square covered by every placement must be filled.', { line })
    case 'marks': return t('Look at {line}. Your marks limit where its runs can fit. Compare the remaining placements; one square must be filled in every one of them.', { line })
    case 'unreachable': return t('Look at {line}. Compare every legal placement of its runs. A square that no placement covers must stay blank.', { line })
  }
}

/** A cooldown track drawn over the hint trigger and the open hint box. */
export function HintCooldownBar({ cooldown, className }: { cooldown: HintCooldown; className?: string }) {
  const t = useT()
  const seconds = Math.ceil(cooldown.remaining / 1000)
  const label = t('{count, plural, one {Hint available in # second} other {Hint available in # seconds}}', { count: seconds })
  return <span className={'hint-cooldown' + (className ? ' ' + className : '')} role="progressbar"
    aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(cooldown.progress * 100)}
    aria-valuetext={label}>
    <span className="hint-cooldown-fill" style={{ width: `${Math.round(cooldown.progress * 100)}%` }}/>
  </span>
}

interface Props {
  hint: NonogramHintView
  open: boolean
  hintsUsed: number
  cooldownUntil?: number
  onClose: () => void
  onAdvance: () => void
  onApply: () => void
}

/**
 * A non-modal hint panel docked to the play controls, following the Sudoku
 * drawer: it is absolutely positioned so opening it never resizes the board,
 * and the cooldown progress bar sits across the top of the box.
 */
export function NonogramHintDrawer({ hint, open, hintsUsed, cooldownUntil, onClose, onAdvance, onApply }: Props) {
  const t = useT()
  const cooldown = useHintCooldown(cooldownUntil)
  const panel = useRef<HTMLDivElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const dragStart = useRef<number | undefined>(undefined)
  const [drag, setDrag] = useState(0)
  const titleId = useId()
  const bodyId = useId()

  useEffect(() => {
    if (!open) {
      const active = document.activeElement
      if (!active || active === document.body || panel.current?.contains(active)) returnFocus.current?.focus()
      return
    }
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const frame = requestAnimationFrame(() => panel.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [open])

  useEffect(() => {
    if (!open) return
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
    }
    document.addEventListener('keydown', keydown)
    return () => document.removeEventListener('keydown', keydown)
  }, [onClose, open])

  const cooldownSeconds = cooldown ? Math.ceil(cooldown.remaining / 1000) : 0
  const nextHint = t('{count, plural, one {Next hint in # second} other {Next hint in # seconds}}',
    { count: cooldownSeconds })
  const view = (() => {
    if (hint.kind === 'none') return {
      title: t('No hint available'),
      body: t('No line can force a square from the current marks. Check your blank marks or try a different line.'),
      action: { label: t('Close'), run: onClose },
    }
    if (hint.kind === 'conflict') return {
      title: t('Resolve the conflict'),
      body: t('The marks in {line} no longer fit its clues. Undo a mark in the highlighted line.',
        { line: lineName(t, hint.conflict) }),
      action: { label: t('Close'), run: onClose },
    }
    const { deduction, stage } = hint
    const target = deduction.forced[0]
    if (stage === 3) {
      const row = Math.floor(target.index / deduction.width) + 1
      const column = target.index % deduction.width + 1
      const color = target.value >= 2 && deduction.colors ? deduction.colors[target.value - 2] : undefined
      return {
        title: t('The deduction'),
        body: color
          ? t('Fill row {row}, column {column} with {color}.', { row, column, color: colorName(t, color) })
          : deduction.colors
            ? t('Mark row {row}, column {column} blank.', { row, column })
            : target.value === 1
              ? t('Fill row {row}, column {column}.', { row, column })
              : t('Mark row {row}, column {column} blank.', { row, column }),
        action: { label: t('Apply deduction'), run: onApply },
      }
    }
    const action = cooldown
      ? { label: nextHint, run: onAdvance, disabled: true }
      : stage === 2
        ? { label: t('Reveal the deduction'), run: onAdvance }
        : { label: t('Show me where'), run: onAdvance }
    if (stage === 2) return {
      title: t('The forced squares'),
      body: t('The highlighted squares in {line} are forced. Every remaining placement agrees about them.',
        { line: lineName(t, deduction) }),
      action,
    }
    return {
      title: t(techniqueTitles[deduction.technique]),
      body: techniqueExplanation(t, deduction),
      action,
    }
  })()
  const count = hintsUsed === 0 ? t('No hints used')
    : t('{count, plural, one {# hint} other {# hints}} used', { count: hintsUsed })

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return
    dragStart.current = event.clientY
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    if (dragStart.current === undefined) return
    setDrag(Math.max(0, event.clientY - dragStart.current))
  }
  function endDrag() {
    if (dragStart.current === undefined) return
    dragStart.current = undefined
    if (drag > 56) onClose()
    else setDrag(0)
  }

  return <div ref={panel} id="nonogram-hint" role="dialog" aria-modal="false" aria-labelledby={titleId}
    aria-describedby={bodyId} tabIndex={-1} className="hint-drawer nonogram-hint-drawer" data-open={open}
    data-dragging={drag > 0 || undefined} inert={!open}
    style={drag ? { transform: `translateY(${drag}px)` } : undefined}>
    {cooldown && <HintCooldownBar cooldown={cooldown} className="hint-drawer-cooldown"/>}
    <div className="hint-drawer-grip" aria-hidden="true" onPointerDown={startDrag}
      onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}/>
    <header className="hint-drawer-head">
      <span className="hint-drawer-icon" aria-hidden="true"><Lightbulb size={19}/></span>
      <div className="hint-drawer-heading">
        <p className="eyebrow">{hint.kind === 'deduction' ? t('Hint · Step {step} of 3', { step: hint.stage }) : t('Hint')}</p>
        <h2 id={titleId}>{view.title}</h2>
      </div>
      <button type="button" className="icon-button hint-drawer-close" aria-label={t('Close hint')}
        onClick={onClose}><X size={18}/></button>
    </header>
    <p id={bodyId} className="hint-drawer-body" aria-live="polite">{view.body}</p>
    <footer className="hint-drawer-foot">
      <span className="hint-drawer-count"><Lightbulb size={14} aria-hidden="true"/>{count}</span>
      <button type="button" className="primary hint-drawer-action" disabled={view.action.disabled}
        onClick={view.action.run}>{view.action.label}</button>
    </footer>
  </div>
}
