import { Fragment, useEffect, useRef, useState } from 'react'
import { formatLeaderboardValue, type LeaderboardResultContext, type LeaderboardStanding } from '../../../packages/game-sdk/src/leaderboards.js'
import { api } from './api.js'
import { Avatar } from './Avatar.js'
import { useT } from './i18n.js'
import { cacheLeaderboardBest } from './storage.js'
import { dailyLeaderboardGroups } from './result-leaderboard.js'

interface ResultLeaderboardProps {
  game: string
  board: string
  value: number
  unit: 'ms' | 'score'
  direction: 'lower' | 'higher'
  challengeType?: 'daily'
  accountId?: string
  online: boolean
  syncResult?: () => Promise<unknown>
}

/**
 * The after-game leaderboard. A daily challenge shows the actual daily board:
 * top three, a gap, then the viewer with one neighbour on each side. Other
 * boards keep the player's real best and the current run placed where it would
 * sit among every other player's best; that comparison is never an extra
 * official record.
 */
export function ResultLeaderboard({ game, board, value, unit, direction, challengeType,
  accountId, online, syncResult }: ResultLeaderboardProps) {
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
      if (!challengeType) void cacheLeaderboardBest(accountId, game, board, data.best?.value).catch(() => undefined)
      if (current) setState({ identity, data })
    }
    void load().catch(() => { if (current) setFailed(identity) })
    return () => { current = false }
  }, [game, board, value, unit, direction, accountId, online, identity])

  if (!online) return <p className="result-leaderboard-note">{t('Standings will appear when you’re online.')}</p>
  if (failed === identity) return <p className="result-leaderboard-note" role="status">{t('Standings unavailable.')}</p>
  if (!state || state.identity !== identity) return <p className="result-leaderboard-note" role="status">{t('Posting your result…')}</p>

  const { best, current, around, top } = state.data
  const currentIsBest = Boolean(best && best.value === current.value && best.unit === current.unit)
  const daily = challengeType === 'daily'
  const heading = daily ? t('Daily challenge leaderboard') : t('Leaderboard')
  const groups = daily ? dailyLeaderboardGroups(top, around) : undefined
  const row = (item: LeaderboardStanding) => <li
    key={item.rank + ':' + item.name + ':' + item.value + ':' + (item.you ? 'you' : 'other')}
    className="result-leaderboard-row" data-you={item.you || undefined}>
    <span className="result-leaderboard-rank">{item.rank}</span>
    <span className="result-leaderboard-player">
      <Avatar name={item.name} url={item.avatarUrl}/>
      <span className="result-leaderboard-name">{item.name}</span>
    </span>
    <strong className="result-leaderboard-value">{formatLeaderboardValue(item.value, item.unit)}</strong>
  </li>
  const list = (rows: readonly LeaderboardStanding[]) => <ol className="result-leaderboard-list"
    aria-label={t('Leaderboard standings')}>{rows.map(row)}</ol>

  return <section className="result-leaderboard"
    aria-label={daily ? heading : t('Leaderboard standings')}>
    <div className="result-leaderboard-head"><span className="eyebrow">{heading}</span></div>
    {groups ? groups.map((group, index) => <Fragment key={index}>
      {index > 0 && <div className="result-leaderboard-gap" aria-hidden="true">…</div>}
      {list(group)}
    </Fragment>) : <>
      {best && <>
        <span className="result-leaderboard-label">{t('Your best')}</span>
        {list([best])}
      </>}
      {!currentIsBest && <>
        {best && <div className="result-leaderboard-gap" aria-hidden="true">…</div>}
        {list(around)}
      </>}
    </>}
  </section>
}
