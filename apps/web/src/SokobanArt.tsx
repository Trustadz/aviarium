import { useEffect, useState } from 'react'
import type { SokobanDirection } from '../../../packages/game-sokoban/src/board.js'
import { galahSprites } from './art/sokoban/galah-sprites.js'

/** The preview's push animation is 690 ms; movement and walk must share it. */
export const SOKOBAN_MOTION_MS = 690
const idlePhases = ['idle', 'idleBreath', 'idleBreath', 'idle'] as const

export interface SokobanMotion {
  direction: SokobanDirection
  id: number
  pushedTo?: number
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

/**
 * The galah's native vector walk cycle. Frames come from the supplied Penpot
 * sprite sheet; walking uses four 120 ms contact/pass poses, while idle swaps
 * between the resting pose and its breathing frame.
 */
export function Galah({ direction, moving, motionId }: {
  direction: SokobanDirection
  moving: boolean
  motionId?: number
}) {
  const reduced = useReducedMotion()
  const [idleFrame, setIdleFrame] = useState(0)
  const [walkPose, setWalkPose] = useState('idle')

  useEffect(() => {
    if (moving || reduced) return
    const timer = window.setInterval(() => setIdleFrame(value => (value + 1) % idlePhases.length), 333)
    return () => window.clearInterval(timer)
  }, [moving, reduced])

  useEffect(() => {
    if (!moving || reduced) {
      setWalkPose('idle')
      return
    }
    const started = performance.now()
    let frame = 0
    const tick = () => {
      const t = Math.min(1, (performance.now() - started) / SOKOBAN_MOTION_MS)
      setWalkPose(t < .13 ? 'contactA'
        : t < .23 ? 'passA'
          : t < .39 ? 'contactB'
            : t < .5 ? 'passB'
              : t < .65 ? 'contactA' : 'idle')
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [moving, motionId, reduced])

  const pose = moving && !reduced ? walkPose : idlePhases[idleFrame]
  const key = 'galah-' + direction + '-' + pose
  return <svg className="sk-galah" viewBox="0 0 56 56" aria-hidden="true" focusable="false"
    data-galah={direction} data-pose={pose}>
    <g dangerouslySetInnerHTML={{ __html: galahSprites[key] }}/>
  </svg>
}

export function EggArt() {
  return <svg className="sk-egg" viewBox="0 0 56 56" aria-hidden="true" focusable="false">
    <ellipse className="sk-egg-shadow" cx="28" cy="46" rx="13" ry="2.4"/>
    <path className="sk-egg-body" d="M28 11c-8 0-14 13-14 20a14 14 0 0 0 28 0c0-7-6-20-14-20z"/>
    <path className="sk-egg-shade" d="M31.4 11.8C37.8 15 42 25.3 42 31c0 7.7-6.3 14-14 14-4.9 0-9.2-2.5-11.7-6.3 3.2 2.4 6.4 3.1 10.1 3.1 7.4 0 12-5.3 12-12 0-6.1-3.1-13.6-7-18Z"/>
    <path className="sk-egg-shine" d="M22.8 18.9q-2.7 2.8-3.5 6"/>
  </svg>
}

export function NestArt() {
  return <svg className="sk-nest-art" viewBox="0 0 56 56" aria-hidden="true" focusable="false">
    <ellipse className="sk-nest-shadow" cx="28" cy="34" rx="19" ry="11"/>
    <ellipse className="sk-nest-rim" cx="28" cy="31.7" rx="14.4" ry="6.3"/>
    <path className="sk-nest-twigs" d="M13.5 35.6q14.5 10 29 0"/>
  </svg>
}
