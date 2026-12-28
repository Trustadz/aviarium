import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type Ref } from 'react'
import { ArrowRight, X } from 'lucide-react'
import challengeArt from './art/daily-challenges.webp'
import type { Game } from './game.js'
import { knownMessage, useT } from './i18n.js'
import type { Message } from './messages.js'

interface FeaturedSlide {
  id: string
  game?: string
  title?: Message
  label: Message
  description: Message
}

const dailyChallengeSlide: FeaturedSlide = {
  id: 'daily-challenges-launch', title: 'Daily challenges', label: 'New in Aviarium',
  description: 'A fresh set of puzzles to solve before the next reset.',
}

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

/** Featured slides are derived from manifest artwork, never a game-id list. */
function featuredSlides(games: readonly Game[], showBeta: boolean, challenges: boolean): readonly FeaturedSlide[] {
  const gameSlides: FeaturedSlide[] = games
    .filter(game => (game.hero || game.wideArt) && (showBeta || !game.beta))
    .map(game => ({
      id: 'game-' + game.id, game: game.id, label: 'New in Aviarium', description: game.description,
    }))
  return challenges ? [dailyChallengeSlide, ...gameSlides] : gameSlides
}

interface HeroProps {
  games: readonly Game[]
  reader: boolean
  /** Beta games are advertised only while the account shows beta games. */
  showBeta: boolean
  open: (game: Game) => void
  openChallenges?: () => void
}

export function LibraryHero(props: HeroProps) {
  const [dismissed, setDismissed] = useState(loadedDismissals)
  const [nextSlide, setNextSlide] = useState<string>()
  const dismissalPending = useRef(false)
  const dismissButton = useRef<HTMLButtonElement>(null)
  const slides = featuredSlides(props.games, props.showBeta, Boolean(props.openChallenges))
    .filter(slide => !dismissed.includes(slide.id))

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

function FeaturedCarousel({ games, reader, open, openChallenges, slides, initialIndex, dismiss, dismissButton }: HeroProps & {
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
  function slideTitle(slide: FeaturedSlide) {
    return slide.title ? t(slide.title) : knownMessage(t, games.find(game => game.id === slide.game)!.title)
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
    const game = slide.game ? games.find(candidate => candidate.id === slide.game) : undefined
    const cover = game?.wideArt

    return <div key={slide.id} className={'hero-slide' + (game ? ' hero-game' : ' hero-challenges')} inert={!active}
      aria-hidden={!active || undefined} data-active={active || undefined} data-leaving={leaving || undefined}
      onAnimationEnd={event => {
        if (active && event.target === event.currentTarget) {
          setSlide(current => current.index === position ? { ...current, outgoing: null } : current)
        }
      }}>
      <div className="hero-content">
        <p className="hero-kicker"><span/>{' '}{t(slide.label)}</p>
        <h1>{slideTitle(slide)}</h1>
        <p>{knownMessage(t, slide.description, game?.id)}</p>
        <div className="hero-actions">
          <button className="primary hero-action" onClick={game ? () => open(game) : openChallenges}>
            {game ? t('Explore {game}', { game: knownMessage(t, game.title) }) : t('View challenges')}{' '}<ArrowRight size={17}/>
          </button>
        </div>
      </div>
      {game?.hero ? <div className="hero-dual-art" aria-hidden="true">
        <img className="hero-dual-light" src={game.hero.light} alt="" draggable={false}/>
        <img className="hero-dual-dark" src={game.hero.dark} alt="" draggable={false}/>
        {game.hero.mobileLight && <img className="hero-dual-mobile-light" src={game.hero.mobileLight} alt="" draggable={false}/>}
        {game.hero.mobileDark && <img className="hero-dual-mobile-dark" src={game.hero.mobileDark} alt="" draggable={false}/>}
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
        : <div className={'hero-art ' + game.theme} aria-hidden="true"><img src={game.wideArt ?? game.cardArt} alt="" draggable={false}/></div>}
    </div>
  }

  return <section className={'hero' + (slides[index].game ? ' hero-game' : ' hero-challenges')} aria-label={t('Featured')}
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
