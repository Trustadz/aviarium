import type { LeaderboardStanding } from '../../../packages/game-sdk/src/leaderboards.js'
import { CompactStandings } from './ResultStandingsPanel.js'
import { useLayoutEffect, useRef } from 'react'
import { Check, LockKeyhole } from 'lucide-react'

export interface PackTrailStop {
  id: string
  title: string
  detail?: string
  state: 'available' | 'next' | 'solved' | 'locked'
  statusLabel?: string
  introduction?: string
  challenge?: string
  actionLabel: string
  actionName: string
  standings?: LeaderboardStanding[]
  starterTime?: string
  play: () => void
}

export function PackTrail({ stops, canPlay, scrollToStop = true, playedLevelId, returnScrollY }: {
  stops: readonly PackTrailStop[]
  canPlay: boolean
  scrollToStop?: boolean
  playedLevelId?: string
  returnScrollY?: number
}) {
  const trail = useRef<HTMLOListElement>(null)
  const playedIndex = stops.findIndex(stop => stop.id === playedLevelId)
  useLayoutEffect(() => {
    const list = trail.current
    if (!list || !scrollToStop) return
    const played = list.children[playedIndex]
    const playedCard = played?.querySelector('.pack-stop-card')
    if (playedCard) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const scrollInput = new AbortController()
      const cancelFollow = () => { if (timer !== undefined) clearTimeout(timer) }
      window.addEventListener('wheel', cancelFollow, { passive: true, signal: scrollInput.signal })
      window.addEventListener('touchstart', cancelFollow, { passive: true, signal: scrollInput.signal })
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      const frame = requestAnimationFrame(() => {
        if (returnScrollY !== undefined) window.scrollTo({ top: returnScrollY, behavior: 'instant' })
        else playedCard.scrollIntoView({ block: 'center', behavior: 'instant' })

        const next = list.querySelector('[aria-current="step"] .pack-stop-card')
        if (!next || next === playedCard) return
        const follow = () => {
          const navigation = list.parentElement?.querySelector<HTMLElement>('.pack-screen-navigation')
          const rail = list.closest('.app-shell')?.querySelector('.app-rail')
          const top = (navigation?.offsetHeight ?? 0) + 12
          const bottom = (rail && getComputedStyle(rail).position === 'fixed'
            ? rail.getBoundingClientRect().top : window.innerHeight) - 12
          const card = next.getBoundingClientRect()
          const action = next.querySelector('button')
          const bounds = action && card.height > bottom - top ? action.getBoundingClientRect() : card
          const target = bounds.top + (bounds.height - top - bottom) / 2
          window.scrollBy({ top: target, behavior: reduced ? 'instant' : 'smooth' })
        }
        if (reduced) follow()
        else timer = setTimeout(follow, 240)
      })
      return () => {
        cancelAnimationFrame(frame)
        cancelFollow()
        scrollInput.abort()
      }
    }
    const anchor = location.hash.slice(1)
    const linked = /^stop-\d+$/.test(anchor) ? list.querySelector('#' + anchor) : null
    const stop = linked ?? list.querySelector('[aria-current="step"]') ?? list.lastElementChild
    // Keep the title and chapter line in view when the trail already fits;
    // only scroll the minimum needed to reveal the current stop.
    stop?.scrollIntoView({ block: 'nearest' })
  }, [playedIndex, returnScrollY, scrollToStop])

  return <ol className="pack-trail" ref={trail} role="list">
    {stops.map((stop, index) => <li id={`stop-${index + 1}`} key={stop.id} data-state={stop.state}
      aria-current={stop.state === 'next' ? 'step' : undefined}>
      <span className="pack-stop-marker" aria-hidden="true">
        {stop.state === 'solved' ? <Check size={23}/> : stop.state === 'locked' ? <LockKeyhole size={19}/> : index + 1}
      </span>
      <div className="pack-stop-card">
        <h2>{index + 1}. {stop.title}</h2>
        {stop.introduction && <p>{stop.introduction}</p>}
        {stop.detail && <p>{stop.detail}</p>}
        {stop.challenge && <p>{stop.challenge}</p>}
        {stop.statusLabel && <p className="pack-stop-status">{stop.statusLabel}</p>}
        {stop.starterTime && <p>{stop.starterTime}</p>}
        {stop.standings && <CompactStandings rows={stop.standings}/>}
        {stop.state !== 'locked' && <button className={stop.state === 'next' ? 'primary' : 'secondary'}
          disabled={!canPlay} onClick={stop.play} aria-label={stop.actionName}>
          {stop.actionLabel}
        </button>}
      </div>
    </li>)}
  </ol>
}
