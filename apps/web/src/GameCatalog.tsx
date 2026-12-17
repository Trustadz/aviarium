import { ArrowRight, Check, Columns2, Grid2X2, Heart, Rows3, Search, Trash2 } from 'lucide-react'
import { useState, type MouseEvent, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import type { GameMetadata } from '../../../packages/game-sdk/src/index.js'
import { GameFavorite } from './GameFavorite.js'
import { useT } from './i18n.js'
import './game-catalog.css'

interface CatalogCard extends Pick<GameMetadata, 'id' | 'title' | 'beta'> {
  description: string
  href: string
  theme: string
  cardArt?: string
  appIcon?: string
  /** Studio catalog only: a live game sample inside the platform-owned card. */
  preview?: ReactNode
  favorite: boolean
  toggleFavorite?: () => void
  removeDownload?: () => void
}

const layoutKey = 'aviarium:library-layout'
const favoritesKey = 'aviarium:library-favorites-first'
const layouts = {
  rows: { next: 'columns', label: 'Full cards', Icon: Rows3 },
  columns: { next: 'icons', label: 'Two columns', Icon: Columns2 },
  icons: { next: 'rows', label: 'Four columns', Icon: Grid2X2 },
} as const

function savedLayout(): keyof typeof layouts {
  try {
    const value = localStorage.getItem(layoutKey)
    if (value === 'columns' || value === 'icons') return value
  } catch {
    // The layout can still be changed for the current visit.
  }
  return 'rows'
}

function savedFavoritesFirst() {
  try {
    return localStorage.getItem(favoritesKey) === 'on'
  } catch {
    // The order can still be changed for the current visit.
    return false
  }
}

function DownloadControl({ game, showTitle = false }: { game: CatalogCard; showTitle?: boolean }) {
  const t = useT()
  return <div className="game-download">
    <span><Check size={15}/> {showTitle ? game.title : t('Installed on this device')}</span>
    <button className="secondary" aria-label={t('Remove {game} download', { game: game.title })}
      onClick={game.removeDownload}><Trash2 size={15}/> {t('Remove download')}</button>
  </div>
}

export function GameCatalog({ studio = false, action, games, query, setQuery, link }: {
  studio?: boolean
  action?: ReactNode
  games: readonly CatalogCard[]
  query: string
  setQuery: (query: string) => void
  link: (event: MouseEvent<HTMLAnchorElement>, href: string) => void
}) {
  const t = useT()
  const { locale } = useIntl()
  const [layout, setLayout] = useState(savedLayout)
  const [favoritesFirst, setFavoritesFirst] = useState(savedFavoritesFirst)
  const { Icon, next, label } = layouts[layout]
  const Heading = studio ? 'h1' : 'h2'
  const term = query.trim().toLowerCase()
  const matches = games.filter(game => (game.title + ' ' + game.description).toLowerCase().includes(term))
  if (!studio) matches.sort((a, b) =>
    (favoritesFirst ? Number(b.favorite) - Number(a.favorite) : 0) || a.title.localeCompare(b.title, locale))
  const icons = !studio && layout === 'icons'
  const downloads = icons ? matches.filter(game => game.removeDownload) : []

  function cycleLayout() {
    setLayout(next)
    try { localStorage.setItem(layoutKey, next) } catch { /* The current visit still uses the selected layout. */ }
  }

  function toggleFavoritesFirst() {
    const value = !favoritesFirst
    setFavoritesFirst(value)
    try { localStorage.setItem(favoritesKey, value ? 'on' : 'off') } catch { /* The current visit keeps the selected order. */ }
  }

  return <section className={'library' + (studio ? ' studio-catalog' : '')} data-library-layout={studio ? undefined : layout}>
    <div className="section-heading catalog-heading">
      <div className="catalog-title"><Heading id={studio ? undefined : 'game-library-title'}
        tabIndex={studio ? undefined : -1}>{t(studio ? 'Studio' : 'Game library')}</Heading></div>
      <div className="catalog-search-tools">
        <label className="search"><Search size={18}/><input value={query} onChange={event => setQuery(event.target.value)}
          placeholder={t('Search games')} aria-label={t('Search games')}/></label>
        {!studio && <button type="button" className="secondary icon-button library-favorites-toggle"
          aria-label={t('Favorites first')} aria-pressed={favoritesFirst} title={t('Favorites first')}
          onClick={toggleFavoritesFirst}><Heart size={20} fill={favoritesFirst ? 'currentColor' : 'none'}
            aria-hidden="true"/></button>}
        {!studio && <button type="button" className="secondary icon-button library-layout-toggle" onClick={cycleLayout}
          aria-label={t('Library layout: {current}. Switch to {next}', { current: t(label), next: t(layouts[next].label) })}
          title={t('Library layout: {current}. Switch to {next}', { current: t(label), next: t(layouts[next].label) })}>
          <Icon size={20} aria-hidden="true"/>
        </button>}
      </div>
      {action && <div className="catalog-action">{action}</div>}
    </div>
    <div className="game-list">{matches.map(game => icons
      ? <a key={game.id} className="game-app-tile" href={game.href} onClick={event => link(event, game.href)}>
        <span className="game-app-tile-icon">
          <span className={'game-app-icon ' + game.theme} aria-hidden="true">
            {game.appIcon || game.cardArt ? <img src={game.appIcon ?? game.cardArt} alt="" width={180} height={180}/>
              : game.title.slice(0, 1)}
          </span>
          {game.beta && <span className="badge beta game-app-beta">{t('Beta')}</span>}
        </span>
        <span className="game-app-tile-title">{game.title}</span>
      </a>
      : <article className="game-card" key={game.id}>
        <a className={'game-card-image ' + game.theme} href={game.href} onClick={event => link(event, game.href)}
          aria-label={t(studio ? 'Create for {game}' : 'Open {game}', { game: game.title })}>
          {studio && game.preview
            ? game.preview
            : game.cardArt
              ? <img className="game-card-art" src={game.cardArt} alt="" aria-hidden="true"/>
              : <span className="game-card-fallback" aria-hidden="true">{game.title.slice(0, 1)}</span>}
          {game.beta && <span className="badge beta beta-overlay" aria-hidden="true">{t('Beta')}</span>}
        </a>
        <div className="game-card-body">
          <div className="card-title">
            <h3><a href={game.href} onClick={event => link(event, game.href)}>{game.title}</a></h3>
            {game.toggleFavorite && <GameFavorite title={game.title} favorite={game.favorite} toggle={game.toggleFavorite}/>}
          </div>
          {(studio || layout === 'rows') && <p>{game.description}</p>}
          {game.removeDownload && <DownloadControl game={game}/>}
          {(studio || layout === 'rows') && <div className="card-footer">
            <a className="text-button card-play" href={game.href} onClick={event => link(event, game.href)}>
              {t(studio ? 'Edit' : 'Play')} <ArrowRight size={16}/>
            </a>
          </div>}
        </div>
      </article>)}</div>
    {!matches.length && <p className="empty">{t('No games match this view.')}</p>}
    {downloads.length > 0 && <section className="library-downloads">
      <h3>{t('Installed on this device')}</h3>
      {downloads.map(game => <DownloadControl key={game.id} game={game} showTitle/>)}
    </section>}
  </section>
}
