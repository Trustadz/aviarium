import { BrandSelect } from './BrandSelect.js'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react'
import { useIntl } from 'react-intl'
import { challengeChoiceEnabled } from '../../../packages/game-sdk/src/challenges.js'
import { api, errorMessage, json } from './api.js'
import { knownMessage, useT } from './i18n.js'
import { formatChallengeDate, formatChallengeTime, formatResetMinute } from './Challenges.js'

interface OptionGroup {
  key: string
  label: string
  kind: 'generation' | 'rule'
  mode?: 'single' | 'multiple'
  choices: {
    id: string
    label: string
    value: string | number | boolean | null
    requires?: Record<string, string[]>
  }[]
  defaultEnabled: string[]
}

interface RegisteredGame {
  id: string
  label: string
  optionGroups: OptionGroup[]
}

interface GameSelection {
  game: string
  options: Record<string, string[]>
}

interface ChallengeSettingsData {
  enabled: boolean
  gameLimit: number
  eligibleGames: string[] | null
  resetMinute: number
  timezone: string
  timezoneSource: 'env'
  testEnvironment: boolean
  updatedAt: string
  gameOptions: Record<string, Record<string, string[]>>
  gameSelections: GameSelection[]
  registeredGames: RegisteredGame[]
  current: null | { periodKey: string; startsAt: string; endsAt: string; timezone: string; prepared: boolean; preparing: boolean }
  next: { periodKey: string; startsAt: string; endsAt: string; timezone: string }
  appliesFrom: string
  minimumWindowMinutes: number
}

function normalizeOptions(game: RegisteredGame, options: Record<string, string[]>): Record<string, string[]> {
  let current: Record<string, string[]> = Object.fromEntries(game.optionGroups.map(group => [
    group.key, (options[group.key] ?? []).map(String),
  ]))
  // Removing a choice can invalidate another dependent choice, so repeat until
  // the selection is stable.
  for (let pass = 0; pass <= game.optionGroups.length; pass++) {
    let changed = false
    const next: Record<string, string[]> = {}
    for (const group of game.optionGroups) {
      const allowed = current[group.key]!.filter(id => {
        const choice = group.choices.find(item => item.id === id)
        return Boolean(choice && challengeChoiceEnabled(choice, current))
      })
      const kept = group.mode === 'single' ? allowed.slice(0, 1) : allowed
      if (kept.length !== current[group.key]!.length) changed = true
      next[group.key] = kept
    }
    current = next
    if (!changed) break
  }
  return current
}

function defaultsFor(game: RegisteredGame): Record<string, string[]> {
  return normalizeOptions(game, Object.fromEntries(game.optionGroups.map(group => [group.key, group.defaultEnabled.map(String)])))
}

function normalizeSelection(selection: GameSelection, game: RegisteredGame | undefined): GameSelection {
  if (!game) return { game: selection.game, options: {} }
  const defaults = defaultsFor(game)
  return {
    game: game.id,
    options: normalizeOptions(game, Object.fromEntries(game.optionGroups.map(group => [
      group.key, (selection.options[group.key] ?? defaults[group.key] ?? []).map(String),
    ]))),
  }
}

function selectionsFromData(data: ChallengeSettingsData): GameSelection[] {
  const games = new Map(data.registeredGames.map(game => [game.id, game]))
  const raw = data.gameSelections?.length ? data.gameSelections : (() => {
    const ids = data.eligibleGames ?? data.registeredGames.map(game => game.id)
    return ids.map(game => ({ game, options: data.gameOptions?.[game] ?? {} }))
  })()
  return raw.map(selection => normalizeSelection(selection, games.get(selection.game)))
}

export function ChallengeSettings({ accountId }: { accountId: string }) {
  const t = useT()
  const intl = useIntl()
  const addTitle = useId()
  const [data, setData] = useState<ChallengeSettingsData>()
  const [enabled, setEnabled] = useState(false)
  const [gameLimit, setGameLimit] = useState(1)
  const [selections, setSelections] = useState<GameSelection[]>([])
  const [hour, setHour] = useState(0)
  const [minute, setMinute] = useState(0)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<GameSelection>()
  const [problem, setProblem] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const addRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let current = true
    void api<ChallengeSettingsData>('/admin/challenges/settings', undefined, accountId).then(value => {
      if (!current) return
      const loaded = selectionsFromData(value)
      setData(value)
      setEnabled(value.enabled)
      setGameLimit(Math.max(1, Math.min(value.gameLimit, new Set(loaded.map(item => item.game)).size || 1)))
      setSelections(loaded)
      setHour(Math.floor(value.resetMinute / 60))
      setMinute(value.resetMinute % 60)
    }, error => { if (current) setProblem(errorMessage(error)) })
    return () => { current = false }
  }, [accountId])

  useEffect(() => {
    if (!adding) return
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setAdding(false) }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [adding])

  const games = data?.registeredGames ?? []
  const gameById = new Map(games.map(game => [game.id, game]))
  const distinctGames = [...new Set(selections.map(selection => selection.game))]
  const gameLimitMax = Math.max(1, distinctGames.length)
  const valid = selections.length > 0 && gameLimit <= distinctGames.length &&
    selections.every(selection => {
      const game = gameById.get(selection.game)
      return Boolean(game) && game!.optionGroups.every(group => (selection.options[group.key]?.length ?? 0) > 0)
    })
  const draftGame = draft ? gameById.get(draft.game) : undefined
  const draftValid = Boolean(draftGame) && draftGame!.optionGroups.every(group =>
    (draft?.options[group.key]?.length ?? 0) > 0)

  function run(task: () => Promise<void>) {
    setBusy(true); setProblem(''); setMessage('')
    void task().catch(error => setProblem(errorMessage(error))).finally(() => setBusy(false))
  }

  function refresh(value: ChallengeSettingsData) {
    const loaded = selectionsFromData(value)
    setData(value)
    setEnabled(value.enabled)
    setGameLimit(Math.max(1, Math.min(value.gameLimit, new Set(loaded.map(item => item.game)).size || 1)))
    setSelections(loaded)
    setHour(Math.floor(value.resetMinute / 60))
    setMinute(value.resetMinute % 60)
  }

  function settingsBody() {
    return {
      enabled,
      gameLimit,
      resetMinute: hour * 60 + minute,
      gameSelections: selections.map(selection => ({ game: selection.game, options: selection.options })),
    }
  }

  function save() {
    if (!data || !valid) return
    run(async () => {
      const value = await api<ChallengeSettingsData>('/admin/challenges/settings', json('PATCH', {
        ...settingsBody(), expectedUpdatedAt: data.updatedAt,
      }), accountId)
      refresh(value)
      setMessage(t('Challenge settings saved.'))
    })
  }

  function generate() {
    if (!data?.testEnvironment || !valid || !enabled) return
    run(async () => {
      await api<ChallengeSettingsData>('/admin/challenges/settings', json('PATCH', {
        ...settingsBody(), expectedUpdatedAt: data.updatedAt,
      }), accountId)
      const result = await api<{ prepared: boolean }>('/admin/challenges/generate', json('POST', {}), accountId)
      const refreshed = await api<ChallengeSettingsData>('/admin/challenges/settings', undefined, accountId)
      refresh(refreshed)
      setMessage(result.prepared ? t('New daily challenges generated.') : t('The challenge could not be generated. Try again.'))
    })
  }

  function openAdd() {
    const game = games[0]
    if (!game) return
    setDraft({ game: game.id, options: defaultsFor(game) })
    setAdding(true)
  }

  function changeDraftGame(gameId: string) {
    const game = gameById.get(gameId)
    if (!game) return
    setDraft({ game: gameId, options: defaultsFor(game) })
  }

  function isBooleanGroup(group: OptionGroup) {
    return group.kind === 'rule' && group.choices.some(choice => choice.value === true) &&
      group.choices.some(choice => choice.value === false)
  }

  function requirementLabels(choice: OptionGroup['choices'][number], game: RegisteredGame) {
    return Object.entries(choice.requires ?? {}).flatMap(([key, ids]) => {
      const group = game.optionGroups.find(item => item.key === key)
      return ids.flatMap(id => {
        const required = group?.choices.find(item => item.id === id)
        return required ? [knownMessage(t, required.label, game.id)] : []
      })
    })
  }

  function setDraftBoolean(group: OptionGroup, on: boolean) {
    const choice = group.choices.find(item => item.value === on)
    if (!choice || !draftGame) return
    setDraft(current => current ? { ...current, options: normalizeOptions(draftGame, {
      ...current.options, [group.key]: [choice.id],
    }) } : current)
  }

  function setDraftSingle(group: OptionGroup, choiceId: string) {
    if (!draftGame) return
    setDraft(current => current ? { ...current, options: normalizeOptions(draftGame, {
      ...current.options, [group.key]: [choiceId],
    }) } : current)
  }

  function toggleDraft(groupKey: string, choiceId: string, checked: boolean) {
    if (!draftGame) return
    setDraft(current => {
      if (!current) return current
      const selected = current.options[groupKey] ?? []
      return { ...current, options: normalizeOptions(draftGame, { ...current.options, [groupKey]: checked
        ? [...new Set([...selected, choiceId])] : selected.filter(id => id !== choiceId) }) }
    })
  }

  function addDraft() {
    if (!draft || !draftValid) return
    setSelections(current => [...current, draft])
    setAdding(false)
    setDraft(undefined)
  }

  function removeSelection(index: number) {
    setSelections(current => current.filter((_, item) => item !== index))
  }

  function detail(selection: GameSelection, game: RegisteredGame) {
    return game.optionGroups.flatMap(group => {
      const labels = (selection.options[group.key] ?? []).flatMap(id => {
        const choice = group.choices.find(item => item.id === id)
        return choice ? [knownMessage(t, choice.label, game.id)] : []
      })
      return labels.length ? [{ key: group.key, label: knownMessage(t, group.label, game.id), values: labels.join(' · ') }] : []
    })
  }

  return <>
    <section className="panel padded admin-challenges">
      <div className="section-heading"><div><h2><CalendarDays size={21}/> {t('Challenge settings')}</h2>
        <p>{t('Set the daily reset and the game selections. Challenge content is generated, never authored here.')}</p></div></div>
      {!data && !problem && <p role="status">{t('Loading…')}</p>}
      {problem && <p className="error" role="alert">{knownMessage(t, problem)}</p>}
      {message && <p className="feedback" role="status">{message}</p>}
      {data && <>
        <label className="setting-row challenge-global-toggle">{t('Enable daily challenges')}<input type="checkbox" checked={enabled}
          disabled={busy} onChange={event => setEnabled(event.target.checked)}/></label>
        <div className="form-row">
          <label>{t('Games per day')}<BrandSelect value={gameLimit} disabled={busy || gameLimitMax < 2}
            onChange={event => setGameLimit(Number(event.target.value))}>
            {Array.from({ length: gameLimitMax }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
          </BrandSelect></label>
          <label>{t('Reset time')}
            <span className="challenge-time-selects">
              <BrandSelect aria-label={t('Reset hour')} value={hour} disabled={busy} onChange={event => setHour(Number(event.target.value))}>
                {Array.from({ length: 24 }, (_, value) => <option key={value} value={value}>{String(value).padStart(2, '0')}</option>)}
              </BrandSelect>
              <span aria-hidden="true">:</span>
              <BrandSelect aria-label={t('Reset minute')} value={minute} disabled={busy} onChange={event => setMinute(Number(event.target.value))}>
                {Array.from({ length: 60 }, (_, value) => <option key={value} value={value}>{String(value).padStart(2, '0')}</option>)}
              </BrandSelect>
            </span>
          </label>
          <div className="challenge-static-setting"><span>{t('Timezone')}</span><strong>{data.timezone}</strong>
            <small className="muted">{t('Set by the server environment.')}</small></div>
        </div>
        <div className="challenge-settings-status">
          {data.current ? <p><strong>{t('Today')}</strong> · {formatChallengeDate(intl, data.current.startsAt, data.current.timezone)} · {t('Resets at {time} ({zone})', {
            time: formatResetMinute(data.resetMinute), zone: data.timezone })} · {data.current.prepared ? t('Ready') : data.current.preparing ? t('Preparing challenge') : t('Not prepared')}</p>
            : <p><strong>{t('Today')}</strong> · {t('No current challenge')}</p>}
          <p className="muted">{t('Next: {date} at {time} ({zone})', {
            date: formatChallengeDate(intl, data.next.startsAt, data.timezone),
            time: formatChallengeTime(t, intl, data.next.startsAt, data.timezone), zone: data.timezone })}</p>
        </div>
        <p className="muted challenge-admin-note">{t('Changes apply from {date} at {time} ({zone}).', {
          date: formatChallengeDate(intl, data.appliesFrom, data.timezone),
          time: formatChallengeTime(t, intl, data.appliesFrom, data.timezone), zone: data.timezone })}</p>
        <div className="button-bar">
          <button className="primary" onClick={save} disabled={busy || !valid}><Save size={16}/> {t('Save challenge settings')}</button>
          {data.testEnvironment && <button className="secondary" onClick={generate} disabled={busy || !valid || !enabled}
            title={t("Test environment only. Applies the current settings and replaces today's challenge.")}>
            <RefreshCw size={16}/> {t('Generate new daily challenges')}
          </button>}
        </div>
      </>}
    </section>

    <section className="panel padded admin-game-content" aria-labelledby="challenge-game-content-title">
      <div className="section-heading challenge-game-content-head">
        <div><h2 id="challenge-game-content-title">{t('Game content')}</h2>
          <p>{t('Add games and choose the options and settings each selection uses. A game is still used at most once per day.')}</p></div>
        <button className="secondary" type="button" disabled={busy || !games.length} onClick={openAdd}>
          <Plus size={16}/> {t('Add game selection')}
        </button>
      </div>
      {selections.length === 0
        ? <p className="muted challenge-empty" role="status">{t('Add at least one game selection.')}</p>
        : <div className="challenge-selection-list">
          {selections.map((selection, index) => {
            const game = gameById.get(selection.game)
            if (!game) return null
            return <article className="challenge-selection" key={index}>
              <div className="challenge-selection-copy">
                <h4>{knownMessage(t, game.label, game.id)}</h4>
                <div className="challenge-selection-values">
                  {detail(selection, game).map(item => <span key={item.key}>
                    <span className="muted">{item.label}</span>{item.values}</span>)}
                </div>
              </div>
              <button className="text-button danger" type="button" disabled={busy} onClick={() => removeSelection(index)}
                aria-label={t('Remove {game} selection', { game: knownMessage(t, game.label, game.id) })}>
                <Trash2 size={16}/> {t('Remove')}
              </button>
            </article>
          })}
        </div>}
      {selections.length > 0 && !valid && <p className="muted" role="status">{t('Enable at least one option for every selected game.')}</p>}
    </section>

    {adding && draft && draftGame && createPortal(
      <div className="challenge-add-overlay" onMouseDown={event => { if (event.target === event.currentTarget) setAdding(false) }}>
        <section ref={addRef} className="challenge-add-dialog" role="dialog" aria-modal="true" aria-labelledby={addTitle}>
          <div className="challenge-add-head">
            <div><p className="eyebrow">{t('Game selections')}</p><h2 id={addTitle}>{t('Add game selection')}</h2></div>
            <button className="icon-button" type="button" aria-label={t('Close')} onClick={() => setAdding(false)}><X size={19}/></button>
          </div>
          <label className="challenge-add-game">{t('Game')}<BrandSelect value={draft.game} disabled={busy}
            onChange={event => changeDraftGame(event.target.value)}>
            {games.map(game => <option key={game.id} value={game.id}>{knownMessage(t, game.label, game.id)}</option>)}
          </BrandSelect></label>
          <div className="challenge-add-options">
            {draftGame.optionGroups.map(group => {
              const label = knownMessage(t, group.label, draftGame.id)
              if (group.mode === 'single') {
                const value = (draft.options[group.key] ?? [])[0] ?? group.defaultEnabled[0] ?? ''
                return <label className="challenge-add-select" key={group.key}>
                  <span>{label}</span>
                  <BrandSelect value={value} disabled={busy} aria-label={label}
                    onChange={event => setDraftSingle(group, event.target.value)}>
                    {group.choices.map(choice => <option key={choice.id} value={choice.id}
                      disabled={!challengeChoiceEnabled(choice, draft.options)}>
                      {knownMessage(t, choice.label, draftGame.id)}
                    </option>)}
                  </BrandSelect>
                </label>
              }
              if (isBooleanGroup(group)) {
                const on = group.choices.find(choice => choice.value === true)!
                return <label className="challenge-add-boolean" key={group.key}>
                  <span>{label}</span>
                  <input className="switch-control" type="checkbox" role="switch" aria-label={label}
                    checked={(draft.options[group.key] ?? []).includes(on.id)} disabled={busy}
                    onChange={event => setDraftBoolean(group, event.target.checked)}/>
                </label>
              }
              return <div className="challenge-add-group" key={group.key}>
                <h4>{label}</h4>
                <div className="challenge-add-choices">
                  {group.choices.map(choice => {
                    const allowed = challengeChoiceEnabled(choice, draft.options)
                    const requirements = requirementLabels(choice, draftGame)
                    return <label key={choice.id} className="setting-row">
                      <span>{knownMessage(t, choice.label, draftGame.id)}{!allowed && requirements.length > 0 &&
                        <small className="muted"> · {t('Requires {options}', { options: requirements.join(' / ') })}</small>}</span>
                      <input type="checkbox" checked={allowed && (draft.options[group.key] ?? []).includes(choice.id)}
                        disabled={busy || !allowed} onChange={event => toggleDraft(group.key, choice.id, event.target.checked)}/>
                    </label>
                  })}
                </div>
              </div>
            })}
          </div>
          <div className="button-bar challenge-add-actions">
            <button className="secondary" type="button" onClick={() => setAdding(false)}>{t('Cancel')}</button>
            <button className="primary" type="button" disabled={busy || !draftValid} onClick={addDraft}>
              <Plus size={16}/> {t('Add game selection')}
            </button>
          </div>
        </section>
      </div>, document.querySelector<HTMLElement>('.app') ?? document.body)}
  </>

}
