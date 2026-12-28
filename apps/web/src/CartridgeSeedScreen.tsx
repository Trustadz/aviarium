import { ArrowLeft } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CartridgeLocaleResources, CartridgeManifest } from '../../../packages/cartridge-sdk/src/manifest.js'
import { seedCodePrefix } from '../../../packages/game-sdk/src/seed-code.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { Game } from './game.js'
import type { ProfilePreferences } from './storage.js'
import { CartridgePreparer } from './CartridgePreparer.js'
import { resolveGamePlayOptions, restrictGamePreferences } from './game-settings.js'
import { reportSeedPlayed } from './seed-pool.js'
import { knownMessage, useT } from './i18n.js'
import type { Message } from './messages.js'
import './seed-screen.css'

type PreparedLevel = GameLevel & { difficulty?: string | null }

function runtimeSeedMessage(message: string): Message | undefined {
  if (message.includes('unsupported-version')) return 'This seed code uses an unsupported version.'
  if (message.includes('wrong-game')) return 'This seed code is for a different game.'
  if (message.includes('invalid-options') || message.includes('invalid_options'))
    return 'This seed code uses a board setting this game cannot generate.'
  if (message.includes('malformed')) return 'This seed code is invalid.'
  return undefined
}

export interface CartridgeSeedScreenProps {
  game: Game
  manifest: CartridgeManifest
  locales: CartridgeLocaleResources
  initialCode?: string
  preferences: ProfilePreferences
  theme: 'light' | 'dark'
  reader: boolean
  launch: (level: GameLevel) => Promise<boolean | void> | void
  back: () => void
}

/** Platform-owned Play Seed screen for a runtime-migrated cartridge. */
export function CartridgeSeedScreen({ game, manifest, locales, initialCode, preferences, theme, reader,
  launch, back }: CartridgeSeedScreenProps) {
  const t = useT()
  const initial = initialCode?.trim() ?? ''
  const [raw, setRaw] = useState(initial)
  const [query, setQuery] = useState(initial)
  const [prepared, setPrepared] = useState<PreparedLevel>()
  const [problem, setProblem] = useState<{ message: Message; retryable: boolean }>()
  const [startError, setStartError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const requestId = query + ':' + retry
  const requestRef = useRef(requestId)
  requestRef.current = requestId
  const playOptions = resolveGamePlayOptions(game.id, game.playOptions ?? [], preferences)

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(raw.trim()), 350)
    return () => window.clearTimeout(timer)
  }, [raw])

  useEffect(() => {
    setPrepared(undefined)
    setProblem(undefined)
    setStartError(undefined)
    setBusy(false)
  }, [raw])

  const trimmed = raw.trim()
  const checking = trimmed !== query
  const plausible = Boolean(query) && query.startsWith(seedCodePrefix)
  const invalid = !checking && Boolean(query) && !plausible
  const preparing = !checking && plausible && !prepared && !problem && !busy
  const showStart = !checking && plausible && (Boolean(prepared) || preparing || busy)

  function prepareFailed(failure: { code: string; message: string }) {
    if (requestRef.current !== requestId) return
    setPrepared(undefined)
    const mapped = runtimeSeedMessage(failure.message || failure.code)
    setProblem({
      message: mapped ?? 'The game could not prepare this puzzle.',
      retryable: !mapped,
    })
  }

  async function start() {
    if (!prepared || busy) return
    setBusy(true)
    setStartError(undefined)
    const sharedSeed = (prepared as GameLevel & { seed?: string }).seed
    if (game.generation?.pool && sharedSeed) {
      void reportSeedPlayed(game.id, sharedSeed, game.generation.version, prepared.difficulty ?? undefined, 'shared')
    }
    try {
      const opened = await Promise.resolve(launch(prepared))
      if (opened === false) setBusy(false)
    } catch (reason) {
      setStartError(reason instanceof Error ? reason.message : t('The game could not prepare this puzzle.'))
      setBusy(false)
    }
  }

  return <section className="catalog seed-screen" aria-labelledby="seed-title">
    <div className="game-navigation seed-screen-back">
      <button className="text-button back" onClick={back}><ArrowLeft size={17}/> {t('Back')}</button>
    </div>
    <h1 id="seed-title">{t('Play a seed')}</h1>
    <label className="seed-code-field">
      <span>{t('Seed code')}</span>
      <input value={raw} maxLength={4000} placeholder={t('Paste or enter a code')} autoComplete="off"
        spellCheck={false} aria-invalid={invalid || problem ? true : undefined}
        onChange={event => setRaw(event.target.value)}/>
    </label>
    {invalid && <p className="error" role="alert">{t('This seed code is invalid.')}</p>}
    {problem && <>
      <p className="error" role="alert">{knownMessage(t, problem.message)}</p>
      {problem.retryable && <button type="button" className="secondary seed-retry" onClick={() => {
        setProblem(undefined)
        setPrepared(undefined)
        setRetry(value => value + 1)
      }}>{t('Try again')}</button>}
    </>}
    {prepared && <div className="seed-result" role="status">
      <strong>{knownMessage(t, game.title, game.id)}</strong>
      <span>{knownMessage(t, prepared.title, game.id)}</span>
      {prepared.difficulty && prepared.difficulty !== prepared.title &&
        <span>{knownMessage(t, prepared.difficulty, game.id)}</span>}
    </div>}
    {startError && <p className="error" role="alert">{knownMessage(t, startError)}</p>}
    {showStart && <button type="button" className="primary seed-start" disabled={!prepared || busy} onClick={() => { void start() }}>
      {busy || preparing ? <span className="loading-spinner" aria-hidden="true"/> : null}
      {busy ? t('Starting…') : preparing ? t('Preparing puzzle…') : t('Start puzzle')}
    </button>}
    {preparing && <CartridgePreparer gameId={game.id} manifest={manifest} locales={locales}
      theme={theme} reader={reader} preferences={restrictGamePreferences(preferences, game.preferenceKeys)} playOptions={playOptions}
      seedInput={{ code: query }} onPrepared={level => {
        if (requestRef.current !== requestId) return
        setPrepared(level as PreparedLevel)
        setProblem(undefined)
      }} onError={prepareFailed}/>}
  </section>
}
