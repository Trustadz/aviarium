import { useEffect, useRef, useState } from 'react'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import { formatLeaderboardValue, type LeaderboardStanding } from '../../../packages/game-sdk/src/leaderboards.js'
import { api } from './api.js'
import { Avatar } from './Avatar.js'
import { gameBoardHref } from './game-definitions.js'
import { useT } from './i18n.js'

export function puzzleBoardKey(game: string, level: GameLevel) {
  const key = gameBoardHref(game, level)?.split('/board/')[1]
  return key ? decodeURIComponent(key) : undefined
}

type Windows = Readonly<Record<string, LeaderboardStanding[]>>

export function useBoardWindows(game: string, boards: string, accountId?: string, online = false, beforeLoad?: () => Promise<unknown>) {
  const [data, setData] = useState<{ key: string; windows: Windows }>()
  const [error, setError] = useState<string>()
  const identity = JSON.stringify([game, boards, accountId])
  const before = useRef(beforeLoad)
  before.current = beforeLoad
  useEffect(() => {
    if (!online || !accountId || !boards) return
    let current = true
    setError(undefined)
    const query = new URLSearchParams({ boards })
    const load = async () => {
      await before.current?.()
      if (!current) return
      const windows = await api<Windows>('/leaderboards/games/' + encodeURIComponent(game) + '/board-windows?' + query, undefined, accountId)
      if (current) setData({ key: identity, windows })
    }
    void load().catch(() => { if (current) setError(identity) })
    return () => { current = false }
  }, [game, boards, accountId, online, identity])
  return { windows: data?.key === identity ? data.windows : undefined, failed: error === identity }
}

export function CompactStandings({ rows }: { rows: readonly LeaderboardStanding[] }) {
  const t = useT()
  if (!rows.length) return null
  return <ol className="challenge-mini pack-mini-standings" aria-label={t('Leaderboard standings')}>
    {rows.map((row, index) => <li key={index} data-you={row.you || undefined}>
      <span className="challenge-rank">{row.rank}</span><Avatar name={row.name} url={row.avatarUrl}/>
      <span className="challenge-name">{row.name}</span>
      <strong>{formatLeaderboardValue(row.value, row.unit)}</strong>
    </li>)}
  </ol>
}

export function ResultStandingsPanel({ game, level, accountId, online, syncResult }: {
  game: string; level: GameLevel; accountId?: string; online: boolean; syncResult: () => Promise<unknown>
}) {
  const t = useT()
  const key = puzzleBoardKey(game, level)
  const { windows, failed } = useBoardWindows(game, key ?? '', accountId, online, syncResult)
  if (!key || !accountId) return null
  if (!online) return <p className="challenge-panel-note">{t('Standings will appear when you’re online.')}</p>
  if (failed) return <p className="challenge-panel-note" role="status">{t('Standings unavailable.')}</p>
  if (!windows) return <p className="challenge-panel-note" role="status">{t('Posting your result…')}</p>
  const rows = windows[key] ?? []
  return <section className="challenge-panel" aria-label={t('Leaderboard standings')}>
    <div className="challenge-panel-head"><span className="eyebrow">{t(level.pack ? 'This puzzle’s standings' : 'Standings')}</span></div>
    {rows.length ? <CompactStandings rows={rows}/> : <p className="challenge-panel-note">{t('No posted results yet.')}</p>}
  </section>
}
