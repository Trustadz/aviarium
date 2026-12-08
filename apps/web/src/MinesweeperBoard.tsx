import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { Bomb, Flag } from 'lucide-react'
import type { MinesweeperContent } from '../../../packages/game-minesweeper/src/types.js'
import { adjacentMines } from '../../../packages/game-minesweeper/src/rules.js'
import { useT } from './i18n.js'

export interface MinesweeperView {
  mines: ReadonlySet<number>
  revealed: ReadonlySet<number>
  flags: ReadonlySet<number>
  exploded: number | null
  won: boolean
}

export function MinesweeperBoard({ content, view, cursor, cellSize, label, flagMode, disabled,
  autoFocus, className, onPrimary, onSecondary, onCursor, onKeyDown }: {
  content: MinesweeperContent
  view: MinesweeperView
  cursor: number
  cellSize: number
  label: string
  flagMode: boolean
  disabled?: boolean
  autoFocus?: boolean
  className?: string
  onPrimary: (cell: number) => void
  onSecondary: (cell: number) => void
  onCursor: (cell: number) => void
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>, cell: number) => void
}) {
  const t = useT()
  const refs = useRef(new Map<number, HTMLButtonElement>())
  const press = useRef<{ timer: number; cell: number; pointerId: number; x: number; y: number } | undefined>(undefined)
  const skipClick = useRef<number | null>(null)
  const keyHandled = useRef<number | null>(null)
  const lastPointerType = useRef<string | undefined>(undefined)
  const longPressAt = useRef(0)
  const { width, height } = content
  const iconSize = Math.max(10, Math.round(cellSize * .54))

  useEffect(() => () => { if (press.current) window.clearTimeout(press.current.timer) }, [])

  useEffect(() => {
    if (autoFocus) refs.current.get(cursor)?.focus({ preventScroll: true })
  }, [autoFocus, cursor])

  function cancelPress() {
    if (!press.current) return
    window.clearTimeout(press.current.timer)
    press.current = undefined
  }

  function pointerDown(event: PointerEvent<HTMLButtonElement>, cell: number) {
    lastPointerType.current = event.pointerType
    // A new gesture invalidates a stale skip left by a cancelled long press.
    skipClick.current = null
    longPressAt.current = 0
    if (disabled || event.pointerType === 'mouse' || !event.isPrimary) return
    cancelPress()
    press.current = {
      cell, pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      timer: window.setTimeout(() => {
        press.current = undefined
        skipClick.current = cell
        longPressAt.current = Date.now()
        onSecondary(cell)
      }, 450),
    }
  }

  function pointerUp(event: PointerEvent<HTMLButtonElement>, cell: number) {
    const current = press.current
    if (!current || current.cell !== cell || current.pointerId !== event.pointerId) return
    cancelPress()
  }

  function click(cell: number, detail: number) {
    if (disabled) return
    if (detail === 0 && keyHandled.current === cell) { keyHandled.current = null; return }
    if (skipClick.current === cell) { skipClick.current = null; return }
    onPrimary(cell)
  }

  /**
   * A long press should place (or remove) exactly one flag. Browsers may also
   * emit contextmenu for that gesture, so suppress it when the timer already
   * fired; if it arrives before the timer, cancel the timer and treat it as
   * the one long-press action. Otherwise the flag would be toggled twice.
   */
  function contextMenu(event: MouseEvent<HTMLButtonElement>, cell: number) {
    event.preventDefault()
    if (disabled) return
    if (lastPointerType.current === 'mouse') { onSecondary(cell); return }
    if (skipClick.current === cell) return
    if (press.current?.cell === cell) {
      cancelPress()
      skipClick.current = cell
      longPressAt.current = Date.now()
      onSecondary(cell)
      return
    }
    if (Date.now() - longPressAt.current < 800) return
    skipClick.current = cell
    longPressAt.current = Date.now()
    onSecondary(cell)
  }

  return <div className={'minesweeper-board' + (className ? ' ' + className : '')}
    role="grid" aria-label={label} aria-rowcount={height} aria-colcount={width}
    data-flag-mode={flagMode}
    style={{ '--ms-cell': cellSize + 'px', '--ms-columns': width, '--ms-rows': height } as CSSProperties}
    onKeyDown={event => { onKeyDown(event, cursor); if (event.defaultPrevented) keyHandled.current = cursor }}>
    {Array.from({ length: width * height }, (_, cell) => {
      const column = cell % width
      const row = Math.floor(cell / width)
      const revealed = view.revealed.has(cell)
      const mine = view.mines.has(cell)
      const lost = view.exploded !== null
      const flagged = view.flags.has(cell)
      const wrongFlag = lost && flagged && !mine
      const winMine = view.won && mine && !revealed
      const showMine = mine && (revealed || (lost && !winMine))
      const number = revealed && !mine ? adjacentMines(view.mines, content, cell) : undefined
      const state = wrongFlag ? t('wrong flag')
        : winMine ? t('mine, flagged')
          : showMine ? t('mine')
            : revealed ? number ? t('{count} nearby mines', { count: number }) : t('empty')
              : flagged ? t('flagged') : t('hidden')
      const classes = ['ms-cell']
      if (revealed) classes.push('is-revealed')
      if (showMine) classes.push('is-mine')
      if (flagged || winMine) classes.push('is-flagged')
      if (wrongFlag) classes.push('is-wrong')
      if (cell === view.exploded) classes.push('is-exploded')
      return <button type="button" key={cell} ref={node => {
        if (node) refs.current.set(cell, node)
        else refs.current.delete(cell)
      }} className={classes.join(' ')} role="gridcell"
        aria-rowindex={row + 1} aria-colindex={column + 1}
        aria-label={t('Row {row}, column {column}, {state}', { row: row + 1, column: column + 1, state })}
        aria-pressed={flagged || winMine ? true : undefined}
        tabIndex={cell === cursor ? 0 : -1}
        disabled={disabled}
        data-count={number || undefined}
        data-cell={cell}
        onFocus={() => { if (cell !== cursor) onCursor(cell) }}
        onPointerDown={event => pointerDown(event, cell)}
        onPointerUp={event => pointerUp(event, cell)}
        onPointerCancel={cancelPress}
        onPointerLeave={cancelPress}
        onPointerMove={event => {
          const current = press.current
          if (!current) return
          if (Math.abs(event.clientX - current.x) > 10 || Math.abs(event.clientY - current.y) > 10) cancelPress()
        }}
        onClick={event => click(cell, event.detail)}
        onContextMenu={event => contextMenu(event, cell)}>
        {flagged || winMine
          ? <Flag size={iconSize} aria-hidden="true" className="ms-flag-icon"/>
          : showMine
            ? <Bomb size={iconSize} aria-hidden="true" className="ms-mine-icon"/>
            : revealed && number
              ? <span className="ms-number" aria-hidden="true">{number}</span>
              : null}
        {wrongFlag && <span className="ms-wrong-mark" aria-hidden="true">×</span>}
      </button>
    })}
  </div>
}
