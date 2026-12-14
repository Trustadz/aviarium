import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type Ref } from 'react'
import { ArrowRight, X } from 'lucide-react'
import { packCover, type PackRevision } from '../../../packages/game-sdk/src/packs.js'
import { starterPack } from '../../../packages/nonograms/src/puzzles.js'
import challengeArt from './art/daily-challenges.webp'
import minesweeperHeroLight from './art/minesweeper-hero-light.png'
import minesweeperHeroDark from './art/minesweeper-hero-dark.png'
import minesweeperHeroMobileLight from './art/minesweeper-hero-mobile-light.png'
import minesweeperHeroMobileDark from './art/minesweeper-hero-mobile-dark.png'
import type { WebGame } from './game-web.js'
import { useT } from './i18n.js'
import type { Message } from './messages.js'
import { findGame } from './registry.js'

interface FeaturedSlide {
  id: string
  game: string
  title?: Message
  label: Message
  description: Message
}

// New announcements go first. IDs identify announcements, independently of the game.
const featuredSlides: readonly FeaturedSlide[] = [
  {
    // A new announcement ID re-shows Zip's hero after promotion even when the
    // beta announcement was dismissed on this device.
    id: 'zip-launch', game: 'zip', label: 'New in Aviarium',
    description: 'Connect the numbers in order and fill every square.',
  },
  {
    id: 'minesweeper-launch', game: 'minesweeper', label: 'New in Aviarium',
    description: 'Read the clues. Flag the mines. Clear the board.',
  },
  {
    id: 'daily-challenges-launch', game: 'challenges', title: 'Daily challenges', label: 'New in Aviarium',
    description: 'A fresh set of puzzles to solve before the next reset.',
  },
  {
    id: 'nonograms-launch', game: 'nonograms', label: 'New game',
    description: 'Use row and column clues to reveal a picture. Start with the Sulphur-crested Cockatoos pack.',
  },
  {
    id: 'sokoban-redesign', game: 'sokoban', label: 'New in Aviarium',
    description: 'Plan your pushes.\nMove every box onto a target.',
  },
]

const dismissalKey = 'aviarium:dismissed-featured-slides'

function loadedDismissals(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(dismissalKey) ?? '[]')
    if (Array.isArray(value)) return value.filter((id): id is string => typeof id === 'string')
  } catch {
    // The carousel can still be dismissed for the current visit.
  }
  return []
}

const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
const rotationInterval = 8_000
const slideTransition = 800
const snapBackTransition = 240
const dragThreshold = 8
const flickDistance = 24
const flickWindow = 280
const interactiveSelector = 'button, a, input, select, textarea, [role="button"]'

function subscribeToMotionPreference(notify: () => void) {
  motionPreference.addEventListener('change', notify)
  return () => motionPreference.removeEventListener('change', notify)
}

const allowsMotion = () => !motionPreference.matches

type DragState = {
  id: number
  startX: number
  startY: number
  startedAt: number
  horizontal: boolean
}

interface HeroProps {
  packs: readonly PackRevision[]
  reader: boolean
  /** Beta games are advertised only while the account shows beta games. */
  showBeta: boolean
  open: (game: WebGame) => void
  openChallenges?: () => void
}

export function LibraryHero(props: HeroProps) {
  const [dismissed, setDismissed] = useState(loadedDismissals)
  const [nextSlide, setNextSlide] = useState<string>()
  const dismissalPending = useRef(false)
  const dismissButton = useRef<HTMLButtonElement>(null)
  const slides = featuredSlides.filter(slide =>
    (props.showBeta || !findGame(slide.game)?.beta) &&
    (slide.game !== 'challenges' || props.openChallenges) && !dismissed.includes(slide.id))

  useLayoutEffect(() => {
    if (!dismissalPending.current) return
    dismissalPending.current = false
    const target = dismissButton.current ?? document.getElementById('game-library-title')
    target?.focus({ preventScroll: true })
  }, [dismissed])

  if (!slides.length) return null

  function dismiss(index: number) {
    const updated = [...new Set([...loadedDismissals(), ...dismissed, slides[index].id])]
    setNextSlide(slides[(index + 1) % slides.length].id)
    dismissalPending.current = true
    setDismissed(updated)
    try { localStorage.setItem(dismissalKey, JSON.stringify(updated)) }
    catch { /* The current visit still honors the dismissal. */ }
  }

  return <FeaturedCarousel key={slides.map(slide => slide.id).join('/')} {...props} slides={slides}
    initialIndex={Math.max(0, slides.findIndex(slide => slide.id === nextSlide))}
    dismiss={dismiss} dismissButton={dismissButton}/>
}

function FeaturedCarousel({ packs, reader, open, openChallenges, slides, initialIndex, dismiss, dismissButton }: HeroProps & {
  slides: readonly FeaturedSlide[]
  initialIndex: number
  dismiss: (index: number) => void
  dismissButton: Ref<HTMLButtonElement>
}) {
  const t = useT()
  const [{ index, outgoing, direction }, setSlide] = useState({ index: initialIndex, outgoing: null as number | null, direction: 1 })
  const [hovering, setHovering] = useState(false)
  const [focused, setFocused] = useState(false)
  const [dragging, setDragging] = useState(false)
  const motionAllowed = useSyncExternalStore(subscribeToMotionPreference, allowsMotion)
  const drag = useRef<DragState | null>(null)
  const track = useRef<HTMLDivElement>(null)
  const settleTimer = useRef<number | null>(null)
  const hasMultipleSlides = slides.length > 1
  const canRotate = hasMultipleSlides && motionAllowed && !reader
  const rotating = canRotate && !hovering && !focused && !dragging
  const transitioning = canRotate && outgoing !== null
  const cockatooPack = packs.find(pack => pack.id === 'nonograms-' + starterPack.id)
  const cockatooCover = (cockatooPack && packCover(cockatooPack)) ?? '/cockatoos-portrait.webp'

  function slideTitle(slide: FeaturedSlide) {
    return slide.title ? t(slide.title) : findGame(slide.game)!.title
  }

  function move(step: number) {
    if (step === 0 || !hasMultipleSlides) return
    setSlide(current => ({
      index: (current.index + step + slides.length) % slides.length,
      outgoing: canRotate ? current.index : null,
      direction: Math.sign(step),
    }))
  }

  useEffect(() => {
    if (!rotating) return
    const timer = window.setTimeout(() => move(1), rotationInterval)
    return () => window.clearTimeout(timer)
  }, [index, rotating, canRotate])

  function clearSettleTimer() {
    if (settleTimer.current !== null) window.clearTimeout(settleTimer.current)
    settleTimer.current = null
  }

  function resetTrack() {
    clearSettleTimer()
    const element = track.current
    if (!element) return
    element.style.transition = ''
    element.style.transform = ''
  }

  function settleTrack(duration: number, easing: 'ease-in-out' | 'ease-out') {
    const element = track.current
    if (!element) return
    clearSettleTimer()
    if (duration === 0) {
      element.style.transition = ''
      element.style.transform = ''
      return
    }
    element.style.transition = `transform ${duration}ms ${easing}`
    element.style.transform = 'translate3d(0, 0, 0)'
    settleTimer.current = window.setTimeout(resetTrack, duration)
  }

  function startDrag(event: PointerEvent<HTMLElement>) {
    setFocused(false)
    if (!hasMultipleSlides || !event.isPrimary) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (event.target instanceof Element && event.target.closest(interactiveSelector)) return
    if (settleTimer.current !== null) resetTrack()
    drag.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startedAt: performance.now(),
      horizontal: false,
    }
  }

  function dragMove(event: PointerEvent<HTMLElement>) {
    const state = drag.current
    if (!state || event.pointerId !== state.id) return
    const dx = event.clientX - state.startX
    const dy = event.clientY - state.startY
    if (!state.horizontal) {
      if (Math.abs(dx) < dragThreshold && Math.abs(dy) < dragThreshold) return
      if (Math.abs(dy) >= Math.abs(dx)) {
        drag.current = null
        return
      }
      state.horizontal = true
      setDragging(true)
      event.currentTarget.setPointerCapture(event.pointerId)
      window.getSelection()?.removeAllRanges()
    }
    event.preventDefault()
    const element = track.current
    if (!element) return
    const limit = Math.min(240, Math.max(64, element.clientWidth * 0.22))
    const offset = limit * Math.tanh(dx / limit)
    element.style.transition = 'none'
    element.style.transform = `translate3d(${offset}px, 0, 0)`
  }

  function finishDrag(event: PointerEvent<HTMLElement>) {
    const state = drag.current
    if (!state || event.pointerId !== state.id) return
    drag.current = null
    if (!state.horizontal) return
    setDragging(false)
    const width = track.current?.clientWidth ?? 0
    const dx = event.clientX - state.startX
    const threshold = Math.min(90, Math.max(45, width * 0.08))
    const flick = Math.abs(dx) > flickDistance && performance.now() - state.startedAt < flickWindow
    const step = Math.abs(dx) > threshold || flick ? (dx < 0 ? 1 : -1) : 0
    settleTrack(step === 0 ? snapBackTransition : canRotate ? slideTransition : 0,
      step === 0 ? 'ease-out' : 'ease-in-out')
    move(step)
  }

  function cancelDrag(event: PointerEvent<HTMLElement>) {
    const state = drag.current
    if (!state || event.pointerId !== state.id) return
    drag.current = null
    if (!state.horizontal) return
    setDragging(false)
    settleTrack(snapBackTransition, 'ease-out')
  }

  function renderSlide(position: number, active: boolean, leaving = false) {
    const slide = slides[position]
    const game = slide.game === 'challenges' ? undefined : findGame(slide.game)!
    const cover = game?.wideArt ?? (slide.game === 'nonograms' ? cockatooCover : undefined)

    return <div key={slide.id} className={'hero-slide hero-' + slide.game} inert={!active}
      aria-hidden={!active || undefined} data-active={active || undefined} data-leaving={leaving || undefined}
      onAnimationEnd={event => {
        if (active && event.target === event.currentTarget) {
          setSlide(current => current.index === position ? { ...current, outgoing: null } : current)
        }
      }}>
      <div className="hero-content">
        <p className="hero-kicker"><span/>{' '}{t(slide.label)}</p>
        <h1>{slideTitle(slide)}</h1>
        <p>{t(slide.description)}</p>
        <div className="hero-actions">
          <button className="primary hero-action" onClick={game ? () => open(game) : openChallenges}>
            {game ? t('Explore {game}', { game: game.title }) : t('View challenges')}{' '}<ArrowRight size={17}/>
          </button>
        </div>
      </div>
      {slide.game === 'minesweeper' ? <div className="hero-minesweeper-art" aria-hidden="true">
        <img className="hero-minesweeper-light" src={minesweeperHeroLight} alt="" draggable={false}/>
        <img className="hero-minesweeper-dark" src={minesweeperHeroDark} alt="" draggable={false}/>
        <img className="hero-minesweeper-mobile-light" src={minesweeperHeroMobileLight} alt="" draggable={false}/>
        <img className="hero-minesweeper-mobile-dark" src={minesweeperHeroMobileDark} alt="" draggable={false}/>
      </div>
        : !game ? <img className="hero-challenge-art" src={challengeArt} alt="" draggable={false}/>
        : cover ? <div className="hero-cover" aria-hidden="true">
          {game.darkWideArt
            ? <>
              <picture className="hero-art-light">
                {game.wideArtMobile && <source media="(max-width: 760px)" srcSet={game.wideArtMobile}/>}
                <img src={cover} alt="" draggable={false}/>
              </picture>
              <picture className="hero-art-dark">
                {game.darkWideArtMobile && <source media="(max-width: 760px)" srcSet={game.darkWideArtMobile}/>}
                <img src={game.darkWideArt} alt="" draggable={false}/>
              </picture>
            </>
            : <img src={cover} alt="" draggable={false}/>}
        </div>
        : <div className={'hero-art ' + game.theme} aria-hidden="true">{game.preview(game.sample?.(packs))}</div>}
    </div>
  }

  return <section className={'hero hero-' + slides[index].game} aria-label={t('Featured')}
    tabIndex={0} data-dragging={dragging || undefined}
    onPointerEnter={event => { if (event.pointerType === 'mouse') setHovering(true) }}
    onPointerLeave={() => setHovering(false)}
    onFocus={event => setFocused(event.target.matches(':focus-visible'))}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}
    onPointerDown={startDrag} onPointerMove={dragMove} onPointerUp={finishDrag} onPointerCancel={cancelDrag}
    onKeyDown={event => {
      if (!hasMultipleSlides || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
      event.preventDefault()
      setFocused(true)
      move(event.key === 'ArrowRight' ? 1 : -1)
    }}>
    <div className="hero-track" id="featured-game" ref={track}
      data-direction={transitioning ? (direction > 0 ? 'forward' : 'backward') : undefined}>
      {/* Keep every slide mounted so the track is sized by the tallest slide. */}
      {slides.map((_, position) => renderSlide(position, position === index, position === outgoing))}
    </div>
    <button ref={dismissButton} type="button" className="hero-dismiss"
      aria-label={t('Dismiss featured slide: {title}', {
        title: slideTitle(slides[index]),
      })} onClick={() => dismiss(index)}><X size={20} aria-hidden="true"/></button>
    {hasMultipleSlides && <div className="hero-dots">
      {slides.map((item, position) => <button key={item.id} type="button" className="hero-dot"
        aria-label={t('Show {game}', { game: slideTitle(item) })} aria-controls="featured-game"
        aria-pressed={index === position} onClick={() => { if (position !== index) move(position - index) }}><span/></button>)}
    </div>}
  </section>
}
