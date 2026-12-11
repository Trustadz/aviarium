import { useId, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type Ref } from 'react'
import {
  sokobanBoard, sokobanColumn, sokobanDirections, sokobanRow, sokobanStep,
  type SokobanBoxSprite, type SokobanContent, type SokobanDirection, type SokobanState,
} from '../../../packages/game-sokoban/src/board.js'
import { EggArt, Galah, NestArt, type SokobanMotion } from './SokobanArt.js'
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
  /** Stable egg identities keep a pushed egg sliding instead of fading. */
  boxSprites?: readonly SokobanBoxSprite[]
  facing?: SokobanDirection
  motion?: SokobanMotion
}

function cellClasses(board: ReturnType<typeof sokobanBoard>, cell: number, width: number, height: number) {
  const classes = ['sk-cell']
  if (board.walls.has(cell)) {
    classes.push('is-wall')
    const row = Math.floor(cell / width)
    const column = cell % width
    if (row > 0 && row < height - 1 && column > 0 && column < width - 1) {
      classes.push('is-inner-wall')
      if (column === width - 2) classes.push('is-wall-attached-right')
      else if (column === 1) classes.push('is-wall-attached-left')
      else if (row === 1) classes.push('is-wall-attached-top')
      else if (row === height - 2) classes.push('is-wall-attached-bottom')
    }
  }
  else {
    classes.push('is-floor')
    if (board.targets.has(cell)) classes.push('is-target')
  }
  return classes.join(' ')
}

export function SokobanBoard({ content, state, onMove, onUndo, onReset, label, className, boardRef,
  disabled = false, boxSprites, facing = 'right', motion }: SokobanBoardProps) {
  const t = useT()
  const helpId = useId()
  const localRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; x: number; y: number } | undefined>(undefined)
  const board = sokobanBoard(content)
  const attachedWalls = [...board.walls].flatMap(cell => {
    const row = Math.floor(cell / content.width)
    const column = cell % content.width
    if (row <= 0 || row >= content.height - 1 || column <= 0 || column >= content.width - 1) return []
    const side = column === content.width - 2 ? 'right'
      : column === 1 ? 'left'
        : row === 1 ? 'top'
          : row === content.height - 2 ? 'bottom' : undefined
    return side ? [{ cell, side, row, column }] : []
  })
  const mergedRef = (node: HTMLDivElement | null) => {
    localRef.current = node
    if (typeof boardRef === 'function') boardRef(node)
    else if (boardRef) (boardRef as { current: HTMLDivElement | null }).current = node
  }
  const total = content.width * content.height
  const cells = Array.from({ length: total }, (_, cell) => cell)
  const sprites = boxSprites ?? state.boxes.map((cell, id) => ({ id, cell }))
  const eggs = new Set(state.boxes)
  const eggSummary = state.boxes.map(box => t('row {row}, column {column}', {
    row: sokobanRow(box, content.width) + 1, column: sokobanColumn(box, content.width) + 1,
  })).join('; ')
  const nestSummary = [...board.targets].map(target => t('row {row}, column {column}', {
    row: sokobanRow(target, content.width) + 1, column: sokobanColumn(target, content.width) + 1,
  })).join('; ')
  const help = t('Player at row {row}, column {column}. Eggs: {eggs}. Nests: {nests}.',
    { row: sokobanRow(state.player, content.width) + 1, column: sokobanColumn(state.player, content.width) + 1,
      eggs: eggSummary, nests: nestSummary })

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
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return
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
    <div className="sk-floor-backdrop" aria-hidden="true"/>
    <div className="sk-grid" aria-hidden="true">
      {cells.map(cell => <div key={cell} className={cellClasses(board, cell, content.width, content.height)}>
        {board.targets.has(cell) && <span className={'sk-nest' + (eggs.has(cell) ? ' is-filled' : '')}>
          <NestArt/>
        </span>}
      </div>)}
    </div>
    <div className="sk-walls" aria-hidden="true">
      {attachedWalls.map(wall => {
        const x = wall.side === 'left' ? wall.column - 1 : wall.column
        const y = wall.side === 'top' ? wall.row - 1 : wall.row
        const width = wall.side === 'left' || wall.side === 'right' ? 2 : 1
        const height = wall.side === 'top' || wall.side === 'bottom' ? 2 : 1
        return <span key={wall.cell} className={'sk-wall-attached is-' + wall.side}
          style={{ left: `${x / content.width * 100}%`, top: `${y / content.height * 100}%`,
            width: `${width / content.width * 100}%`, height: `${height / content.height * 100}%` } as CSSProperties}/>
      })}
    </div>
    <div className="sk-entities" aria-hidden="true">
      {sprites.map(sprite => {
        const pushed = motion?.pushedTo === sprite.cell
        const [dx, dy] = motion ? directionDelta(motion.direction) : [0, 0]
        return <span key={sprite.id} className={'sk-entity sk-entity-egg' +
          (board.targets.has(sprite.cell) ? ' is-home' : '') +
          (pushed ? ' is-pushed' : '')}
          style={{ '--sk-x': sokobanColumn(sprite.cell, content.width),
            '--sk-y': sokobanRow(sprite.cell, content.width) } as CSSProperties}>
          <span key={pushed ? motion?.id : 'idle'}
            className={'sk-motion-layer' + (pushed ? ' sk-egg-motion' : '')}
            style={{ '--sk-dx': pushed ? -dx : 0, '--sk-dy': pushed ? -dy : 0,
              '--sk-lean': pushed ? `${-dx * 12}deg` : '0deg',
              '--sk-sx': pushed && !dx ? 1.055 : 1,
              '--sk-sy': pushed && !dx ? .925 : 1 } as CSSProperties}>
            <EggArt/>
          </span>
        </span>
      })}
      <span className={'sk-entity sk-entity-galah' + (motion ? ' is-moving' : '')}
        style={{ '--sk-x': sokobanColumn(state.player, content.width),
          '--sk-y': sokobanRow(state.player, content.width) } as CSSProperties}>
        <span key={motion?.id ?? 'idle'}
          className={'sk-motion-layer' + (motion ? ' sk-galah-motion' : '')}
          style={{ '--sk-dx': motion ? -directionDelta(motion.direction)[0] : 0,
            '--sk-dy': motion ? -directionDelta(motion.direction)[1] : 0 } as CSSProperties}>
          <Galah direction={facing} moving={Boolean(motion)} motionId={motion?.id}/>
        </span>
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

function directionDelta(direction: SokobanDirection): [number, number] {
  switch (direction) {
    case 'left': return [-1, 0]
    case 'right': return [1, 0]
    case 'up': return [0, -1]
    case 'down': return [0, 1]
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
