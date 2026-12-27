import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type Ref } from 'react'
import {
  zipCheckpointAt, zipColumn, zipEdgeKey, zipNextCheckpoint, zipPlayableSet, zipRow,
  type ZipContent,
} from '../src/rules.js'
import type { RuntimeTranslate } from './helpers.js'

export interface ZipBoardProps {
  content: ZipContent
  path: readonly number[]
  onCell: (cell: number) => void
  /** Drag extension/backtracking. Unlike a tap, a drag may only erase by retracing the route. */
  onDragCell?: (cell: number) => void
  /** A released tap on an earlier point in the line. */
  onTapCell?: (cell: number) => void
  onDirection?: (direction: 'up' | 'down' | 'left' | 'right') => void
  onUndo?: () => void
  onReset?: () => void
  label: string
  className?: string
  boardRef?: Ref<HTMLDivElement>
  disabled?: boolean
  translate: RuntimeTranslate
}

function cellsBetween(from: number, to: number, content: ZipContent) {
  if (from === to) return []
  const playable = zipPlayableSet(content)
  const fromRow = zipRow(from, content.width)
  const fromColumn = zipColumn(from, content.width)
  const toRow = zipRow(to, content.width)
  const toColumn = zipColumn(to, content.width)
  const cells: number[] = []
  if (fromRow === toRow) {
    const step = toColumn > fromColumn ? 1 : -1
    for (let column = fromColumn + step; column !== toColumn + step; column += step) {
      const cell = fromRow * content.width + column
      if (playable.has(cell)) cells.push(cell)
    }
  } else if (fromColumn === toColumn) {
    const step = toRow > fromRow ? 1 : -1
    for (let row = fromRow + step; row !== toRow + step; row += step) {
      const cell = row * content.width + fromColumn
      if (playable.has(cell)) cells.push(cell)
    }
  } else if (playable.has(to)) {
    cells.push(to)
  }
  return cells
}

function wallStyle(wall: string, content: ZipContent): CSSProperties | undefined {
  const [left, right] = wall.split('-').map(Number)
  if (left === undefined || right === undefined) return undefined
  if (right === left + 1 && zipRow(left, content.width) === zipRow(right, content.width)) {
    return {
      left: ((zipColumn(right, content.width) / content.width) * 100) + '%',
      top: ((zipRow(left, content.width) / content.height) * 100) + '%',
      height: (100 / content.height) + '%',
    }
  }
  if (right === left + content.width) {
    return {
      left: ((zipColumn(right, content.width) / content.width) * 100) + '%',
      top: ((zipRow(right, content.width) / content.height) * 100) + '%',
      width: (100 / content.width) + '%',
    }
  }
  return undefined
}

function ZipPath({ path, width, height }: { path: readonly number[]; width: number; height: number }) {
  const [displayPath, setDisplayPath] = useState(path)
  const [length, setLength] = useState(Math.max(0, path.length - 1))
  const drawn = useRef(length)
  const previous = useRef({ path, width, height })
  const svg = useRef<SVGSVGElement>(null)

  useLayoutEffect(() => {
    const target = Math.max(0, path.length - 1)
    const before = previous.current
    previous.current = { path, width, height }
    const sameBoard = before.width === width && before.height === height
    // The new path can extend the old one, or it can be a prefix of the old
    // one after undo/reset/backtracking/hint rewinding. Both directions animate.
    const forward = sameBoard && before.path.length < path.length &&
      before.path.every((cell, index) => cell === path[index])
    const backward = sameBoard && path.length < before.path.length &&
      path.every((cell, index) => cell === before.path[index])
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const from = drawn.current
    // If a forward step follows an unfinished backward animation, start the
    // new segment at the end of the previous path instead of jumping to it.
    const beforeEnd = Math.max(0, before.path.length - 1)
    const startFrom = forward ? Math.min(from, beforeEnd) : from
    function show(value: number) {
      drawn.current = value
      setLength(value)
    }
    const immediate = !forward && !backward || motion.matches || svg.current?.closest('.reader') ||
      startFrom === target || (forward && startFrom >= target) || (backward && from < target)
    if (immediate) {
      setDisplayPath(path)
      show(target)
      return
    }
    // Draw forward on the accepted path; retract backward over the old route so
    // the removed cells remain visible until the tip reaches the new end.
    setDisplayPath(forward ? path : before.path)
    const distance = Math.abs(target - startFrom)
    const duration = Math.min(180, distance * 85 + 15)
    const start = performance.now()
    let frame = requestAnimationFrame(advance)
    function advance(now: number) {
      const progress = motion.matches ? 1 : Math.min(1, Math.max(0, (now - start) / duration))
      show(progress === 1 ? target : startFrom + progress * (target - startFrom))
      if (progress < 1) frame = requestAnimationFrame(advance)
      else if (backward) setDisplayPath(path)
    }
    return () => cancelAnimationFrame(frame)
  }, [path, width, height])

  const distance = Math.min(length, Math.max(0, displayPath.length - 1))
  const last = Math.floor(distance)
  const fraction = distance - last
  const head = displayPath[last]
  const next = displayPath[last + 1] ?? head
  const x = (cell: number) => zipColumn(cell, width) + .5
  const y = (cell: number) => zipRow(cell, width) + .5
  const points = displayPath.slice(0, last + 1).map(cell => `${x(cell)},${y(cell)}`)
  const tip = head === undefined || next === undefined ? undefined : {
    x: x(head) + fraction * (x(next) - x(head)), y: y(head) + fraction * (y(next) - y(head)),
  }
  if (fraction > 0 && tip) points.push(`${tip.x},${tip.y}`)
  const line = points.join(' ')
  return <svg ref={svg} className="zip-path" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
    {distance > 0 && <polyline className="zip-line-shadow" points={line}/>}
    {distance > 0 && <polyline className="zip-line" points={line}/>}
    {tip && <circle className="zip-line-head" cx={tip.x} cy={tip.y} r={0.17}/>}
  </svg>
}

export function ZipBoard({ content, path, onCell, onDragCell, onTapCell, onDirection, onUndo, onReset, label, className, boardRef,
  disabled = false, translate: t }: ZipBoardProps) {
  const localRef = useRef<HTMLDivElement>(null)
  const [fitWidth, setFitWidth] = useState<number>()
  const mergedRef = (node: HTMLDivElement | null) => {
    localRef.current = node
    if (typeof boardRef === 'function') boardRef(node)
    else if (boardRef) (boardRef as { current: HTMLDivElement | null }).current = node
  }
  useLayoutEffect(() => {
    const board = localRef.current
    const wrap = board?.parentElement
    if (!board || !wrap?.classList.contains('zip-board-wrap')) { setFitWidth(undefined); return }
    const play = wrap.closest<HTMLElement>('.zip-play')
    const update = () => {
      const wrapTop = wrap.getBoundingClientRect().top
      const controls = play?.querySelector<HTMLElement>('.zip-controls')
      const gap = Number.parseFloat(getComputedStyle(play ?? wrap).rowGap) || 0
      const nav = document.querySelector<HTMLElement>('.app-rail')
      const navRect = nav?.getBoundingClientRect()
      const navHeight = nav && getComputedStyle(nav).position === 'fixed' && navRect && navRect.top > innerHeight / 2
        ? innerHeight - navRect.top : 0
      const controlsHeight = controls ? controls.getBoundingClientRect().height + gap : 0
      // The play page scrolls normally in the rest of the app. For Zip, pin the
      // board area to the visible game area so a portrait board cannot force
      // the page past the viewport.
      const availableWrap = Math.max(0, innerHeight - wrapTop - controlsHeight - navHeight - 4)
      if (Math.abs(wrap.getBoundingClientRect().height - availableWrap) > 1) {
        wrap.style.height = availableWrap + 'px'
        wrap.style.flex = '0 0 ' + availableWrap + 'px'
      }
      const wrapRect = wrap.getBoundingClientRect()
      const siblings = Array.from(wrap.children).filter(element => element !== board)
      const reserved = siblings.reduce((total, element) => total + element.getBoundingClientRect().height, 0) + gap * siblings.length
      const availableHeight = Math.max(0, wrapRect.height - reserved - 1)
      // Keep a tall board from filling a whole desktop viewport. Mobile keeps
      // the full fitted height; desktop caps it to a compact board.
      const desktop = window.matchMedia('(min-width: 900px)').matches
      const fitHeight = desktop ? Math.min(availableHeight, 520) : availableHeight
      const availableWidth = Math.min(wrapRect.width, 560, fitHeight * content.width / content.height)
      const next = Math.max(0, Math.floor(availableWidth))
      setFitWidth(previous => previous === next ? previous : next)
    }
    update()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update)
    observer?.observe(wrap)
    for (const element of wrap.children) if (element !== board) observer?.observe(element)
    // The finished panel is added after completion; recompute when the wrap's
    // children change so the board and the end-game actions stay visible.
    const mutations = typeof MutationObserver === 'undefined' ? undefined
      : new MutationObserver(update)
    mutations?.observe(wrap, { childList: true })
    window.addEventListener('resize', update)
    return () => { observer?.disconnect(); mutations?.disconnect(); window.removeEventListener('resize', update) }
  }, [content.width, content.height])

  const helpId = useId()
  const drag = useRef<{ id: number; last: number; start: number; pendingTap: boolean } | undefined>(undefined)
  const playable = zipPlayableSet(content)
  const total = content.width * content.height
  const checkpoints = zipCheckpointAt(content)
  const next = zipNextCheckpoint(content, path)
  const head = path[path.length - 1]
  const onPath = new Set(path)
  const checkpointSummary = content.checkpoints.map((cell, index) =>
    t('Checkpoint {number} at row {row}, column {column}', {
      number: index + 1, row: zipRow(cell, content.width) + 1, column: zipColumn(cell, content.width) + 1,
    })).join('. ')
  const nextSummary = next <= content.checkpoints.length
    ? t('Next checkpoint {number}.', { number: next }) : t('All checkpoints reached.')

  function cellAt(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return undefined
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    if (x < 0 || x >= 1 || y < 0 || y >= 1) return undefined
    const column = Math.min(content.width - 1, Math.max(0, Math.floor(x * content.width)))
    const row = Math.min(content.height - 1, Math.max(0, Math.floor(y * content.height)))
    const cell = row * content.width + column
    return playable.has(cell) ? cell : undefined
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || !event.isPrimary || event.button !== 0) return
    event.preventDefault()
    event.currentTarget.focus()
    const cell = cellAt(event)
    if (cell === undefined) return
    event.currentTarget.setPointerCapture(event.pointerId)
    // Starting on an earlier point is a tap-to-jump, not a drag. Wait for the
    // release so a drag that starts there cannot silently truncate the line.
    const pendingTap = onPath.has(cell) && cell !== head
    drag.current = { id: event.pointerId, last: cell, start: cell, pendingTap }
    if (!pendingTap) (onDragCell ?? onCell)(cell)
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const state = drag.current
    if (!state || state.id !== event.pointerId || disabled) return
    const cell = cellAt(event)
    if (cell === undefined || cell === state.last) return
    if (state.pendingTap) {
      // A drag from an earlier point is ignored; the player must release and tap.
      if (cell !== state.start) state.pendingTap = false
      return
    }
    for (const item of cellsBetween(state.last, cell, content)) (onDragCell ?? onCell)(item)
    state.last = cell
  }

  function pointerEnd(event: PointerEvent<HTMLDivElement>, allowTap: boolean) {
    const state = drag.current
    if (state?.id !== event.pointerId) return
    drag.current = undefined
    if (state.pendingTap && allowTap && onTapCell) onTapCell(state.start)
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      onUndo?.()
      return
    }
    if (event.key === 'r' || event.key === 'R') {
      event.preventDefault()
      onReset?.()
      return
    }
    const direction = event.key === 'ArrowUp' ? 'up' : event.key === 'ArrowDown' ? 'down'
      : event.key === 'ArrowLeft' ? 'left' : event.key === 'ArrowRight' ? 'right' : undefined
    if (!direction) return
    event.preventDefault()
    if (onDirection) { onDirection(direction); return }
    // Fallback for a board rendered without an owner-supplied direction handler.
    const current = path[path.length - 1]
    if (current === undefined) return
    const row = zipRow(current, content.width)
    const column = zipColumn(current, content.width)
    let target: number | undefined
    if (direction === 'up' && row > 0) target = current - content.width
    else if (direction === 'down' && row + 1 < content.height) target = current + content.width
    else if (direction === 'left' && column > 0) target = current - 1
    else if (direction === 'right' && column + 1 < content.width) target = current + 1
    if (target !== undefined && playable.has(target)) onCell(target)
  }

  return <div ref={mergedRef} className={'zip-board' + (className ? ' ' + className : '')}
    role="group" aria-label={label} aria-describedby={helpId} aria-disabled={disabled || undefined}
    tabIndex={disabled ? -1 : 0}
    style={{ '--zip-columns': content.width, '--zip-rows': content.height,
      ...(fitWidth ? { width: fitWidth + 'px' } : {}),
      '--zip-line-width': `${1.7 / content.width}px`,
      '--zip-line-shadow-width': `${2.15 / content.width}px`,
      '--zip-reader-line-width': `${2 / content.width}px`,
      aspectRatio: content.width + ' / ' + content.height } as CSSProperties}
    onKeyDown={keyboard} onPointerDown={pointerDown} onPointerMove={pointerMove}
    onPointerUp={event => pointerEnd(event, true)} onPointerCancel={event => pointerEnd(event, false)}
    onLostPointerCapture={event => pointerEnd(event, false)}>
    <div className="zip-board-tiles" aria-hidden="true">
      {Array.from({ length: total }, (_, index) => <span key={index}
        className={'zip-tile ' + (playable.has(index) ? 'is-playable' : 'is-void')}/>)}
    </div>
    <div className="zip-cells" aria-hidden="true">
      {Array.from({ length: total }, (_, index) => {
        if (!playable.has(index)) return <div key={index} className="zip-cell is-void"/>
        const number = checkpoints.get(index)
        const classes = 'zip-cell' +
          (onPath.has(index) ? ' is-path' : '') +
          (head === index ? ' is-head' : '') +
          (number !== undefined && number === next ? ' is-next-checkpoint' : '')
        return <div key={index} className={classes} data-cell={index}>
          {number !== undefined && <span className={'zip-checkpoint' +
            (onPath.has(index) ? ' is-visited' : '') +
            (number === 1 ? ' is-start' : '') + (number === next ? ' is-next' : '')}
            data-number={number}>{number}</span>}
        </div>
      })}
    </div>
    <ZipPath path={path} width={content.width} height={content.height}/>
    <div className="zip-walls" aria-hidden="true">
      {content.walls.map(wall => {
        const style = wallStyle(wall, content)
        if (!style) return null
        const vertical = style.height !== undefined
        return <span key={wall} className={'zip-wall' + (vertical ? ' is-vertical' : ' is-horizontal')}
          style={style}/>
      })}
    </div>
    <p id={helpId} className="visually-hidden">{checkpointSummary} {nextSummary}</p>
  </div>
}

export { cellsBetween }
