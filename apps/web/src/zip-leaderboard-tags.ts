import type { LeaderboardTag } from './game-web.js'
import type { Translate } from './i18n.js'

/** Zip leaderboards annotate only whether hints were used. */
export function zipResultTags(t: Translate, row: { aids?: unknown }): LeaderboardTag[] {
  const hints = (row.aids as { hints?: number } | null | undefined)?.hints
  if (typeof hints !== 'number' || !Number.isInteger(hints) || hints <= 0) return []
  return [{
    label: t('{count, plural, one {# hint} other {# hints}}', { count: hints }),
    title: t('{count, plural, one {# hint used} other {# hints used}}', { count: hints }),
    tone: 'muted',
  }]
}
