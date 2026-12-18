import { useEffect, useId, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type Ref } from 'react'
import {
  sokobanBoard, sokobanColumn, sokobanDirections, sokobanRow, sokobanStep,
  type SokobanBoxSprite, type SokobanContent, type SokobanDirection, type SokobanState,
} from '../../src/board.js'
import { EggArt, Galah, NestArt, SOKOBAN_MOTION_MS, type SokobanMotion } from './SokobanArt.js'
import { SokobanSprite } from './SokobanSprite.js'
import { SokobanTerrain } from './SokobanTerrain.js'

export interface SokobanBoardProps {
  content: SokobanContent
  state: SokobanState
  onMove: (direction: SokobanDirection) => void
  onUndo?: () => void
  onReset?: () => void
  translate: (message: string, values?: Record<string, string | number>) => string
  label: string
  className?: string
  boardRef?: Ref<HTMLDivElement>
  disabled?: boolean
  /** Stable egg identities keep a pushed egg sliding instead of fading. */
  boxSprites?: readonly SokobanBoxSprite[]
  facing?: SokobanDirection
  motion?: SokobanMotion
}

export function SokobanBoard({ content, state, onMove, onUndo, onReset, label, className, boardRef,
  disabled = false, boxSprites, facing = 'right', motion, translate }: SokobanBoardProps) {
  const t = translate
  const helpId = useId()
  const localRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; x: number; y: number; handled?: true } | undefined>(undefined)
  const moveRef = useRef(onMove)
  const disabledRef = useRef(disabled)
  moveRef.current = onMove
  disabledRef.current = disabled
  const board = sokobanBoard(content)
  const mergedRef = (node: HTMLDivElement | null) => {
    localRef.current = node
    if (typeof boardRef === 'function') boardRef(node)
    else if (boardRef) (boardRef as { current: HTMLDivElement | null }).current = node
  }
  const total = content.width * content.height
  const cells = Array.from({ length: total }, (_, cell) => cell)
  const sprites = boxSprites ?? state.boxes.map((cell, id) => ({ id, cell }))
  const rewindFrom = motion?.reverse && motion.pushedTo !== undefined
    ? sokobanStep(motion.pushedTo, motion.direction, content.width, content.height) : undefined
  const eggSummary = state.boxes.map(box => t('row {row}, column {column}', {
    row: sokobanRow(box, content.width) + 1, column: sokobanColumn(box, content.width) + 1,
  })).join('; ')
  const nestSummary = [...board.targets].map(target => t('row {row}, column {column}', {
    row: sokobanRow(target, content.width) + 1, column: sokobanColumn(target, content.width) + 1,
  })).join('; ')
  const help = t('Player at row {row}, column {column}. Eggs: {eggs}. Nests: {nests}.',
    { row: sokobanRow(state.player, content.width) + 1, column: sokobanColumn(state.player, content.width) + 1,
      eggs: eggSummary, nests: nestSummary })

  useEffect(() => {
    // Track a board gesture on the document after it starts, so a swipe that
    // leaves the board still completes. Pointer capture is not used because
    // some iOS versions drop it when it is set on a parent of the
    // pointerdown target.
    const handleMove = (event: PointerEvent) => {
      const start = drag.current
      if (!start || start.id !== event.pointerId || start.handled || disabledRef.current) return
      const direction = swipeDirection(event.clientX - start.x, event.clientY - start.y)
      if (!direction) return
      start.handled = true
      moveRef.current(direction)
    }
    const finish = (event: PointerEvent) => {
      handleMove(event)
      if (drag.current?.id === event.pointerId) drag.current = undefined
    }
    const cancel = (event: PointerEvent) => {
      if (drag.current?.id === event.pointerId) drag.current = undefined
    }
    document.addEventListener('pointermove', handleMove, true)
    document.addEventListener('pointerup', finish, true)
    document.addEventListener('pointercancel', cancel, true)
    return () => {
      document.removeEventListener('pointermove', handleMove, true)
      document.removeEventListener('pointerup', finish, true)
      document.removeEventListener('pointercancel', cancel, true)
    }
  }, [])

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return
    const direction = keyDirection(event.key)
    const undo = ['Backspace', 'Delete', 'u', 'U'].includes(event.key)
    const reset = event.key === 'r' || event.key === 'R'
    if (!direction && !undo && !reset) return
    event.preventDefault()
    if (event.repeat) return
    if (direction) onMove(direction)
    else if (undo) onUndo?.()
    else onReset?.()
  }

  function pointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (disabled || !event.isPrimary || event.button !== 0) return
    event.preventDefault()
    event.currentTarget.focus()
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }

  return <div ref={mergedRef} className={'sokoban-board sk-theme' + (className ? ' ' + className : '')}
    role="group" aria-label={label} aria-describedby={helpId} tabIndex={disabled ? -1 : 0}
    style={{ '--sk-cols': content.width, '--sk-rows': content.height,
      '--sk-ratio': content.width / content.height,
      '--sk-nest-delay': `${SOKOBAN_MOTION_MS - 140}ms`,
      aspectRatio: content.width + ' / ' + content.height } as CSSProperties}
    onKeyDown={handleKey} onPointerDown={pointerDown}>
    <SokobanTerrain content={content}/>
    <div className="sk-grid" aria-hidden="true">
      {cells.map(cell => <div key={cell} className={board.walls.has(cell) ? 'sk-cell is-wall' : 'sk-cell is-floor'}/>)}
    </div>
    <div className="sk-entities" aria-hidden="true">
      {[...board.targets].flatMap(cell => {
        const style = { '--sk-x': sokobanColumn(cell, content.width),
          '--sk-y': sokobanRow(cell, content.width) } as CSSProperties
        const settle = rewindFrom === cell ? ' is-rewinding'
          : !motion?.reverse && motion?.pushedTo === cell ? ' is-filling' : ''
        return (['back', 'front'] as const).map(layer =>
          <span key={`${cell}-${layer}`} className={`sk-entity sk-nest sk-nest-${layer}${settle}`} style={style}>
            <NestArt layer={layer}/>
          </span>)
      })}
      {sprites.map(sprite => <SokobanSprite key={sprite.id} kind="egg"
        column={sokobanColumn(sprite.cell, content.width)} row={sokobanRow(sprite.cell, content.width)}
        home={board.targets.has(sprite.cell)} pushed={motion?.pushedTo === sprite.cell} motion={motion}>
        <EggArt/>
      </SokobanSprite>)}
      <SokobanSprite kind="galah" column={sokobanColumn(state.player, content.width)}
        row={sokobanRow(state.player, content.width)} motion={motion}>
        <Galah direction={facing} motion={motion}/>
      </SokobanSprite>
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

export function swipeDirection(dx: number, dy: number): SokobanDirection | undefined {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return
  return Math.abs(dx) >= Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up'
}

/** Test/helper: the cell index a direction moves to, or undefined at an edge. */
export function sokobanTargetCell(content: SokobanContent, cell: number, direction: SokobanDirection) {
  return sokobanStep(cell, direction, content.width, content.height)
}

export { sokobanDirections }
