import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import type { SokobanDirection } from '../../../packages/game-sokoban/src/board.js'
import { sokobanMotionDuration, type SokobanMotion } from './SokobanArt.js'

type Point = readonly [number, number]
const pushback: Record<SokobanDirection, Point> = {
  left: [-.14, 0], right: [.14, 0], up: [0, -.14], down: [0, .14],
}
const contactEasing = 'cubic-bezier(.33,.25,.68,.8)'

export function SokobanSprite({ column, row, kind, home, pushed, motion, children }: {
  column: number
  row: number
  kind: 'egg' | 'galah'
  home?: boolean
  pushed?: boolean
  motion?: SokobanMotion
  children: ReactNode
}) {
  const layer = useRef<HTMLSpanElement>(null)
  const previous = useRef<Point>([column, row])
  const animations = useRef<Animation[]>([])

  useLayoutEffect(() => {
    const [oldColumn, oldRow] = previous.current
    previous.current = [column, row]
    const element = layer.current
    const blocked = kind === 'galah' && motion?.blocked
    if (!element || (!blocked && oldColumn === column && oldRow === row)) return

    // The logical cell is already current. Retarget from the rendered position
    // so an arrow press during an animation never jumps to the last cell.
    const shell = pushed && element.querySelector<SVGGElement>('.sk-egg-shell')
    const shellTransform = shell ? getComputedStyle(shell).transform : 'none'
    const transform = getComputedStyle(element).transform
    const bounds = element.getBoundingClientRect()
    const offset = transform === 'none' ? undefined : new DOMMatrixReadOnly(transform)
    const from: Point = [oldColumn - column + (offset?.m41 ?? 0) / bounds.width,
      oldRow - row + (offset?.m42 ?? 0) / bounds.height]
    for (const animation of animations.current) animation.cancel()
    animations.current = []
    if (!motion || !bounds.width || !bounds.height || !element.animate ||
      element.closest('.app.reader') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const frame = (distance: number, offset: number, easing = 'linear'): Keyframe => {
      // The layer is anchored to the destination cell in either direction.
      // Swap endpoints before playing the same forward timeline in reverse.
      const shift = (motion.reverse ? 1 - distance : distance) * 100
      return { transform: `translate(${from[0] * shift}%, ${from[1] * shift}%)`, offset, easing }
    }
    const timing: KeyframeAnimationOptions = {
      duration: sokobanMotionDuration(motion),
      direction: motion.reverse ? 'reverse' : 'normal',
    }
    if (blocked) {
      const [x, y] = pushback[motion.direction]
      animations.current.push(element.animate([
        frame(1, 0, 'ease-out'),
        { transform: `translate(${x * 100}%, ${y * 100}%)`, offset: .42, easing: 'cubic-bezier(.15,.55,.3,1)' },
        frame(0, 1),
      ], timing))
      return
    }
    const isPush = motion.pushedTo !== undefined
    const horizontal = motion.direction === 'left' || motion.direction === 'right'
    const contact = horizontal ? .60 : .67
    const walk = [frame(1, 0, 'ease-out'), frame(0, 1)]
    const pushGalah = [
      frame(1, 0, 'cubic-bezier(.3,.2,.64,.78)'),
      frame(contact, .24, contactEasing),
      frame(contact - .34, .55, 'ease-out'), frame(0, .9), frame(0, 1),
    ]
    const pushEgg = [
      frame(1, 0), frame(1, .24, contactEasing),
      frame(.66, .55, 'ease-out'), frame(0, 1),
    ]
    const positions = kind === 'galah' && isPush ? pushGalah : pushed ? pushEgg : walk
    animations.current.push(element.animate(positions, timing))
    if (shell) {
      const lean = motion.direction === 'right' ? -12 : 12
      const neutral = 'rotate(0deg) scale(1, 1)'
      const contactPose = horizontal ? `rotate(${lean}deg) scale(1, 1)` : 'rotate(0deg) scale(1.055, .925)'
      const travelPose = horizontal ? `rotate(${lean * 5 / 12}deg) scale(1, 1)` : 'rotate(0deg) scale(.99, 1.015)'
      const start = shellTransform === 'none' ? neutral : shellTransform
      animations.current.push(shell.animate([
        { transform: motion.reverse ? neutral : start, offset: 0 },
        { transform: neutral, offset: .2, easing: 'ease-out' },
        { transform: contactPose, offset: .34, easing: 'ease-in-out' },
        { transform: travelPose, offset: .58, easing: 'ease-out' },
        { transform: motion.reverse ? start : neutral, offset: 1 },
      ], timing))
    }
  }, [column, row, kind, pushed, motion])

  useLayoutEffect(() => () => {
    for (const animation of animations.current) animation.cancel()
  }, [])

  return <span className={`sk-entity sk-entity-${kind}` + (home ? ' is-home' : '')}
    style={{ '--sk-x': column, '--sk-y': row } as CSSProperties}>
    <span ref={layer} className="sk-motion-layer">{children}</span>
  </span>
}
