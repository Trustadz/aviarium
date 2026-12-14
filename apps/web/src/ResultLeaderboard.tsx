import { useEffect, useRef, useState } from 'react'
import { formatLeaderboardValue, type LeaderboardResultContext, type LeaderboardStanding } from '../../../packages/game-sdk/src/leaderboards.js'
import { api } from './api.js'
import { Avatar } from './Avatar.js'
import { useT } from './i18n.js'

interface ResultLeaderboardProps {
  game: string
  board: string
  value: number
  unit: 'ms' | 'score'
  direction: 'lower' | 'higher'
  accountId?: string
  online: boolean
  syncResult?: () => Promise<unknown>
}

/**
 * The after-game leaderboard: the player's real best, then the current run
 * placed where it would sit among every other player's best. The current run
 * is a comparison, never an extra official record.
 */
export function ResultLeaderboard({ game, board, value, unit, direction, accountId, online, syncResult }: ResultLeaderboardProps) {
  const t = useT()
  const [state, setState] = useState<{ identity: string; data: LeaderboardResultContext }>()
  const [failed, setFailed] = useState<string>()
  const before = useRef(syncResult)
  before.current = syncResult
  const identity = JSON.stringify([game, board, value, unit, direction, accountId])

  useEffect(() => {
    if (!online || !accountId) {
      setState(undefined)
      setFailed(undefined)
      return
    }
    let current = true
    setFailed(undefined)
    const load = async () => {
      await before.current?.().catch(() => undefined)
      if (!current) return
      const query = new URLSearchParams({ board, value: String(value), unit, direction })
      const data = await api<LeaderboardResultContext>('/leaderboards/games/' + encodeURIComponent(game) +
        '/result-context?' + query, undefined, accountId)
      if (current) setState({ identity, data })
    }
    void load().catch(() => { if (current) setFailed(identity) })
    return () => { current = false }
  }, [game, board, value, unit, direction, accountId, online, identity])

  if (!online) return <p className="result-leaderboard-note">{t('Standings will appear when you’re online.')}</p>
  if (failed === identity) return <p className="result-leaderboard-note" role="status">{t('Standings unavailable.')}</p>
  if (!state || state.identity !== identity) return <p className="result-leaderboard-note" role="status">{t('Posting your result…')}</p>

  const { best, current, around } = state.data
  const currentIsBest = Boolean(best && best.value === current.value && best.unit === current.unit)
  const row = (item: LeaderboardStanding, tag?: string) => <li key={item.rank + ':' + item.name + ':' + item.value}
    className="result-leaderboard-row" data-you={item.you || undefined}>
    <span className="result-leaderboard-rank">{item.rank}</span>
    <span className="result-leaderboard-player">
      <Avatar name={item.name} url={item.avatarUrl}/>
      <span className="result-leaderboard-name">
        {item.name}
        {tag && <span className="result-leaderboard-tag">{tag}</span>}
      </span>
    </span>
    <strong className="result-leaderboard-value">{formatLeaderboardValue(item.value, item.unit)}</strong>
  </li>

  return <section className="result-leaderboard" aria-label={t('Leaderboard standings')}>
    <div className="result-leaderboard-head"><span className="eyebrow">{t('Leaderboard')}</span></div>
    {best && <>
      <span className="result-leaderboard-label">{t('Your best')}</span>
      <ol className="result-leaderboard-list" aria-label={t('Leaderboard standings')}>{row(best, currentIsBest ? t('This run') : undefined)}</ol>
    </>}
    {!currentIsBest && <>
      {best && <div className="result-leaderboard-gap" aria-hidden="true">…</div>}
      <span className="result-leaderboard-label">{t('This run')}</span>
      <ol className="result-leaderboard-list" aria-label={t('Leaderboard standings')}>{around.map(item => row(item, item.you ? t('This run') : undefined))}</ol>
    </>}
  </section>
}
