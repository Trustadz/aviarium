import { useEffect, useState } from 'react'
import type { SokobanDirection } from '../../../packages/game-sokoban/src/board.js'
import { galahSprites } from './art/sokoban/galah-sprites.js'

export const SOKOBAN_MOTION_MS = 350
const walkDuration = 165
const blockedDuration = 135
const idlePhases = ['idle', 'idleBreath', 'idleBreath', 'idle'] as const

export interface SokobanMotion {
  direction: SokobanDirection
  step: number
  reverse?: boolean
  blocked?: boolean
  pushedTo?: number
}

export function sokobanMotionDuration(motion: SokobanMotion) {
  if (motion.blocked) return blockedDuration
  return motion.pushedTo === undefined ? walkDuration : SOKOBAN_MOTION_MS
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!query) return
    setReduced(query.matches)
    const change = () => setReduced(query.matches)
    query.addEventListener?.('change', change)
    return () => query.removeEventListener?.('change', change)
  }, [])
  return reduced
}

/** Native Penpot vectors. A walk advances one stride, while a push
 * plays the contact and follow-through poses against the longer slide. */
export function Galah({ direction, motion }: {
  direction: SokobanDirection
  motion?: SokobanMotion
}) {
  const reduced = useReducedMotion()
  const [idleFrame, setIdleFrame] = useState(0)
  const [walkPose, setWalkPose] = useState('idle')

  useEffect(() => {
    if (motion || reduced) return
    const timer = window.setInterval(() => setIdleFrame(value => (value + 1) % idlePhases.length), 333)
    return () => window.clearInterval(timer)
  }, [motion, reduced])

  useEffect(() => {
    if (!motion || reduced) {
      setWalkPose('idle')
      return
    }
    const started = performance.now()
    const duration = sokobanMotionDuration(motion)
    const push = motion.pushedTo !== undefined
    const step = motion.step % 2 ? 'A' : 'B'
    let frame = 0
    const tick = () => {
      const elapsed = Math.min(1, (performance.now() - started) / duration)
      const t = motion.reverse ? 1 - elapsed : elapsed
      if (motion.blocked) {
        setWalkPose(t < .55 ? 'contact' + step : 'idle')
      } else if (push) {
        setWalkPose(t < .13 ? 'contactA' : t < .23 ? 'passA' : t < .39 ? 'contactB'
          : t < .5 ? 'passB' : t < .65 ? 'contactA' : 'idle')
      } else {
        setWalkPose(t < .34 ? 'contact' + step : t < .78 ? 'pass' + step : 'idle')
      }
      if (elapsed < 1) frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [motion, reduced])

  const pose = reduced ? 'idle' : motion ? walkPose : idlePhases[idleFrame]
  const key = 'galah-' + direction + '-' + pose
  return <svg className="sk-galah" viewBox="0 0 56 56" aria-hidden="true" focusable="false"
    data-galah={direction} data-pose={pose}>
    <g dangerouslySetInnerHTML={{ __html: galahSprites[key] }}/>
  </svg>
}

export function EggArt() {
  return <svg className="sk-egg" viewBox="0 0 56 56" aria-hidden="true" focusable="false">
    <ellipse className="sk-egg-shadow" cx="28" cy="46" rx="13" ry="2.4"/>
    <g className="sk-egg-shell">
      <path className="sk-egg-body" d="M28 11c-8 0-14 13-14 20a14 14 0 0 0 28 0c0-7-6-20-14-20z"/>
      <path className="sk-egg-shade" d="M31.4 11.8C37.8 15 42 25.3 42 31c0 7.7-6.3 14-14 14-4.9 0-9.2-2.5-11.7-6.3 3.2 2.4 6.4 3.1 10.1 3.1 7.4 0 12-5.3 12-12 0-6.1-3.1-13.6-7-18Z"/>
      <path className="sk-egg-shine" d="M22.8 18.9q-2.7 2.8-3.5 6"/>
    </g>
  </svg>
}

export function NestArt({ layer }: { layer: 'back' | 'front' }) {
  return <svg className="sk-nest-art" viewBox="0 0 56 56" aria-hidden="true" focusable="false">
    {layer === 'back' ? <>
      <ellipse className="sk-nest-shadow" cx="28" cy="34" rx="19" ry="11"/>
      <ellipse className="sk-nest-rim" cx="28" cy="31.7" rx="14.4" ry="6.3"/>
    </> : <>
      <path className="sk-nest-shadow" d="M9 34 13.6 31.7A14.4 6.3 0 0 0 42.4 31.7L47 34A19 11 0 0 1 9 34Z"/>
      <path className="sk-nest-twigs" d="M13.5 35.6q14.5 10 29 0"/>
    </>}
  </svg>
}
