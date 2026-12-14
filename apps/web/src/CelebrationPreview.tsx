import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { BudgieFlock, CelebrationBurst, CelebrationSparkle, Cockatiel, type CelebrationVariant } from './celebrations.js'
import { useT } from './i18n.js'
import './celebrations.css'
import './result-sheet.css'

/**
 * Test-only animation preview from Device settings. It is not part of the game
 * contract and must never be used to render a game's result.
 */
export function CelebrationPreview({ variant, reader, onClose }: {
  variant: CelebrationVariant; reader: boolean; onClose: () => void
}) {
  const t = useT()
  const close = useRef(onClose)
  close.current = onClose
  const overlay = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const reduced = useRef(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const game = document.querySelector<HTMLElement>('main')
    const hidden = game?.getAttribute('aria-hidden')
    game?.setAttribute('inert', '')
    game?.setAttribute('aria-hidden', 'true')
    const frame = window.requestAnimationFrame(() => button.current?.focus())
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close.current()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('keydown', onKeyDown)
      game?.removeAttribute('inert')
      if (hidden === null || hidden === undefined) game?.removeAttribute('aria-hidden')
      else if (game) game.setAttribute('aria-hidden', hidden)
    }
  }, [])

  return createPortal(<div ref={overlay} className="result-sheet-overlay celebration-preview" data-reader={reader}
    data-variant={reduced.current ? undefined : variant} data-phase={reduced.current ? 'results' : 'celebrate'}
    role="dialog" aria-modal="true"
    aria-label={t('Celebration preview')}>
    <div className="result-sheet-scrim" aria-hidden="true"/>
    <div className="result-sheet-glow" aria-hidden="true"/>
    {!reduced.current && variant === 'budgies' && <BudgieFlock/>}
    {!reduced.current && <>
      <div className="celebration-burst" aria-hidden="true"><CelebrationBurst/></div>
      <div className="celebration-sparkle" aria-hidden="true"><CelebrationSparkle/></div>
      <div className="celebration-flash" aria-hidden="true"/>
    </>}
    <section className="result-sheet-stage">
      <div className="result-sheet-frame">
        {!reduced.current && variant === 'cockatiel' && <Cockatiel/>}
        <div className="result-sheet-card">
          <h2 className="result-sheet-title">{t('Celebration preview')}</h2>
          <button ref={button} type="button" className="primary" onClick={onClose}>{t('Close')}</button>
        </div>
      </div>
    </section>
  </div>, host())
}

function host() {
  return document.querySelector<HTMLElement>('.app') ?? document.body
}
