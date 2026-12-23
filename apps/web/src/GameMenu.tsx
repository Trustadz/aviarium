import { ArrowLeft, BookOpen, ChevronRight, CircleHelp, History, KeyRound, Package, Play, Settings2, Trophy } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { GameFavorite } from './GameFavorite.js'
import type { MenuActionId } from '../../../packages/cartridge-sdk/src/manifest.js'
import { useT } from './i18n.js'
import './game-menu.css'

/** Shared platform-owned iconography for game-menu actions. */
export function GameMenuActionIcon({ action, size = 24 }: { action: MenuActionId | 'settings'; size?: number }) {
  switch (action) {
    case 'quick-play': return <Play size={size} aria-hidden="true"/>
    case 'play-seed': return <KeyRound size={size} aria-hidden="true"/>
    case 'packs': return <Package size={size} aria-hidden="true"/>
    case 'leaderboards': return <Trophy size={size} aria-hidden="true"/>
    case 'history': return <History size={size} aria-hidden="true"/>
    case 'how-to-play': return <CircleHelp size={size} aria-hidden="true"/>
    case 'settings': return <Settings2 size={size} aria-hidden="true"/>
  }
  return null
}

export function GameNavigation({ leave, history, settings, leaderboard, extraTools }: {
  leave: () => void
  history?: () => void
  settings?: { label: string; open: () => void }
  leaderboard?: { href: string; open: (event: MouseEvent<HTMLAnchorElement>) => void }
  extraTools?: ReactNode
}) {
  const t = useT()
  return <div className="game-navigation">
    <button className="text-button back" onClick={leave}>
      <ArrowLeft size={17}/> {t('Back')}
    </button>
    <div className="game-nav-tools">
      {leaderboard && <a className="icon-button" href={leaderboard.href} onClick={leaderboard.open}
        aria-label={t('Leaderboard')} title={t('Leaderboard')}><Trophy size={18}/></a>}
      {history && <button className="icon-button" aria-label={t('History')} title={t('History')}
        onClick={history}><History size={18}/></button>}
      {settings && <button className="icon-button" aria-label={settings.label} title={settings.label}
        onClick={settings.open}><Settings2 size={18}/></button>}
      {extraTools}
    </div>
  </div>
}

export function GameHeading({ title, titleId, guide }: {
  title: string
  titleId?: string
  guide?: { href: string; open: (event: MouseEvent<HTMLAnchorElement>) => void }
}) {
  const t = useT()
  return <div className="game-menu-heading-body">
    <div className="game-navigation">
      <h1 id={titleId}>{title}</h1>
      {guide && <a className="text-button" href={guide.href} onClick={guide.open}><BookOpen size={17}/> {t('How to play')}</a>}
    </div>
  </div>
}

export function GameHeader({ title, titleId, leave, guide, history, settings, leaderboard, extraTools }: {
  title: string
  titleId?: string
  leave: () => void
  guide?: { href: string; open: (event: MouseEvent<HTMLAnchorElement>) => void }
  history?: () => void
  settings?: { label: string; open: () => void }
  leaderboard?: { href: string; open: (event: MouseEvent<HTMLAnchorElement>) => void }
  extraTools?: ReactNode
}) {
  return <div className="game-menu-heading">
    <GameNavigation leave={leave} history={history} settings={settings} leaderboard={leaderboard} extraTools={extraTools}/>
    <GameHeading title={title} titleId={titleId} guide={guide}/>
  </div>
}

export interface GameMenuItem {
  key: string
  label: string
  icon: ReactNode
  href: string
  open: (event: MouseEvent<HTMLAnchorElement>) => void
}

/**
 * The shared game-menu links. The platform decides which capabilities exist and
 * supplies them in contract order; this component only renders the list.
 */
export function GameMenuLinks({ items, label }: { items: readonly GameMenuItem[]; label: string }) {
  if (!items.length) return null
  return <nav className="game-menu-destinations" aria-label={label}>
    {items.map(item => <a key={item.key} className="game-menu-destination" href={item.href} onClick={item.open}>
      <span className="game-menu-destination-icon" aria-hidden="true">{item.icon}</span>
      <span>{item.label}</span>
      <ChevronRight className="game-menu-destination-chevron" size={20} aria-hidden="true"/>
    </a>)}
  </nav>
}

/**
 * Player-facing game menu shell. Title, mascot and the back target stay in the
 * platform; the game supplies only its title, theme and optional mascot art.
 */
export function GameMenu({ title, gameId, mascot, leave, backLabel, beta, favorite, children }: {
  title: string
  gameId?: string
  mascot?: string
  leave: () => void
  backLabel?: string
  beta?: boolean
  favorite?: { active: boolean; toggle: () => void }
  children: ReactNode
}) {
  const t = useT()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [largeText, setLargeText] = useState(false)
  useLayoutEffect(() => {
    const size = titleRef.current ? Number.parseFloat(getComputedStyle(titleRef.current).fontSize) : 0
    setLargeText(size > 46)
  }, [])
  return <section className={'catalog game-menu-page' + (largeText ? ' game-menu-large-text' : '')} aria-labelledby="game-menu-title">
    <div className="game-menu-top">
      <button className="text-button game-menu-back" onClick={leave}>
        <ArrowLeft size={17}/> {backLabel ?? t('Library')}
      </button>
      {favorite && <div className="game-menu-favorite">
        <GameFavorite title={title} favorite={favorite.active} toggle={favorite.toggle}/>
      </div>}
      <div className="game-menu-title-row">
        <h1 id="game-menu-title" ref={titleRef}>
          <span className="game-menu-title-text">{title}</span>
          {mascot && <img className={'game-menu-mascot game-menu-mascot-' + (gameId ?? 'generic')}
            src={mascot} alt="" aria-hidden="true"/>}
        </h1>
      </div>
      {beta && <div className="card-tags game-menu-tags">
        <span className="badge beta">{t('Beta')}</span>
      </div>}
    </div>
    {children}
  </section>
}
