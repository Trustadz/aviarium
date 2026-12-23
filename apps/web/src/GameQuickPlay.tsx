import { useEffect, useState } from 'react'
import type { CartridgeLocaleResources, CartridgeManifest, CartridgeOptionValue } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { WebGame } from './game-web.js'
import type { ProfilePreferences } from './storage.js'
import { CartridgePreparer } from './CartridgePreparer.js'
import { GameMenuActionIcon } from './GameMenu.js'
import { availableQuickPlayChoices, resolveQuickPlayValues, type QuickPlayValues } from '../../../packages/cartridge-sdk/src/quick-play-options.js'
import { resolveGamePlayOptions } from './game-settings.js'
import { useT } from './i18n.js'
import { QuickPlayCard, type QuickPlayChoice } from './QuickPlay.js'
import './quick-play.css'

export interface GameQuickPlayProps {
  game: WebGame
  manifest: CartridgeManifest
  locales: CartridgeLocaleResources
  profile: string
  canPlay: boolean
  preferences: ProfilePreferences
  launch: (level: GameLevel) => Promise<boolean | void> | void
  theme: 'light' | 'dark'
  reader: boolean
}

function savedKey(gameId: string, field: string, profile: string) {
  return 'aviarium:' + gameId + '-' + field + ':' + profile
}

/** Platform-owned Quick Play form for a cartridge that has no legacy menu adapter. */
export function GameQuickPlay({ game, manifest, locales, profile, canPlay, preferences,
  launch, theme, reader }: GameQuickPlayProps) {
  const t = useT()
  const fields = game.quickPlay?.fields ?? []
  const defaults = game.quickPlay?.defaults ?? {}
  const [values, setValues] = useState<Record<string, string>>(() => {
    const desired: QuickPlayValues = {}
    for (const field of fields) {
      let saved: string | null = null
      try { saved = localStorage.getItem(savedKey(game.id, field.key, profile)) } catch { /* Use the default. */ }
      const savedRaw = saved === null ? undefined
        : field.choices.find(choice => String(choice.value) === saved)?.value
      const fallback = (defaults[field.key] as CartridgeOptionValue | undefined) ?? field.choices[0]?.value
      const value = savedRaw ?? fallback
      if (value !== undefined) desired[field.key] = value
    }
    const resolved = resolveQuickPlayValues(fields, defaults, desired)
    return Object.fromEntries(fields.map(field => [field.key, String(resolved?.[field.key] ?? desired[field.key] ?? '')]))
  })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const playOptions = resolveGamePlayOptions(game.id, game.playOptions ?? [], preferences)
  const raw = Object.fromEntries(fields.flatMap(field => {
    const choice = field.choices.find(item => String(item.value) === values[field.key]) ??
      field.choices.find(item => item.value === defaults[field.key]) ?? field.choices[0]
    return choice ? [[field.key, choice.value] as const] : []
  }))
  const available = availableQuickPlayChoices(fields, raw)
  const board = Object.fromEntries(fields.map(field => [field.key, raw[field.key]]))

  useEffect(() => {
    for (const field of fields) {
      try { localStorage.setItem(savedKey(game.id, field.key, profile), values[field.key] ?? '') }
      catch { /* The selection stays usable without persistence. */ }
    }
  }, [fields, game.id, profile, values])

  function changeField(fieldKey: string, nextValue: string) {
    const field = fields.find(item => item.key === fieldKey)
    const choice = field?.choices.find(item => String(item.value) === nextValue)
    if (!field || !choice) return
    const resolved = resolveQuickPlayValues(fields, defaults, { ...raw, [fieldKey]: choice.value }, fieldKey)
    if (!resolved) return
    setValues(Object.fromEntries(fields.map(item => [item.key, String(resolved[item.key] ?? '')])))
  }

  const primary: QuickPlayChoice[] = fields.map(field => ({
    key: field.key,
    label: t(field.label),
    value: values[field.key] ?? '',
    choices: field.choices.flatMap((choice, index) => available.get(field.key)?.has(index)
      ? [{ value: String(choice.value), label: t(choice.label) }] : []),
    disabled: busy,
    onChange: value => changeField(field.key, value),
  }))
  function prepared(level: GameLevel) {
    void Promise.resolve(launch(level)).then(opened => {
      if (opened === false) setBusy(false)
    }).catch(error => {
      setBusy(false)
      setProblem(error instanceof Error ? error.message : t('The game could not prepare this puzzle.'))
    })
  }

  function failed() {
    setBusy(false)
    setProblem(t('The game could not prepare this puzzle.'))
  }

  return <>
    <QuickPlayCard title={t('Quick Play')} icon={<GameMenuActionIcon action="quick-play" size={20}/>}
      actionLabel={t('Start puzzle')} busyLabel={t('Preparing puzzle…')}
      primary={primary.length ? primary : undefined}
      busy={busy} disabled={!canPlay} problem={problem || undefined}
      onSubmit={() => {
        if (!canPlay || busy) return
        setBusy(true)
        setProblem('')
      }}/>
    {busy && <CartridgePreparer gameId={game.id} manifest={manifest} locales={locales} theme={theme} reader={reader}
      preferences={preferences} playOptions={playOptions} seedInput={{ board }} onPrepared={prepared}
      onError={failed} onCancel={() => setBusy(false)}/>}
  </>
}
