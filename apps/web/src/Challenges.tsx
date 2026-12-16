import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Clock3, Eye, Puzzle, Trophy, Users,
} from 'lucide-react'
import { useIntl } from 'react-intl'
import type { ChallengeStandings } from '../../../packages/game-sdk/src/challenges.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { LeaderboardStanding } from '../../../packages/game-sdk/src/leaderboards.js'
import { formatLeaderboardValue } from '../../../packages/game-sdk/src/leaderboards.js'
import { api, errorMessage } from './api.js'
import { Avatar } from './Avatar.js'
import { gameDefinition } from './game-definitions.js'
import { findGame } from './registry.js'
import { knownMessage, useT } from './i18n.js'
import dancingParrot from './art/dancing-parrot.webp'
import sudokuChallengeArt from './art/challenges/sudoku.webp'
import nonogramsChallengeArt from './art/challenges/nonograms.webp'
import zipChallengeArt from './art/challenges/zip.webp'
import twenty48ChallengeArt from './art/challenges/twenty48.webp'
import type { Message } from './messages.js'

export interface ChallengeReplayView {
  game: string
  occurrenceId?: string
  periodKey?: string
  timeZone?: string
  seed: string
  options: Record<string, string | number | boolean | null>
  rules: Record<string, string | number | boolean | null>
  generatorVersion: number
}

export interface ChallengeSlotView {
  id: string
  game: string
  position: number
  status: 'pending' | 'ready' | 'failed'
  options: Record<string, string | number | boolean | null>
  rules: Record<string, string | number | boolean | null>
  level?: GameLevel & { grid?: string | null; content?: unknown; difficulty?: string | null }
  player: {
    status: 'available' | 'started' | 'completed' | 'closed' | 'expired' | 'missed' | 'unavailable'
    attemptId?: string
    sessionId?: string
    startedAt?: string
    result?: { id: string; status: 'active' | 'removed'; rank: number | null; total: number; value: number; unit: LeaderboardStanding['unit'] } | null
  }
  standings: ChallengeStandings
  replay?: ChallengeReplayView
  failureCode?: string | null
}

export interface ChallengeDayView {
  enabled: boolean
  slots: ChallengeSlotView[]
  open: number
  serverNow: string
  occurrence: null | {
    id: string; periodKey: string; startsAt: string; endsAt: string; timezone: string
    prepared: boolean; preparing: boolean; failureCode?: string | null
  }
  series: null | { timezone: string; resetMinute: number; gameLimit: number; gameOptions: Record<string, Record<string, string[]>> }
  nextStart?: string | null
}

export interface ChallengeBoardViewData {
  board: {
    game: string; key: string; kind: 'challenge'; difficulty?: string; levelTitle?: string
    challenge?: { occurrenceId: string; periodKey: string; slotId: string; timeZone: string; closed?: boolean }
  }
  slot: { id: string; game: string; options: Record<string, string | number | boolean | null>; rules: Record<string, string | number | boolean | null>; size?: number; playerStatus: string }
  top: LeaderboardStanding[]
  you: LeaderboardStanding | null
  total: number
  serverNow: string
  replay?: ChallengeReplayView
}

interface ChallengeArchiveDay {
  periodKey: string
  occurrenceId: string
  played: boolean
}

interface ChallengeArchiveView {
  enabled: boolean
  timezone: string
  today: string
  first: string | null
  month: string
  days: ChallengeArchiveDay[]
}

const challengeArt: Record<string, string> = {
  sudoku: sudokuChallengeArt,
  nonograms: nonogramsChallengeArt,
  zip: zipChallengeArt,
  '2048': twenty48ChallengeArt,
}


export function formatChallengeTime(t: ReturnType<typeof useT>, intl: ReturnType<typeof useIntl>, iso: string, timeZone: string) {
  return intl.formatTime(new Date(iso), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone })
}

function challengeDateLocale(intl: ReturnType<typeof useIntl>) {
  return intl.locale.startsWith('en') ? 'en-GB' : intl.locale
}

export function formatChallengeDate(intl: ReturnType<typeof useIntl>, iso: string, timeZone: string) {
  return new Intl.DateTimeFormat(challengeDateLocale(intl), {
    weekday: 'short', day: 'numeric', month: 'short', timeZone,
  }).format(new Date(iso))
}

/** A stored occurrence period is a civil date, so format it without shifting it through another zone. */
export function formatChallengePeriod(intl: ReturnType<typeof useIntl>, periodKey: string) {
  return new Intl.DateTimeFormat(challengeDateLocale(intl), {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  }).format(new Date(periodKey + 'T12:00:00Z'))
}

export function formatResetMinute(resetMinute: number) {
  return String(Math.floor(resetMinute / 60)).padStart(2, '0') + ':' + String(resetMinute % 60).padStart(2, '0')
}

function remainingText(endsAt: string, now: number, t: ReturnType<typeof useT>) {
  const remaining = Math.max(0, Date.parse(endsAt) - now)
  const minutes = Math.ceil(remaining / 60_000)
  if (minutes <= 0) return t('Closed')
  const hours = Math.floor(minutes / 60)
  return hours > 0 ? t('{hours}h {minutes}m left', { hours, minutes: minutes % 60 }) : t('{minutes}m left', { minutes })
}

function statusLabel(t: ReturnType<typeof useT>, slot: ChallengeSlotView, past: boolean) {
  if (slot.status === 'failed') return t('Unavailable')
  if (slot.status !== 'ready') return t('Preparing challenge')
  switch (slot.player.status) {
    case 'available': return past ? t('Not played') : t('Ready')
    case 'started': return past ? t('Not completed') : t('In progress')
    case 'completed': return t('Completed')
    case 'closed': return t('Closed')
    case 'expired': return t('Not completed')
    case 'missed': return t('Not played')
    default: return t('Unavailable')
  }
}

function levelSize(slot: ChallengeSlotView) {
  if (typeof slot.options.size === 'number') return slot.options.size
  const content = slot.level?.content
  if (!content || typeof content !== 'object' || !('rows' in content)) return undefined
  const rows = (content as { rows?: unknown }).rows
  return Array.isArray(rows) ? rows.length : undefined
}

function detailText(t: ReturnType<typeof useT>, slot: ChallengeSlotView) {
  const size = levelSize(slot)
  return [size ? size + ' × ' + size : '', slot.level?.difficulty ? t(slot.level.difficulty as Message) : '']
    .filter(Boolean).join(' · ')
}

function scoringLabel(t: ReturnType<typeof useT>, gameId: string, fallbackUnit?: LeaderboardStanding['unit']) {
  const scoring = gameDefinition(gameId)?.scoring
  if (scoring) return knownMessage(t, scoring.label)
  return t(fallbackUnit === 'score' ? 'Score' : 'Time')
}

function rowIdentity(row: LeaderboardStanding) {
  if (row.position !== undefined) return 'position:' + row.position
  return [row.rank, row.name, row.completedAt, row.value, row.unit].join('|')
}

/** The top three plus the viewer's immediate neighbours, without duplicates. */
function visibleStandings(standings: ChallengeStandings) {
  const rows: LeaderboardStanding[] = []
  const seen = new Set<string>()
  for (const row of [...standings.top, ...standings.around]) {
    const identity = rowIdentity(row)
    if (seen.has(identity)) continue
    seen.add(identity)
    rows.push(row)
  }
  const order = (row: LeaderboardStanding) => row.position ?? row.rank
  return rows.sort((left, right) => order(left) - order(right) || left.rank - right.rank)
}

function hasRankGap(previous: LeaderboardStanding, next: LeaderboardStanding) {
  if (previous.position !== undefined && next.position !== undefined)
    return next.position > previous.position + 1
  return next.rank > previous.rank + 1
}

function MiniStandings({ title, standings, unit }: { title: string; standings: ChallengeStandings; unit: string }) {
  const t = useT()
  const rows = visibleStandings(standings)
  if (!rows.length) return <p className="challenge-mini-empty">{t('No posted results yet.')}</p>
  return <div className="challenge-mini">
    <table aria-label={t('{game} standings', { game: title })}>
      <thead><tr>
        <th scope="col"><span className="visually-hidden">{t('Rank')}</span></th>
        <th scope="col"><span className="visually-hidden">{t('Player')}</span></th>
        <th scope="col" className="challenge-mini-value">{unit}</th>
      </tr></thead>
      <tbody>
        {rows.map((row, index) => {
          const previous = rows[index - 1]
          return <Fragment key={rowIdentity(row)}>
            {previous && hasRankGap(previous, row) && <tr className="challenge-standings-gap" aria-hidden="true">
              <td colSpan={3}><hr/></td>
            </tr>}
            <tr data-you={row.you ? 'true' : undefined}>
              <td className="challenge-mini-rank">{row.rank}</td>
              <td className="challenge-mini-player">
                <span className="challenge-mini-name"><Avatar name={row.name} url={row.avatarUrl}/><span>{row.name}</span></span>
              </td>
              <td className="challenge-mini-value">{formatLeaderboardValue(row.value, row.unit)}</td>
            </tr>
          </Fragment>
        })}
      </tbody>
    </table>
  </div>
}

function SlotCard({ day, slot, past, start, replay, finished, openBoard }: {
  day: ChallengeDayView; slot: ChallengeSlotView; past: boolean
  start: () => void; replay: (replay: ChallengeReplayView) => void
  finished: (day: ChallengeDayView, slot: ChallengeSlotView) => void
  openBoard: (occurrenceId: string, game: string) => void
}) {
  const t = useT()
  const game = findGame(slot.game)
  const title = game ? knownMessage(t, game.title) : slot.game
  const detail = detailText(t, slot)
  const art = game ? challengeArt[game.id] ?? game.mascot ?? game.appIcon : undefined
  const canViewFinished = Boolean(slot.level && slot.player.status === 'completed' && slot.player.sessionId)
  const [starting, setStarting] = useState(false)
  const begin = async () => {
    if (starting) return
    setStarting(true)
    try { await start() } finally { setStarting(false) }
  }
  const standings = slot.standings
  const visible = visibleStandings(standings)
  const unit = scoringLabel(t, slot.game, visible[0]?.unit ?? slot.player.result?.unit)
  const occurrence = day.occurrence
  const statusText = statusLabel(t, slot, past)
  const showStatus = slot.status !== 'ready' || slot.player.status === 'unavailable'
  const playButton = !past
    ? slot.player.status === 'available'
      ? <button type="button" className="primary challenge-play" onClick={begin} disabled={starting}
          aria-label={t('Start {game} challenge', { game: title })}>{starting ? t('Starting…') : t('Start')}</button>
      : slot.player.status === 'started'
        ? <button type="button" className="primary challenge-play" onClick={begin} disabled={starting}
            aria-label={t('Resume {game} challenge', { game: title })}>{starting ? t('Starting…') : t('Resume')}</button>
        : null
    : slot.replay
      ? <button type="button" className="primary challenge-play" aria-label={t('Replay {game} challenge', { game: title })}
          onClick={() => replay({ ...slot.replay!,
            occurrenceId: occurrence?.id, periodKey: occurrence?.periodKey, timeZone: occurrence?.timezone })}>
          {t('Replay')}</button>
      : null
  return <section className={'challenge-slot panel challenge-row' + (game ? ' ' + game.theme : '')}
    data-game={slot.game} aria-label={title}>
    <div className="challenge-row-body">
      <div className="challenge-slot-head">
        <div>
          <h3>{title}<span className="visually-hidden"> · {statusText}</span></h3>
          {detail && <p className="challenge-detail">{detail}</p>}
        </div>
        {showStatus && <span className={'badge challenge-status status-' + slot.player.status}>{statusText}</span>}
      </div>
      <MiniStandings title={title} standings={standings} unit={unit}/>
      <div className="challenge-slot-footer">
        <span className="challenge-completion"
          aria-label={t('{completed} of {entered, plural, one {# player} other {# players}} completed',
            { completed: standings.completed, entered: standings.entered })}>
          <Users size={14} aria-hidden="true"/>
          <span aria-hidden="true">{standings.completed}/{standings.entered}</span>
        </span>
        {playButton}
      </div>
      {slot.status === 'failed' && <p className="error" role="alert">{t('This challenge game is unavailable. Try again later.')}</p>}
    </div>
    <div className="challenge-art">
      <div className="challenge-art-scene">
        {art ? <img className="challenge-art-image" src={art} alt="" aria-hidden="true"/>
          : <Puzzle size={42} aria-hidden="true"/>}
      </div>
      <div className="challenge-art-actions">
        <button type="button" className="challenge-art-action" title={t('Full leaderboard')}
          aria-label={t('{game} full leaderboard', { game: title })}
          onClick={() => { if (occurrence) openBoard(occurrence.id, slot.game) }}>
          <Trophy size={16} aria-hidden="true"/>
          <span className="challenge-art-action-label">{t('Leaderboard')}</span>
        </button>
        {canViewFinished && <button type="button" className="challenge-art-action" title={t('View puzzle')}
          aria-label={t('View your finished {game} puzzle', { game: title })} onClick={() => finished(day, slot)}>
          <Eye size={16} aria-hidden="true"/>
          <span className="challenge-art-action-label">{t('view game')}</span>
        </button>}
      </div>
    </div>
  </section>
}

function shiftMonth(month: string, delta: number) {
  const [year, value] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, value - 1 + delta, 1, 12))
  return String(date.getUTCFullYear()).padStart(4, '0') + '-' + String(date.getUTCMonth() + 1).padStart(2, '0')
}

function ChallengeArchive({ accountId, online, openDay, openToday }: {
  accountId?: string; online: boolean; openDay: (occurrenceId: string) => void; openToday: () => void
}) {
  const t = useT()
  const intl = useIntl()
  const [month, setMonth] = useState<string>()
  const [archive, setArchive] = useState<ChallengeArchiveView>()
  const [problem, setProblem] = useState('')
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!online) { setArchive(undefined); setProblem(''); setLoading(false); return }
    let current = true
    setLoading(true); setProblem('')
    const query = month ? '?month=' + encodeURIComponent(month) : ''
    void api<ChallengeArchiveView>('/challenges/archive' + query, undefined, accountId).then(value => {
      if (current) { setArchive(value); setLoading(false) }
    }, error => {
      if (current) { setProblem(errorMessage(error)); setLoading(false) }
    })
    return () => { current = false }
  }, [accountId, online, month])
  if (!online) return null
  if (problem) return <section className="challenge-archive panel">
    <h2>{t('Past challenges')}</h2><p className="error" role="alert">{knownMessage(t, problem)}</p>
  </section>
  if (!archive) return <section className="challenge-archive panel" aria-busy="true">
    <h2>{t('Past challenges')}</h2><p role="status">{t('Loading…')}</p>
  </section>
  if (!archive.first && !archive.days.length) return null
  const [year, monthNumber] = archive.month.split('-').map(Number)
  const monthDate = new Date(Date.UTC(year, monthNumber - 1, 1, 12))
  const monthLabel = intl.formatDate(monthDate, { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const weekdayNames = Array.from({ length: 7 }, (_, index) =>
    intl.formatDate(new Date(Date.UTC(2024, 0, 1 + index, 12)), { weekday: 'short', timeZone: 'UTC' }))
  const weekdays = weekdayNames.map((label, index) => {
    const first = label.slice(0, 1)
    return weekdayNames.filter(other => other.slice(0, 1) === first).length > 1 ? label.slice(0, 2) : first
  })
  const leading = (monthDate.getUTCDay() + 6) % 7
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0, 12)).getUTCDate()
  const byDate = new Map(archive.days.map(day => [day.periodKey, day]))
  const firstMonth = archive.first?.slice(0, 7)
  const currentMonth = archive.today.slice(0, 7)
  const previousDisabled = loading || !firstMonth || archive.month <= firstMonth
  const nextDisabled = loading || archive.month >= currentMonth
  const cells: ReactNode[] = Array.from({ length: leading }, (_, index) =>
    <span key={'lead-' + index} className="challenge-calendar-day challenge-calendar-day-empty" aria-hidden="true"/>)
  for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber++) {
    const periodKey = String(year).padStart(4, '0') + '-' + String(monthNumber).padStart(2, '0') + '-' +
      String(dayNumber).padStart(2, '0')
    const day = byDate.get(periodKey)
    const isToday = periodKey === archive.today
    if (!day) {
      cells.push(<span key={periodKey} className="challenge-calendar-day challenge-calendar-day-empty"
        aria-current={isToday ? 'date' : undefined} aria-hidden={isToday ? undefined : 'true'}>{dayNumber}</span>)
      continue
    }
    const played = day.played && !isToday
    const label = formatChallengePeriod(intl, periodKey) + (played ? ', ' + t('Played') : '')
    cells.push(<button type="button" key={periodKey} className="challenge-calendar-day" data-played={played || undefined}
      aria-current={isToday ? 'date' : undefined} aria-label={label}
      onClick={() => isToday ? openToday() : openDay(day.occurrenceId)}>{dayNumber}</button>)
  }
  return <section className="challenge-archive panel" aria-labelledby="challenge-archive-heading" aria-busy={loading}>
    <h2 id="challenge-archive-heading">{t('Past challenges')}</h2>
    <div className="challenge-calendar-nav">
      <button type="button" className="challenge-calendar-step" aria-label={t('Previous month')} disabled={previousDisabled}
        onClick={() => setMonth(shiftMonth(archive.month, -1))}><ChevronLeft size={18} aria-hidden="true"/></button>
      <strong className="challenge-calendar-month">{monthLabel}</strong>
      <button type="button" className="challenge-calendar-step" aria-label={t('Next month')} disabled={nextDisabled}
        onClick={() => setMonth(shiftMonth(archive.month, 1))}><ChevronRight size={18} aria-hidden="true"/></button>
    </div>
    <div className="challenge-calendar" role="group" aria-label={monthLabel}>
      {weekdays.map(day => <span key={day} className="challenge-calendar-weekday">{day}</span>)}
      {cells}
    </div>
    <div className="challenge-calendar-legend"><span><i aria-hidden="true"/> {t('Played')}</span></div>
  </section>
}

export function ChallengesPage({ occurrenceId, accountId, online, start, replay, finished, openDay, openToday, openBoard }: {
  occurrenceId?: string; accountId?: string; online: boolean
  start: (day: ChallengeDayView, slot: ChallengeSlotView) => void
  replay: (replay: ChallengeReplayView) => void
  finished: (day: ChallengeDayView, slot: ChallengeSlotView) => void
  openDay: (occurrenceId: string) => void
  openToday: () => void
  openBoard: (occurrenceId: string, game: string) => void
}) {
  const t = useT()
  const intl = useIntl()
  const [day, setDay] = useState<ChallengeDayView>()
  const [problem, setProblem] = useState('')
  const [loading, setLoading] = useState(false)
  const [fetchedAt, setFetchedAt] = useState(() => Date.now())
  const [reload, setReload] = useState(0)
  const [, setTick] = useState(0)
  useEffect(() => { setDay(undefined); setProblem('') }, [occurrenceId, accountId])
  useEffect(() => {
    const timer = setInterval(() => setTick(value => value + 1), 60_000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!online) { setDay(undefined); return }
    let current = true
    setLoading(true); setProblem('')
    const path = occurrenceId ? '/challenges/' + encodeURIComponent(occurrenceId) : '/challenges'
    void api<ChallengeDayView>(path, undefined, accountId).then(value => {
      if (current) { setDay(value); setFetchedAt(Date.now()); setLoading(false) }
    }, error => {
      if (current) { setProblem(errorMessage(error)); setLoading(false) }
    })
    return () => { current = false }
  }, [accountId, occurrenceId, online, reload])
  useEffect(() => {
    if (!day?.occurrence) return
    const anchor = Date.parse(day.serverNow) + (Date.now() - fetchedAt)
    const end = Date.parse(day.occurrence.endsAt)
    if (anchor >= end) return
    const timer = setTimeout(() => setReload(value => value + 1),
      Math.max(0, Math.min(end - anchor + 1000, 2_147_000_000)))
    const visible = () => { if (document.visibilityState === 'visible') setReload(value => value + 1) }
    document.addEventListener('visibilitychange', visible)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', visible) }
  }, [day?.occurrence?.id, day?.occurrence?.endsAt, fetchedAt])
  const liveNow = day?.serverNow ? Date.parse(day.serverNow) + (Date.now() - fetchedAt) : Date.now()
  const past = Boolean(day?.occurrence && liveNow >= Date.parse(day.occurrence.endsAt))
  const date = day?.occurrence ? formatChallengeDate(intl, day.occurrence.startsAt, day.occurrence.timezone) : ''
  const completedSlots = day?.slots.filter(slot => slot.player.status === 'completed').length ?? 0
  const openSlots = day?.slots.filter(slot => slot.player.status !== 'completed') ?? []
  const finishedSlots = day?.slots.filter(slot => slot.player.status === 'completed') ?? []
  return <section className="catalog challenges-page">
    {occurrenceId && <div className="game-navigation"><button className="text-button back" onClick={openToday}>
      <ArrowLeft size={17}/> {t('Challenges')}</button></div>}
    <div className="section-heading">
      <div>
        <h1>{occurrenceId ? t('Daily challenge · {date}', { date }) : t('Challenges')}</h1>
      </div>
    </div>
    {!online && <p className="notice">{t('Connect to view daily challenges.')}</p>}
    {problem && <p className="error" role="alert">{knownMessage(t, problem)}</p>}
    {loading && !day && <p role="status">{t('Loading…')}</p>}
    {day && !day.enabled && <div className="panel padded challenge-empty-state"><CalendarDays size={26}/><h2>{t('Daily challenges are not enabled on this instance.')}</h2></div>}
    {day && day.enabled && !day.occurrence && <div className="panel padded challenge-empty-state"><CalendarDays size={26}/>
      <h2>{t('Preparing today’s challenge')}</h2>
      {day.nextStart && <p>{t('Starts at {time} ({zone})', { time: formatChallengeTime(t, intl, day.nextStart, day.series?.timezone ?? 'UTC'), zone: day.series?.timezone ?? 'UTC' })}</p>}
    </div>}
    {day?.occurrence && <>
      <div className="challenge-meta panel">
        <span><strong>{date}</strong></span>
        {past ? <span>{t('Daily standings closed')}</span>
          : Boolean(day.slots.length) && <span>{t('{done} of {total} completed', { done: completedSlots, total: day.slots.length })}</span>}
        <span className="challenge-clock"><Clock3 size={16}/> {past
          ? t('Closed at {time}', { time: formatChallengeTime(t, intl, day.occurrence.endsAt, day.occurrence.timezone) })
          : remainingText(day.occurrence.endsAt, liveNow, t)}</span>
      </div>
      {!past && day.slots.length > 0 && finishedSlots.length === day.slots.length && <div className="challenge-all-done" role="status">
        <img className="challenge-parrot" src={dancingParrot} alt=""/>
        <div><h2>{t('All challenges completed!')}</h2><p>{t('Come back after the next reset for a new set.')}</p></div>
      </div>}
      <div className="challenge-slots">
        {openSlots.map(slot => <SlotCard key={slot.id} day={day} slot={slot} past={past}
          start={() => start(day, slot)} replay={replay} finished={finished} openBoard={openBoard}/>)}
      </div>
      {!day.slots.length && <p className="empty">{t('Today’s challenge is being prepared. Try again in a moment.')}</p>}
      {finishedSlots.length > 0 && <section className="challenge-completed">
        <div className="section-heading"><h2>{t('Completed')}</h2></div>
        <div className="challenge-slots">
          {finishedSlots.map(slot => <SlotCard key={slot.id} day={day} slot={slot} past={past}
            start={() => start(day, slot)} replay={replay} finished={finished} openBoard={openBoard}/>)}
        </div>
      </section>}
    </>}
    {!occurrenceId && <ChallengeArchive key={day?.occurrence?.id ?? 'current'} accountId={accountId} online={online}
      openDay={openDay} openToday={openToday}/>}
  </section>
}

export function ChallengeBoard({ occurrenceId, gameId, accountId, online, back }: {
  occurrenceId: string; gameId: string; accountId?: string; online: boolean; back: () => void
}) {
  const t = useT()
  const intl = useIntl()
  const [data, setData] = useState<ChallengeBoardViewData>()
  const [problem, setProblem] = useState('')
  useEffect(() => {
    if (!online) { setData(undefined); return }
    let current = true
    setProblem('')
    setData(undefined)
    void api<ChallengeBoardViewData>('/challenges/' + encodeURIComponent(occurrenceId) + '/slots/' + encodeURIComponent(gameId) + '/board',
      undefined, accountId).then(value => { if (current) setData(value) },
    error => { if (current) setProblem(errorMessage(error)) })
    return () => { current = false }
  }, [accountId, gameId, occurrenceId, online])
  const game = findGame(gameId)
  const title = game ? knownMessage(t, game.title) : gameId
  const period = data?.board.challenge?.periodKey
  const date = period ? formatChallengePeriod(intl, period) : ''
  const size = data?.slot.size ?? (typeof data?.slot.options.size === 'number' ? data.slot.options.size : undefined)
  const detail = [size ? size + ' × ' + size : '', data?.board.difficulty ? t(data.board.difficulty as Message) : '']
    .filter(Boolean).join(' · ')
  const rows = useMemo(() => {
    if (!data) return []
    const rows = [...data.top]
    if (data.you && !rows.some(row => row.you)) rows.push(data.you)
    return rows
  }, [data])
  const unit = scoringLabel(t, gameId, rows[0]?.unit)
  return <section className="catalog challenge-board">
    <div className="game-navigation"><button className="text-button back" onClick={back}><ArrowLeft size={17}/> {t('Daily challenge')}</button></div>
    <div className="section-heading"><div><h1>{t('{game} leaderboard', { game: title })}</h1></div></div>
    {!online && <p className="notice">{t('Connect to view leaderboards.')}</p>}
    {problem && <p className="error" role="alert">{knownMessage(t, problem)}</p>}
    {!data && !problem && online && <p role="status">{t('Loading…')}</p>}
    {data && <div className="challenge-meta panel">
      <span><strong>{[date, detail].filter(Boolean).join(' · ')}</strong></span>
      <span>{t('{count, plural, one {# player} other {# players}}', { count: data.total })}</span>
    </div>}
    {data && (rows.length ? <div className="leaderboard-table-wrap challenge-board-table">
      <table className="leaderboard-table">
        <caption className="visually-hidden">{t('{game} leaderboard', { game: title })}</caption>
        <thead><tr><th scope="col">{t('Rank')}</th><th scope="col">{t('Player')}</th><th scope="col">{unit}</th></tr></thead>
        <tbody>{rows.map(row => <tr key={rowIdentity(row)} data-you={row.you || undefined}>
          <td className="leaderboard-rank"><span className="leaderboard-rank-value challenge-board-rank">{row.rank}</span></td>
          <td className="leaderboard-player-cell"><div className="leaderboard-player-inner"><Avatar name={row.name} url={row.avatarUrl}/><span className="leaderboard-name">{row.name}</span></div></td>
          <td className="leaderboard-time">{formatLeaderboardValue(row.value, row.unit)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <div className="empty challenge-empty-state"><Trophy size={28}/><h2>{t('No posted results yet.')}</h2></div>)}
    {data?.board.challenge?.closed && <p className="muted challenge-foot">{t('This daily leaderboard is closed.')}</p>}
  </section>
}
