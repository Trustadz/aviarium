import { Timer } from 'lucide-react'
import { formatPlatformLabel, platformLabel } from './labels.js'

/** Format elapsed gameplay time in the shared minutes:seconds form. */
export function formatGameplayTime(timeMs: number) {
  const totalSeconds = Math.max(0, Math.floor(timeMs / 1000))
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`
}

/** Format a gameplay score with the runtime locale, falling back to the default locale. */
export function formatGameplayScore(score: number, locale?: string) {
  try {
    return new Intl.NumberFormat(locale).format(score)
  } catch {
    return new Intl.NumberFormat().format(score)
  }
}

export interface GameplayHeaderProps {
  title: string
  subtitle?: string
  /** Elapsed active time. Omit it when this game does not show a timer. */
  timeMs?: number
  /** Current score. Omit it when this game does not show a score. */
  score?: number
  /** Previous best score. `null` reserves the stat and shows an em dash. */
  bestScore?: number | null
  labels: Readonly<Record<string, string>>
  locale?: string
  titleId?: string
  className?: string
}

/**
 * Standard gameplay header for cartridge runtimes.
 *
 * It is rendered inside the isolated runtime, where the game already owns the
 * live clock and score. This keeps frequently changing values out of the
 * runtime protocol. The game supplies the title, context and values; this
 * component owns hierarchy, formatting, iconography and spacing.
 */
export function GameplayHeader({
  title, subtitle, timeMs, score, bestScore, labels, locale, titleId, className,
}: GameplayHeaderProps) {
  const time = timeMs === undefined ? undefined : formatGameplayTime(timeMs)
  const best = bestScore === undefined ? undefined : bestScore === null ? '—' : formatGameplayScore(bestScore, locale)
  const hasStats = time !== undefined || score !== undefined || best !== undefined
  return <header className={'cds-gameplay-header' + (className ? ' ' + className : '')}>
    <div className="cds-gameplay-header-copy">
      <h1 id={titleId}>{title}</h1>
      {subtitle && <p className="cds-gameplay-header-subtitle">{subtitle}</p>}
    </div>
    {hasStats && <div className="cds-gameplay-header-stats">
      {time !== undefined && <span className="cds-gameplay-header-time">
        <Timer size={16} aria-hidden="true"/>
        <span><span className="visually-hidden">{platformLabel(labels, 'Time')}: </span>{time}</span>
      </span>}
      {score !== undefined && <span className="cds-gameplay-header-score">
        {formatPlatformLabel(labels, 'Score')}: {formatGameplayScore(score, locale)}
      </span>}
      {best !== undefined && <span className="cds-gameplay-header-best">
        {platformLabel(labels, 'Best')}: {best}
      </span>}
    </div>}
  </header>
}
