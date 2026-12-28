import { useEffect, useMemo, useRef, useState } from 'react'
import type { CartridgeLocaleResources, CartridgeManifest, CartridgeOptionValue } from '../../../packages/cartridge-sdk/src/manifest.js'
import { availableQuickPlayChoices, resolveQuickPlayValues, type QuickPlayValues } from '../../../packages/cartridge-sdk/src/quick-play-options.js'
import { betaGamesEnabled } from '../../../packages/game-sdk/src/preferences.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { Game } from './game.js'
import type { ProfilePreferences } from './storage.js'
import { CartridgePreparer } from './CartridgePreparer.js'
import type { PreparationSeedInput } from './cartridge-preparation.js'
import { GameMenuActionIcon } from './GameMenu.js'
import { resolveGamePlayOptions, restrictGamePreferences } from './game-settings.js'
import { knownMessage, useT } from './i18n.js'
import { pickPoolSeed, reportSeedPlayed, warmPool } from './seed-pool.js'
import { QuickPlayCard, type QuickPlayChoice } from './QuickPlay.js'
import './quick-play.css'

export interface GameQuickPlayProps {
  game: Game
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

/** Platform-owned Quick Play form for a cartridge runtime. */
export function GameQuickPlay({ game, manifest, locales, profile, canPlay, preferences,
  launch, theme, reader }: GameQuickPlayProps) {
  const t = useT()
  const fields = game.quickPlay?.fields ?? []
  const defaults = game.quickPlay?.defaults ?? {}
  const betaEnabled = betaGamesEnabled(preferences)
  // Remember per-field choices as strings for the form controls. Values of
  // currently hidden fields are preserved here, but only offerable fields are
  // persisted or sent to generation.
  const [desired, setDesired] = useState<Record<string, string>>(() => {
    const result: Record<string, string> = {}
    for (const field of fields) {
      let saved: string | null = null
      try { saved = localStorage.getItem(savedKey(game.id, field.key, profile)) } catch { /* Use the default. */ }
      const savedChoice = saved === null ? undefined
        : field.choices.find(choice => String(choice.value) === saved)?.value
      const fallback = (defaults[field.key] as CartridgeOptionValue | undefined) ?? field.choices[0]?.value
      const value = savedChoice ?? fallback
      if (value !== undefined) result[field.key] = String(value)
    }
    return result
  })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [preparation, setPreparation] = useState<{
    key: number
    seedInput: PreparationSeedInput
    poolTier?: string
    poolSeed?: string
  }>()
  const prepareId = useRef(0)
  const active = useRef(true)

  const desiredValues = useMemo<QuickPlayValues>(() => Object.fromEntries(fields.flatMap(field => {
    const choice = field.choices.find(item => String(item.value) === desired[field.key])
    return choice ? [[field.key, choice.value] as const] : []
  })), [fields, desired])
  // Resolve against the current beta preference and the conditional field
  // declarations, so a hidden or beta-disabled saved choice never leaks into
  // generation. Hidden fields still contribute their remembered form state.
  const resolved = useMemo(() => resolveQuickPlayValues(fields, defaults, desiredValues, undefined, { betaEnabled }),
    [fields, defaults, desiredValues, betaEnabled])
  const values = Object.fromEntries(fields.map(field => {
    const value = resolved?.[field.key] ?? desiredValues[field.key] ?? desired[field.key]
    return [field.key, value === undefined ? '' : String(value)]
  }))
  const selection: QuickPlayValues = resolved ?? desiredValues
  const available = availableQuickPlayChoices(fields, selection, { betaEnabled })
  // A field with no offerable choice is hidden (including one whose conditional
  // `requires` is unsatisfied). A multi-choice field filtered down to a single
  // offerable choice is redundant and hidden as well, matching the previous
  // Variation behaviour when beta games are off.
  const visibleFields = fields.filter(field => {
    const count = available.get(field.key)?.size ?? 0
    return count > 0 && (field.choices.length === 1 || count > 1)
  })
  // Only rendered fields contribute to generation. Fields hidden by
  // conditional visibility, beta filtering or single-choice redundancy are not
  // sent, so remembered or stale hidden values cannot affect the puzzle.
  const board = Object.fromEntries(visibleFields.flatMap(field => {
    const indices = available.get(field.key)
    if (!indices?.size) return []
    const selected = selection[field.key]
    if (field.choices.some((choice, index) => indices.has(index) && choice.value === selected))
      return [[field.key, selected]]
    const first = field.choices.find((_, index) => indices.has(index))
    return first ? [[field.key, first.value]] : []
  }))
  const persistedKey = JSON.stringify(visibleFields.map(field => [field.key, values[field.key] ?? '']))

  useEffect(() => {
    for (const field of visibleFields) {
      try { localStorage.setItem(savedKey(game.id, field.key, profile), values[field.key] ?? '') }
      catch { /* The selection stays usable without persistence. */ }
    }
    // Hidden fields are deliberately not written: their last offerable choice
    // stays remembered (for example Color when beta games are switched off).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id, profile, persistedKey])

  function changeField(fieldKey: string, nextValue: string) {
    const field = fields.find(item => item.key === fieldKey)
    const choice = field?.choices.find(item => String(item.value) === nextValue)
    if (!field || !choice) return
    setDesired(current => {
      const next = { ...current }
      // Keep the currently offered visible choices in the desired state while
      // preserving remembered values for hidden fields.
      for (const item of visibleFields) if (values[item.key] !== undefined) next[item.key] = values[item.key]!
      next[fieldKey] = String(choice.value)
      return next
    })
  }

  const pool = game.generation?.pool && game.generation.tiers?.length
    ? { version: game.generation.version, tiers: game.generation.tiers } : undefined
  const poolKey = pool ? game.id + ':' + pool.version + ':' + pool.tiers.join(',') : ''
  const poolTier = pool
    ? Object.values(board).find(value => typeof value === 'string' && pool.tiers.includes(value)) as string | undefined
    : undefined

  useEffect(() => {
    if (!pool) return
    // Prefetch every approved tier list so a later start can still use the
    // platform seed pool offline; a reconnect refreshes the lists.
    void warmPool(game.id, pool.version, pool.tiers)
    const refresh = () => { void warmPool(game.id, pool.version, pool.tiers, true) }
    window.addEventListener('online', refresh)
    return () => { window.removeEventListener('online', refresh); prepareId.current += 1 }
    // The pool identity is captured by poolKey; the list itself comes from the
    // generated metadata and does not change for this game version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolKey])

  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
      prepareId.current += 1
    }
  }, [])

  const playOptions = resolveGamePlayOptions(game.id, game.playOptions ?? [], preferences)
  const primary: QuickPlayChoice[] = visibleFields.map(field => ({
    key: field.key,
    label: knownMessage(t, field.label, game.id),
    value: values[field.key] ?? '',
    choices: field.choices.flatMap((choice, index) => available.get(field.key)?.has(index)
      ? [{ value: String(choice.value), label: knownMessage(t, choice.label, game.id) }] : []),
    disabled: busy,
    onChange: value => changeField(field.key, value),
  }))
  function prepared(level: GameLevel) {
    const preparedSeed = (level as GameLevel & { seed?: string }).seed
    if (pool && preparation?.poolTier && preparedSeed) {
      const version = (level as GameLevel & { generatorVersion?: number }).generatorVersion ?? pool.version
      void reportSeedPlayed(game.id, preparedSeed, version, preparation.poolTier,
        preparation.poolSeed === preparedSeed ? 'pregen' : 'played')
    }
    void Promise.resolve(launch(level)).then(opened => {
      if (opened === false) setBusy(false)
    }).catch(error => {
      console.error('Quick Play could not open the prepared puzzle:', error)
      setBusy(false)
      setProblem(error instanceof Error ? error.message : t('The game could not prepare this puzzle.'))
    })
  }

  function failed(error?: { code?: string; message?: string }) {
    console.error('Quick Play preparation failed:', error?.code, error?.message)
    setBusy(false)
    setPreparation(undefined)
    setProblem(t('The game could not prepare this puzzle.'))
  }

  async function start() {
    if (!canPlay || busy) return
    const requestId = ++prepareId.current
    setBusy(true)
    setProblem('')
    setPreparation(undefined)
    let seedInput: PreparationSeedInput = { board }
    let poolSeed: string | undefined
    if (pool && poolTier) {
      try {
        const entry = await pickPoolSeed(game.id, poolTier, pool.version, 2)
        if (requestId !== prepareId.current || !active.current) return
        if (entry) {
          seedInput = { seed: entry.seed, version: pool.version, board }
          poolSeed = entry.seed
        }
      } catch {
        // Fall through to runtime generation with no pool seed.
      }
    }
    if (requestId !== prepareId.current || !active.current) return
    setPreparation({ key: requestId, seedInput, ...(poolTier ? { poolTier } : {}), ...(poolSeed ? { poolSeed } : {}) })
  }

  return <>
    <QuickPlayCard title={t('Quick Play')} icon={<GameMenuActionIcon action="quick-play" size={20}/>}
      actionLabel={t('Start puzzle')} busyLabel={t('Preparing puzzle…')}
      primary={primary.length ? primary : undefined}
      busy={busy} disabled={!canPlay} problem={problem || undefined}
      onSubmit={() => { void start() }}/>
    {busy && preparation && <CartridgePreparer key={preparation.key}
      gameId={game.id} manifest={manifest} locales={locales} theme={theme} reader={reader}
      preferences={restrictGamePreferences(preferences, game.preferenceKeys)} playOptions={playOptions}
      seedInput={preparation.seedInput} onPrepared={prepared}
      onError={failed} onCancel={() => { setPreparation(undefined); setBusy(false) }}/>}
  </>
}
