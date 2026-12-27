import { useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react'
import type { MinesweeperContent } from '../src/types.js'
import type { MinesweeperView } from './MinesweeperBoard.js'

interface Viewport {
  left: number
  top: number
  width: number
  height: number
  scrollWidth: number
  scrollHeight: number
}

const emptyViewport: Viewport = {
  left: 0, top: 0, width: 0, height: 0, scrollWidth: 0, scrollHeight: 0,
}

function percentage(value: number, total: number) {
  if (!total) return '100%'
  return Math.min(100, Math.max(0, value / total * 100)) + '%'
}

/**
 * A compact overview for a panned board: it shows the whole minefield and the
 * current viewport. Tapping or dragging it jumps the board. This is the same
 * navigation aid used by Minesweeper X and negfeed on large boards.
 */
export function MinesweeperMinimap({ content, view, wrapRef, sizeKey, translate, onJump }: {
  content: MinesweeperContent
  view: MinesweeperView
  wrapRef: RefObject<HTMLDivElement | null>
  sizeKey: number
  translate: (message: string, values?: Record<string, string | number>) => string
  onJump: (x: number, y: number) => void
}) {
  const t = translate
  const [viewport, setViewport] = useState<Viewport>(emptyViewport)
  const dragging = useRef<number | null>(null)
  const cells = useMemo(() => Array.from({ length: content.width * content.height }, (_, cell) => {
    const mine = view.mines.has(cell)
    const revealed = view.revealed.has(cell)
    const flagged = view.flags.has(cell) || (view.won && mine && !revealed)
    const showMine = mine && (revealed || view.exploded !== null)
    return <span key={cell} className="minesweeper-minimap-cell"
      data-revealed={revealed || showMine} data-flag={flagged} data-mine={showMine}/>
  }), [content.width, content.height, view])

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setViewport({
        left: wrap.scrollLeft, top: wrap.scrollTop,
        width: wrap.clientWidth, height: wrap.clientHeight,
        scrollWidth: wrap.scrollWidth, scrollHeight: wrap.scrollHeight,
      }))
    }
    update()
    wrap.addEventListener('scroll', update, { passive: true })
    const observer = new ResizeObserver(update)
    observer.observe(wrap)
    return () => {
      cancelAnimationFrame(frame)
      wrap.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [wrapRef, sizeKey])

  function jump(event: PointerEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
    onJump(x, y)
  }

  return <button type="button" className="minesweeper-minimap"
    aria-label={t('Board overview. Tap to move the view.')}
    title={t('Board overview. Tap to move the view.')}
    style={{ aspectRatio: content.width + ' / ' + content.height }}
    onPointerDown={event => {
      if (!event.isPrimary) return
      dragging.current = event.pointerId
      event.currentTarget.setPointerCapture(event.pointerId)
      jump(event)
    }}
    onPointerMove={event => { if (dragging.current === event.pointerId) jump(event) }}
    onPointerUp={event => {
      if (dragging.current !== event.pointerId) return
      dragging.current = null
      event.currentTarget.releasePointerCapture(event.pointerId)
    }}
    onPointerCancel={() => { dragging.current = null }}
    onClick={event => { if (event.detail === 0) onJump(.5, .5) }}>
    <span className="minesweeper-minimap-grid" aria-hidden="true"
      style={{ gridTemplateColumns: 'repeat(' + content.width + ', 1fr)', gridTemplateRows: 'repeat(' + content.height + ', 1fr)' }}>
      {cells}
    </span>
    <span className="minesweeper-minimap-view" aria-hidden="true" style={{
      left: percentage(viewport.left, viewport.scrollWidth),
      top: percentage(viewport.top, viewport.scrollHeight),
      width: percentage(viewport.width, viewport.scrollWidth),
      height: percentage(viewport.height, viewport.scrollHeight),
    }}/>
  </button>
}
