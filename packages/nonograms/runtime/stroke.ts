import { useRef, useState, type PointerEvent } from 'react'

/**
 * Apply a mark tool without overwriting a different kind of mark.
 *
 * Color boards use the same integer board as monochrome boards: 0 is unmarked,
 * 1 is a blank mark, and 2+ is a palette slot. `recolor` lets one color replace
 * another while still leaving blank marks and other tools alone.
 */
export function markValue(current: number, tool: number, value: number, recolor = false) {
  const recolorable = recolor && tool >= 2 && current >= 2
  const protectedMark = tool !== 0 && current !== 0 && current !== tool && !recolorable
  return protectedMark ? current : value
}

/**
 * Pointer stroke for the Nonogram board and the practice example. A stroke
 * paints every square under the pointer and commits once on release; starting
 * on a matching mark clears it. Keyboard and click moves stay outside the hook.
 */
export function useNonogramStroke(committed: number[], mode: number, disabled: boolean,
  commit: (cells: number[]) => void, recolor = false) {
  const [painted, setPainted] = useState<number[]>()
  const cells = painted ?? committed
  const stroke = useRef<{
    id: number; tool: number; value: number; next: number[]; x: number; y: number; step: number
  } | null>(null)

  function startStroke(event: PointerEvent<HTMLDivElement>) {
    const cell = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-cell]')
    if (disabled || event.button !== 0 || !event.isPrimary || stroke.current || !cell) return
    const index = Number(cell.dataset.cell)
    const value = cells[index] === mode ? 0 : mode
    const next = [...cells]
    next[index] = markValue(cells[index], mode, value, recolor)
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
      const value = markValue(next[index], active.tool, active.value, recolor)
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
