import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type Ref } from 'react'
import {
  boardFromTiles, moveTiles, spawnTile, tilesFromBoard,
  type Board, type Direction, type Tile,
} from '../src/rules.js'
import type { RuntimeTranslate } from './helpers.js'

// Keep these in step with the --twenty48-* variables in twenty48.css.
const slideMs = 180
const spawnMs = 200
const popMs = 320
// A new tile appears in the last tenth of the slide, once the board has settled.
const spawnDelayMs = Math.round(slideMs * 0.9)
const resolveAfterMs = slideMs + 20

function settledTiles(tiles: readonly Tile[]) {
  return tiles.map(tile => ({ ...tile, value: tile.nextValue ?? tile.value, nextValue: undefined,
    merged: false, spawned: false })).filter(tile => !tile.removing)
}

const keyDirections: Record<string, Direction> = {
  ArrowUp: 0, w: 0, W: 0,
  ArrowRight: 1, d: 1, D: 1,
  ArrowDown: 2, s: 2, S: 2,
  ArrowLeft: 3, a: 3, A: 3,
}

export function handleTwenty48Key(event: KeyboardEvent, move: (direction: Direction) => void) {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  const direction = keyDirections[event.key]
  if (direction === undefined) return
  event.preventDefault()
  move(direction)
}

export function useTwenty48Tiles(initial: readonly Tile[]) {
  const [tiles, setTiles] = useState(initial)
  const tilesRef = useRef(tiles)
  const nextId = useRef(Math.max(0, ...initial.map(tile => tile.id)) + 1)
  const resolveTimer = useRef<number | undefined>(undefined)
  const flagsTimer = useRef<number | undefined>(undefined)

  useEffect(() => clearMotion, [])

  function showTiles(next: readonly Tile[]) {
    tilesRef.current = next
    setTiles(next)
  }

  function clearMotion() {
    if (resolveTimer.current) window.clearTimeout(resolveTimer.current)
    if (flagsTimer.current) window.clearTimeout(flagsTimer.current)
    resolveTimer.current = undefined
    flagsTimer.current = undefined
  }

  function slide(direction: Direction, random: () => number) {
    clearMotion()
    const hasMotion = tilesRef.current.some(tile =>
      tile.nextValue !== undefined || tile.removing || tile.merged || tile.spawned)
    if (hasMotion) showTiles(settledTiles(tilesRef.current))
    const moved = moveTiles(tilesRef.current, direction)
    if (!moved.moved) return undefined
    const spawn = spawnTile(boardFromTiles(moved.tiles), random)
    const nextTiles = [...moved.tiles, { ...spawn.tile, id: nextId.current++ }]
    showTiles(nextTiles)
    const hasPendingMerge = nextTiles.some(tile => tile.nextValue !== undefined)
    if (hasPendingMerge) {
      resolveTimer.current = window.setTimeout(() => {
        resolveTimer.current = undefined
        showTiles(tilesRef.current.filter(tile => !tile.removing).map(tile => tile.nextValue !== undefined
          ? { ...tile, value: tile.nextValue, nextValue: undefined, merged: true }
          : tile))
        flagsTimer.current = window.setTimeout(() => {
          flagsTimer.current = undefined
          showTiles(settledTiles(tilesRef.current))
        }, popMs)
      }, resolveAfterMs)
    } else {
      flagsTimer.current = window.setTimeout(() => {
        flagsTimer.current = undefined
        showTiles(settledTiles(tilesRef.current))
      }, spawnDelayMs + spawnMs)
    }
    return { board: spawn.board, gain: moved.gain, reached2048: moved.reached2048,
      mergeAnimationMs: hasPendingMerge ? resolveAfterMs + popMs : 0 }
  }

  /** Finish any in-flight tile motion at the board the save already holds. */
  function settle() {
    clearMotion()
    showTiles(settledTiles(tilesRef.current))
  }

  /** Replace the visual tiles without motion, for test completion. */
  function replace(board: Board) {
    clearMotion()
    const next = tilesFromBoard(board, nextId.current)
    nextId.current += next.length
    showTiles(next)
  }

  function reset() {
    clearMotion()
    showTiles(initial.map(tile => ({ ...tile, id: nextId.current++ })))
  }

  return { tiles, slide, settle, replace, reset }
}

export function Twenty48Board({ tiles, label, move, className, boardRef, onKeyDown, describeTiles, translate,
  disabled = false }: {
  tiles: readonly Tile[]
  label: string
  move: (direction: Direction) => void
  className?: string
  boardRef?: Ref<HTMLDivElement>
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void
  describeTiles?: boolean
  translate?: RuntimeTranslate
  disabled?: boolean
}) {
  const drag = useRef<{ id: number; x: number; y: number } | undefined>(undefined)
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || !event.isPrimary || event.button !== 0) return
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    drag.current = undefined
    if (disabled || !start || start.id !== event.pointerId) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return
    move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0))
  }

  return <div ref={boardRef} className={className ? 'twenty48-board ' + className : 'twenty48-board'}
    role="group" aria-label={label} aria-disabled={disabled || undefined}
    style={{ '--twenty48-spawn-delay': `${spawnDelayMs}ms` } as CSSProperties}
    tabIndex={disabled ? -1 : 0} onKeyDown={onKeyDown} onPointerDown={pointerDown} onPointerUp={pointerUp}
    onPointerCancel={() => { drag.current = undefined }} onLostPointerCapture={() => { drag.current = undefined }}>
    <div className="twenty48-empty" aria-hidden="true">
      {Array.from({ length: 16 }, (_, index) => <span key={index}/>)}
    </div>
    {[...tiles].sort((left, right) => left.id - right.id).map(tile => {
      const classes = 'twenty48-tile' + (tile.merged ? ' is-merged' : '') +
        (tile.spawned ? ' is-spawned' : '') + (tile.removing ? ' is-removing' : '')
      const description = describeTiles && translate && !tile.removing
        ? translate('Row {row}, column {column}, {value}', { row: tile.row + 1, column: tile.col + 1, value: tile.value })
        : undefined
      return <div key={tile.id} className={classes} data-value={tile.value}
        style={{ left: `${tile.col * 25}%`, top: `${tile.row * 25}%` }}>
        <span role={description ? 'img' : undefined} aria-hidden={describeTiles && tile.removing ? true : undefined}
          aria-label={description}>{tile.value}</span>
      </div>
    })}
  </div>
}
