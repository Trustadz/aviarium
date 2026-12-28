import type { Message } from './messages.js'
import { knownMessage, useT } from './i18n.js'
import { useEffect, useRef, type ComponentType, type MouseEvent } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import './game-guide.css'

export interface GuideExampleProps {
  theme: 'light' | 'dark'
  reader: boolean
}

export type GuideSection = {
  title: Message
  paragraphs: readonly Message[]
  Example?: ComponentType<GuideExampleProps>
}

export function GameGuide({ game, gameId, menuUrl, sections, cardArt, wideArt, intro, theme, reader, leave }: {
  game: string; gameId: string; menuUrl: string; sections: readonly GuideSection[]
  intro?: Message
  cardArt?: string; wideArt?: string
  theme: 'light' | 'dark'; reader: boolean
  leave: (event: MouseEvent<HTMLAnchorElement>) => void
}) {
  const t = useT()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  const artwork = wideArt ?? cardArt

  return <article className="catalog game-guide" aria-labelledby="game-guide-title">
    <a className="text-button back" href={menuUrl} onClick={leave}><ArrowLeft size={17}/> {t('Back')}</a>
    <header className="game-guide-header" data-artwork={!!artwork}>
      <h1 id="game-guide-title" ref={heading} tabIndex={-1}>{t('How to play {game}', { game })}</h1>
      {intro && <p className="game-guide-intro">{knownMessage(t, intro, gameId)}</p>}
      {artwork && <div className="game-guide-art" data-wide={!!wideArt}>
        <img src={artwork} alt="" decoding="async"/>
      </div>}
    </header>
    {sections.map(({ title, paragraphs, Example }) => <section className="panel game-guide-section" key={title}
      data-example={Boolean(Example)}>
      <div className="game-guide-copy">
        <h2>{knownMessage(t, title, gameId)}</h2>
        {paragraphs.map(paragraph => <p key={paragraph}>{knownMessage(t, paragraph, gameId)}</p>)}
      </div>
      {Example && <div className="guide-example"><Example theme={theme} reader={reader}/></div>}
    </section>)}
    <a className="primary" href={menuUrl} onClick={leave}>{t('Back to menu')} <ArrowRight size={17} aria-hidden="true"/></a>
  </article>
}
