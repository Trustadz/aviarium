import { useState } from 'react'
import type { CartridgeLocaleResources, CartridgeManifest } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { PlayOptions } from '../../../packages/game-sdk/src/progress.js'
import type { WebGame } from './game-web.js'
import type { ProfilePreferences } from './storage.js'
import { CartridgePreparer } from './CartridgePreparer.js'
import { useT } from './i18n.js'
import { QuickPlayCard, type QuickPlayChoice, type QuickPlayOption } from './QuickPlay.js'
import './quick-play.css'

export interface GameQuickPlayProps {
  game: WebGame
  manifest: CartridgeManifest
  locales: CartridgeLocaleResources
  profile: string
  canPlay: boolean
  preferences: ProfilePreferences
  updatePreferences(patch: Partial<ProfilePreferences>): void
  launch: (level: GameLevel, options?: { playOptions?: PlayOptions }) => Promise<void> | void
  theme: 'light' | 'dark'
  reader: boolean
}

function savedKey(gameId: string, field: string, profile: string) {
  return 'aviarium:' + gameId + '-' + field + ':' + profile
}

/** Platform-owned Quick Play form for a cartridge that has no legacy menu adapter. */
export function GameQuickPlay({ game, manifest, locales, profile, canPlay, preferences, updatePreferences,
  launch, theme, reader }: GameQuickPlayProps) {
  const t = useT()
  const fields = game.quickPlay?.fields ?? []
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map(field => {
    let saved: string | null = null
    try { saved = localStorage.getItem(savedKey(game.id, field.key, profile)) } catch { /* Use the default. */ }
    const fallback = game.quickPlay?.defaults[field.key] ?? field.choices[0]?.value
    return [field.key, saved ?? String(fallback ?? '')]
  })))
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const playOptions: PlayOptions = Object.fromEntries((game.playOptions ?? []).map(option =>
    [option.key, Boolean(preferences[option.key] ?? option.default)]))
  const board = Object.fromEntries(fields.map(field => {
    const choice = field.choices.find(item => String(item.value) === values[field.key]) ?? field.choices[0]
    return [field.key, choice ? choice.value : values[field.key]]
  }))

  const primary: QuickPlayChoice[] = fields.map(field => ({
    key: field.key,
    label: t(field.label),
    value: values[field.key] ?? '',
    choices: field.choices.map(choice => ({ value: String(choice.value), label: t(choice.label) })),
    disabled: busy,
    onChange: value => {
      setValues(current => ({ ...current, [field.key]: value }))
      try { localStorage.setItem(savedKey(game.id, field.key, profile), value) } catch { /* The selection stays usable. */ }
    },
  }))
  const options: QuickPlayOption[] = (game.playOptions ?? []).map(option => ({
    key: option.key,
    label: t(option.label),
    checked: Boolean(preferences[option.key] ?? option.default),
    onChange: (checked: boolean) => updatePreferences({ [option.key]: checked }),
  }))

  function prepared(level: GameLevel) {
    void Promise.resolve(launch(level, { playOptions })).catch(error => {
      setBusy(false)
      setProblem(error instanceof Error ? error.message : t('The game could not prepare this puzzle.'))
    })
  }

  function failed() {
    setBusy(false)
    setProblem(t('The game could not prepare this puzzle.'))
  }

  return <>
    <QuickPlayCard title={t('Quick Play')} actionLabel={t('Start puzzle')} busyLabel={t('Preparing puzzle…')}
      primary={primary.length ? primary : undefined} options={options.length ? options : undefined}
      busy={busy} disabled={!canPlay} problem={problem || undefined}
      onSubmit={() => {
        if (!canPlay || busy) return
        setBusy(true)
        setProblem('')
      }}/>
    {busy && <section className="quick-play-preparation" aria-label={t('Quick Play')}>
      <CartridgePreparer gameId={game.id} manifest={manifest} locales={locales} theme={theme} reader={reader}
        preferences={preferences} playOptions={playOptions} seedInput={{ board }} onPrepared={prepared}
        onError={failed} onCancel={() => setBusy(false)}/>
    </section>}
  </>
}
