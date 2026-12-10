import { useId, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type Ref } from 'react'
import {
  sokobanBoard, sokobanColumn, sokobanDirections, sokobanRow, sokobanStep,
  type SokobanBoxSprite, type SokobanContent, type SokobanDirection, type SokobanState,
} from '../../../packages/game-sokoban/src/board.js'
import { useT } from './i18n.js'
import './sokoban.css'

export interface SokobanBoardProps {
  content: SokobanContent
  state: SokobanState
  onMove: (direction: SokobanDirection) => void
  onUndo?: () => void
  onReset?: () => void
  label: string
  className?: string
  boardRef?: Ref<HTMLDivElement>
  disabled?: boolean
  /** Stable box identities keep a pushed crate sliding instead of fading. */
  boxSprites?: readonly SokobanBoxSprite[]
  facing?: 'left' | 'right'
}

function Crate() {
  return <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <rect className="sk-box-shadow" x="8" y="15" width="48" height="43" rx="6"/>
    <rect className="sk-box-side" x="8" y="12" width="48" height="43" rx="6"/>
    <rect className="sk-box-face" x="12" y="16" width="40" height="35" rx="3"/>
    <path className="sk-box-brace" d="M12 16l40 35M52 16L12 51"/>
    <path className="sk-box-lid" d="M8 18h48l-4-8H12z"/>
    <path className="sk-box-plank" d="M12 33h40"/>
    <circle className="sk-box-nail" cx="16" cy="20" r="1.8"/>
    <circle className="sk-box-nail" cx="48" cy="20" r="1.8"/>
    <circle className="sk-box-nail" cx="16" cy="47" r="1.8"/>
    <circle className="sk-box-nail" cx="48" cy="47" r="1.8"/>
  </svg>
}

function Pip({ facing }: { facing: 'left' | 'right' }) {
  return <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <g transform={facing === 'left' ? 'translate(64 0) scale(-1 1)' : undefined}>
      <path className="sk-pip-tail" d="M14 43c-6 4-9 10-7 15 4-1 8-4 11-9z"/>
      <path className="sk-pip-body" d="M13 34c0-13 8-22 20-22 11 0 19 9 19 22 0 12-8 19-19 19-12 0-20-7-20-19z"/>
      <path className="sk-pip-belly" d="M22 38c0-7 5-12 12-12s12 5 12 12c0 7-5 11-12 11s-12-4-12-11z"/>
      <path className="sk-pip-crest" d="M24 13c-2-5 0-9 4-11 1 4 2 7 1 10M33 11c0-5 3-8 7-9-1 4-2 7-5 9"/>
      <path className="sk-pip-wing" d="M44 30c5 2 8 7 7 12-4-1-7-4-9-8z"/>
      <circle className="sk-pip-eye" cx="42" cy="30" r="2.2"/>
      <circle className="sk-pip-eye-shine" cx="42.7" cy="29.3" r=".7"/>
      <path className="sk-pip-beak" d="M50 34l9 3-9 3z"/>
      <path className="sk-pip-feet" d="M25 52v5M39 52v5M22 57h7M36 57h7"/>
      <path className="sk-pip-scarf" d="M19 27c7 4 18 4 25 0l1 4c-9 4-18 4-27 0z"/>
    </g>
  </svg>
}

function cellClasses(board: ReturnType<typeof sokobanBoard>, cell: number) {
  const classes = ['sk-cell']
  if (board.walls.has(cell)) classes.push('is-wall')
  else {
    classes.push('is-floor')
    if (board.targets.has(cell)) classes.push('is-target')
  }
  return classes.join(' ')
}

export function SokobanBoard({ content, state, onMove, onUndo, onReset, label, className, boardRef,
  disabled = false, boxSprites, facing = 'right' }: SokobanBoardProps) {
  const t = useT()
  const helpId = useId()
  const localRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; x: number; y: number } | undefined>(undefined)
  const board = sokobanBoard(content)
  const mergedRef = (node: HTMLDivElement | null) => {
    localRef.current = node
    if (typeof boardRef === 'function') boardRef(node)
    else if (boardRef) (boardRef as { current: HTMLDivElement | null }).current = node
  }
  const total = content.width * content.height
  const cells = Array.from({ length: total }, (_, cell) => cell)
  const sprites = boxSprites ?? state.boxes.map((cell, id) => ({ id, cell }))
  const boxSummary = state.boxes.map(box => t('row {row}, column {column}', {
    row: sokobanRow(box, content.width) + 1, column: sokobanColumn(box, content.width) + 1,
  })).join('; ')
  const targetSummary = [...board.targets].map(target => t('row {row}, column {column}', {
    row: sokobanRow(target, content.width) + 1, column: sokobanColumn(target, content.width) + 1,
  })).join('; ')
  const help = t('Player at row {row}, column {column}. Boxes: {boxes}. Targets: {targets}.',
    { row: sokobanRow(state.player, content.width) + 1, column: sokobanColumn(state.player, content.width) + 1,
      boxes: boxSummary, targets: targetSummary })

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return
    const direction = keyDirection(event.key)
    if (direction) {
      event.preventDefault()
      onMove(direction)
      return
    }
    if (event.key === 'Backspace' || event.key === 'Delete' || event.key === 'u' || event.key === 'U') {
      event.preventDefault()
      onUndo?.()
      return
    }
    if (event.key === 'r' || event.key === 'R') {
      event.preventDefault()
      onReset?.()
    }
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || !event.isPrimary || event.button !== 0) return
    event.preventDefault()
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }

  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (!start || start.id !== event.pointerId) return
    drag.current = undefined
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
    if (disabled) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) return
    // One gesture is one movement, no matter how far the finger travelled.
    onMove(swipeDirection(dx, dy))
  }

  function pointerCancel(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return
    drag.current = undefined
  }

  return <div ref={mergedRef} className={'sokoban-board sk-theme' + (className ? ' ' + className : '')}
    role="group" aria-label={label} aria-describedby={helpId} tabIndex={disabled ? -1 : 0}
    style={{ '--sk-cols': content.width, '--sk-rows': content.height,
      '--sk-ratio': content.width / content.height,
      aspectRatio: content.width + ' / ' + content.height } as CSSProperties}
    onKeyDown={handleKey} onPointerDown={pointerDown} onPointerUp={pointerUp}
    onPointerCancel={pointerCancel} onLostPointerCapture={pointerCancel}>
    <div className="sk-grid" aria-hidden="true">
      {cells.map(cell => <div key={cell} className={cellClasses(board, cell)}>
        {board.targets.has(cell) && <span className="sk-target"/>}
      </div>)}
    </div>
    <div className="sk-entities" aria-hidden="true">
      {sprites.map(sprite => <span key={sprite.id} className={'sk-entity sk-entity-box' +
        (board.targets.has(sprite.cell) ? ' is-home' : '')}
        style={{ '--sk-x': sokobanColumn(sprite.cell, content.width),
          '--sk-y': sokobanRow(sprite.cell, content.width) } as CSSProperties}>
        <Crate/>
      </span>)}
      <span className={'sk-entity sk-entity-pip' + (facing === 'left' ? ' is-facing-left' : '')}
        style={{ '--sk-x': sokobanColumn(state.player, content.width),
          '--sk-y': sokobanRow(state.player, content.width) } as CSSProperties}>
        <Pip facing={facing}/>
      </span>
    </div>
    <p id={helpId} className="visually-hidden">{help}</p>
  </div>
}

function keyDirection(key: string): SokobanDirection | undefined {
  switch (key) {
    case 'ArrowUp': case 'w': case 'W': return 'up'
    case 'ArrowDown': case 's': case 'S': return 'down'
    case 'ArrowLeft': case 'a': case 'A': return 'left'
    case 'ArrowRight': case 'd': case 'D': return 'right'
    default: return undefined
  }
}

export function swipeDirection(dx: number, dy: number): SokobanDirection {
  return Math.abs(dx) >= Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up'
}

/** Test/helper: the cell index a direction moves to, or undefined at an edge. */
export function sokobanTargetCell(content: SokobanContent, cell: number, direction: SokobanDirection) {
  return sokobanStep(cell, direction, content.width, content.height)
}

export { sokobanDirections }
