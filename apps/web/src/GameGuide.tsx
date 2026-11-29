import type { Message } from './messages.js'
import { useT } from './i18n.js'
import { useEffect, useRef, type ComponentType, type MouseEvent } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import './game-guide.css'

export type GuideSection = { title: Message; paragraphs: readonly Message[]; Example?: ComponentType }

export function GameGuide({ game, menuUrl, sections, leave }: {
  game: string; menuUrl: string; sections: readonly GuideSection[]
  leave: (event: MouseEvent<HTMLAnchorElement>) => void
}) {
  const t = useT()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])

  return <article className="catalog game-guide" aria-labelledby="game-guide-title">
    <a className="text-button back" href={menuUrl} onClick={leave}><ArrowLeft size={17}/> {t('Back')}</a>
    <h1 id="game-guide-title" ref={heading} tabIndex={-1}>{t('How to play {game}', { game })}</h1>
    {sections.map(({ title, paragraphs, Example }) => <section className="panel game-guide-section" key={title}
      data-example={Boolean(Example)}>
      <div className="game-guide-copy">
        <h2>{t(title)}</h2>
        {paragraphs.map(paragraph => <p key={paragraph}>{t(paragraph)}</p>)}
      </div>
      {Example && <div className="guide-example"><Example/></div>}
    </section>)}
    <a className="primary" href={menuUrl} onClick={leave}>{t('Back to menu')} <ArrowRight size={17} aria-hidden="true"/></a>
  </article>
}
