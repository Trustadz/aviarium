import { useEffect, useState } from 'react'
import { Clock3, Database, Play } from 'lucide-react'
import { api, errorMessage, json } from './api.js'
import { findGame } from './registry.js'
import { useT } from './i18n.js'

interface PoolRow {
  game: string
  enabled: boolean
  schedule: string
  targets: Record<string, number>
  counts: Record<string, number>
  unplayed: Record<string, number>
  tiers: string[]
  pending: number
  generatorVersion: number
  lastRunAt: string | null
  lastError: string | null
  requestedAt: string | null
  nextRun: string | null
}

const tierName = (tier: string) => tier.charAt(0).toUpperCase() + tier.slice(1)

export function SeedPools({ accountId, formatDate }: { accountId: string; formatDate: (value?: string | null) => string }) {
  const t = useT()
  const [rows, setRows] = useState<PoolRow[]>([])
  const [problem, setProblem] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, { schedule: string; targets: Record<string, number> }>>({})

  function apply(next: PoolRow[], resetDrafts = false) {
    setRows(next)
    if (resetDrafts)
      setDrafts(Object.fromEntries(next.map(row => [row.game, { schedule: row.schedule, targets: row.targets }])))
  }
  useEffect(() => {
    let active = true
    void api<PoolRow[]>('/admin/seed-pools', undefined, accountId)
      .then(next => { if (active) apply(next, true) }, error => { if (active) setProblem(errorMessage(error)) })
    const timer = setInterval(() => {
      void api<PoolRow[]>('/admin/seed-pools', undefined, accountId).then(next => { if (active) apply(next) },
        error => { if (active) setProblem(errorMessage(error)) })
    }, 5000)
    return () => { active = false; clearInterval(timer) }
  }, [accountId])

  function run(task: () => Promise<void>) {
    setBusy(true); setProblem(''); setMessage('')
    void task().catch(error => setProblem(errorMessage(error))).finally(() => setBusy(false))
  }

  return <section className="panel padded">
    <div className="section-heading"><h2><Database size={21}/>{' '}{t('Seed pools')}</h2>
      <span className="badge">{rows.length}</span></div>
    <p>{t('Games with a difficulty rater can pre-generate rated seed lists. The worker fills the target counts and the app downloads the lists.')}</p>
    <p className="muted">{t('Targets are unplayed approved seeds reserved for daily challenges. The approved pool can be larger.')}</p>
    {message && <p className="feedback" role="status">{message}</p>}
    {problem && <p className="error" role="alert">{problem}</p>}
    {rows.map(row => {
      const game = findGame(row.game)
      const draft = drafts[row.game] ?? { schedule: row.schedule, targets: row.targets }
      return <section className="user-permissions" key={row.game} aria-label={game?.title ?? row.game}>
        <div className="section-heading"><h3>{game?.title ?? row.game}</h3>
          <label className="quick-play-option-switch"><span>{t('Scheduled fill')}</span>
            <input type="checkbox" role="switch" checked={row.enabled} disabled={busy}
              onChange={event => run(async () => {
                const next = await api<PoolRow[]>('/admin/seed-pools/' + row.game, json('PATCH', { enabled: event.target.checked }), accountId)
                apply(next, true); setMessage(t('Pool settings saved.'))
              })}/></label>
        </div>
        <div className="form-row">
          <label>{t('Cron schedule (UTC)')}<input value={draft.schedule} maxLength={100} disabled={busy}
            onChange={event => setDrafts(current => ({ ...current, [row.game]: { ...draft, schedule: event.target.value } }))}/></label>
          <label>{t('Generator version')}<input value={row.generatorVersion} readOnly/></label>
        </div>
        <div className="pool-targets">
          {row.tiers.map(tier => <label key={tier}>{tierName(tier)}<input type="number" min={0} max={2000} value={draft.targets[tier] ?? 0}
            disabled={busy} onChange={event => setDrafts(current => ({ ...current,
              [row.game]: { ...draft, targets: { ...draft.targets, [tier]: Number(event.target.value) } } }))}/></label>)}
        </div>
        <div className="button-bar">
          <button className="primary" type="button" disabled={busy} onClick={() => run(async () => {
            const next = await api<PoolRow[]>('/admin/seed-pools/' + row.game,
              json('PATCH', { schedule: draft.schedule, targets: draft.targets }), accountId)
            apply(next, true); setMessage(t('Pool settings saved.'))
          })}>{t('Save settings')}</button>
          <button className="secondary" type="button" disabled={busy || Boolean(row.requestedAt)} onClick={() => run(async () => {
            await api('/admin/seed-pools/' + row.game + '/fill', { method: 'POST' }, accountId)
            setMessage(t('Seed pool fill requested. Counts update as the worker runs.'))
          })}><Play size={16}/>{' '}{t('Fill now')}</button>
        </div>
        <div className="pool-counts">
          {row.tiers.map(tier => <span key={tier} className="badge">
            {tierName(tier)}: {row.unplayed[tier] ?? 0} / {draft.targets[tier] ?? 0}
            {' · '}{t('{count} approved', { count: row.counts[tier] ?? 0 })}
          </span>)}
          {row.pending > 0 && <span className="badge">{t('{count} pending', { count: row.pending })}</span>}
        </div>
        <dl className="status-list">
          <dt>{t('Last run')}</dt><dd>{formatDate(row.lastRunAt)}</dd>
          <dt>{t('Next scheduled run')}</dt><dd>{formatDate(row.nextRun)}</dd>
          <dt>{t('Pending ratings')}</dt><dd>{row.pending}</dd>
        </dl>
        {row.lastError && <p className="error" role="alert">{row.lastError}</p>}
      </section>
    })}
    {rows.length === 0 && <p className="muted"><Clock3 size={16}/>{' '}{t('No games currently use rated seed pools.')}</p>}
  </section>
}
