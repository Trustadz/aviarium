import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BudgieFlock, CelebrationBurst, CelebrationSparkle, Cockatiel, pickCelebration } from './celebrations.js'
import './celebrations.css'
import './result-sheet.css'

interface MilestoneCelebrationProps {
  reader: boolean
  label?: string
  onFinished: () => void
}

/**
 * A platform celebration in the middle of a run. Unlike the result sheet it
 * has no result, no statistics and no actions. Play resumes when the selected
 * animation reaches its handoff point.
 */
export function MilestoneCelebration({ reader, label, onFinished }: MilestoneCelebrationProps) {
  const [animation] = useState(() => pickCelebration())
  const finish = useRef(onFinished)
  finish.current = onFinished
  const overlay = useRef<HTMLDivElement>(null)
  const started = useRef(Date.now())

  useEffect(() => {
    const game = document.querySelector<HTMLElement>('main')
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    const hidden = game?.getAttribute('aria-hidden')
    game?.setAttribute('inert', '')
    game?.setAttribute('aria-hidden', 'true')
    const frame = window.requestAnimationFrame(() => overlay.current?.focus())
    const remaining = Math.max(0, animation.finishedAtMs - (Date.now() - started.current))
    const timer = window.setTimeout(() => finish.current(), remaining)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      game?.removeAttribute('inert')
      if (hidden === null || hidden === undefined) game?.removeAttribute('aria-hidden')
      else if (game) game.setAttribute('aria-hidden', hidden)
      previous?.focus()
    }
  }, [animation])

  return createPortal(<div ref={overlay} className="result-sheet-overlay milestone-celebration" tabIndex={-1}
    data-reader={reader} data-variant={animation.variant}>
    <div className="result-sheet-scrim" aria-hidden="true"/>
    <div className="result-sheet-glow" aria-hidden="true"/>
    {label && <p className="visually-hidden" role="status">{label}</p>}
    {animation.variant === 'budgies' && <BudgieFlock/>}
    <div className="celebration-burst" aria-hidden="true"><CelebrationBurst/></div>
    <div className="celebration-sparkle" aria-hidden="true"><CelebrationSparkle/></div>
    <div className="celebration-flash" aria-hidden="true"/>
    <div className="result-sheet-stage milestone-stage" aria-hidden="true">
      <div className="result-sheet-frame milestone-frame">
        {animation.variant === 'cockatiel' && <Cockatiel/>}
      </div>
    </div>
  </div>, host())
}

function host() {
  return document.querySelector<HTMLElement>('.app') ?? document.body
}
