import { useRef, useState, type PointerEvent } from 'react'
import type { Cell } from '../../../packages/nonograms/src/puzzles.js'

export function markValue(current: Cell, tool: Cell, value: Cell) {
  const protectedMark = tool !== 0 && current !== 0 && current !== tool
  return protectedMark ? current : value
}

export function useNonogramStroke(committed: Cell[], mode: Cell, disabled: boolean, commit: (cells: Cell[]) => void) {
  const [painted, setPainted] = useState<Cell[]>()
  const cells = painted ?? committed
  const stroke = useRef<{
    id: number; tool: Cell; value: Cell; next: Cell[]; x: number; y: number; step: number
  } | null>(null)

  function startStroke(event: PointerEvent<HTMLDivElement>) {
    const cell = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-cell]')
    if (disabled || event.button !== 0 || !event.isPrimary || stroke.current || !cell) return
    const index = Number(cell.dataset.cell)
    const value = cells[index] === mode ? 0 : mode
    const next = [...cells]
    next[index] = markValue(cells[index], mode, value)
    const { width, height } = cell.getBoundingClientRect()
    stroke.current = { id: event.pointerId, tool: mode, value, next, x: event.clientX, y: event.clientY,
      step: Math.min(width, height) / 2 }
    cell.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    setPainted(next)
  }

  function paint(event: PointerEvent<HTMLDivElement>) {
    const active = stroke.current
    if (!active || active.id !== event.pointerId) return
    const dx = event.clientX - active.x
    const dy = event.clientY - active.y
    const intervals = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(1, active.step)))
    let next = active.next
    // Sample between pointer events so a fast stroke still reaches intermediate squares.
    for (let step = 1; step <= intervals; step++) {
      const cell = document.elementFromPoint(active.x + dx * step / intervals, active.y + dy * step / intervals)
        ?.closest<HTMLButtonElement>('[data-cell]')
      if (!cell || !event.currentTarget.contains(cell)) continue
      const index = Number(cell.dataset.cell)
      const value = markValue(next[index], active.tool, active.value)
      if (next[index] === value) continue
      if (next === active.next) next = [...next]
      next[index] = value
    }
    active.x = event.clientX
    active.y = event.clientY
    if (active.next !== next) {
      active.next = next
      setPainted(next)
    }
  }

  function endStroke(event: PointerEvent<HTMLDivElement>) {
    if (event.type === 'pointerup') paint(event)
    const active = stroke.current
    if (!active || active.id !== event.pointerId) return
    stroke.current = null
    setPainted(undefined)
    if (active.next.some((value, index) => value !== committed[index])) {
      commit(active.next)
    }
  }

  return {
    cells,
    isPainting: () => stroke.current !== null,
    pointerHandlers: {
      onPointerDown: startStroke, onPointerMove: paint, onPointerUp: endStroke,
      onPointerCancel: endStroke, onLostPointerCapture: endStroke,
    },
  }
}
