import { ArrowLeft, ChevronDown } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import type { CartridgeLocaleResources, CartridgeManifest } from '../../../packages/cartridge-sdk/src/manifest.js'
import { formatSeedCode, parseSeedCode, type SeedBoard, type SeedError, type SeedOptions, type SeedPayload } from '../../../packages/game-sdk/src/seed-code.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { PlayOptions } from '../../../packages/game-sdk/src/progress.js'
import type { WebGame } from './game-web.js'
import type { ProfilePreferences } from './storage.js'
import { BrandSelect } from './BrandSelect.js'
import { CartridgePreparer } from './CartridgePreparer.js'
import { gameText } from './cartridge-text.js'
import { knownMessage, useT } from './i18n.js'
import type { Message } from './messages.js'
import './quick-play.css'
import './seed-screen.css'

interface ParsedSeed {
  payload: SeedPayload
  board: SeedBoard
  options: SeedOptions
}

function parseSeedForGame(code: string, gameId: string, manifest: CartridgeManifest):
  { ok: true; value: ParsedSeed } | { ok: false; error: SeedError } {
  const parsed = parseSeedCode(code, gameId)
  if (!parsed.ok) return parsed
  const fields = manifest.options.quickPlay.fields
  const fieldByKey = new Map(fields.map(field => [field.key, field]))
  for (const key of Object.keys(parsed.value.board)) {
    if (!fieldByKey.has(key)) return { ok: false, error: 'invalid-options' }
  }
  const board: SeedBoard = {}
  for (const field of fields) {
    const existing = parsed.value.board[field.key]
    if (existing !== undefined) {
      if (!field.choices.some(choice => String(choice.value) === String(existing)))
        return { ok: false, error: 'invalid-options' }
      board[field.key] = existing
      continue
    }
    const fallback = manifest.options.quickPlay.defaults?.[field.key] ?? field.choices[0]?.value
    if (fallback === undefined) return { ok: false, error: 'invalid-options' }
    board[field.key] = fallback
  }
  const options: SeedOptions = {}
  for (const option of manifest.options.playOptions) {
    const value = parsed.value.options[option.key]
    options[option.key] = typeof value === 'boolean' ? value : option.default
  }
  return { ok: true, value: { payload: parsed.value, board, options } }
}

function sameValues(left: SeedBoard, right: SeedBoard) {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  return [...keys].every(key => left[key] === right[key])
}

function sameOptions(left: SeedOptions, right: SeedOptions) {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  return [...keys].every(key => Boolean(left[key]) === Boolean(right[key]))
}

function seedErrorMessage(t: ReturnType<typeof useT>, error: SeedError) {
  switch (error) {
    case 'unsupported-version': return t('This seed code uses an unsupported version.')
    case 'wrong-game': return t('This seed code is for a different game.')
    case 'invalid-options': return t('This seed code has options this game cannot use.')
    default: return t('This seed code is invalid.')
  }
}

function runtimeSeedMessage(message: string): Message | undefined {
  if (message.includes('unsupported-version')) return 'This seed code uses an unsupported version.'
  if (message.includes('wrong-game')) return 'This seed code is for a different game.'
  if (message.includes('invalid-options') || message.includes('invalid_options'))
    return 'This seed code has options this game cannot use.'
  if (message.includes('malformed')) return 'This seed code is invalid.'
  return undefined
}

export interface CartridgeSeedScreenProps {
  game: WebGame
  manifest: CartridgeManifest
  locales: CartridgeLocaleResources
  initialCode?: string
  preferences: ProfilePreferences
  theme: 'light' | 'dark'
  reader: boolean
  launch: (level: GameLevel, options?: { playOptions?: PlayOptions }) => Promise<boolean | void> | void
  back: () => void
}

/** Platform-owned seed review for a runtime-migrated cartridge. */
export function CartridgeSeedScreen({ game, manifest, locales, initialCode, preferences, theme, reader,
  launch, back }: CartridgeSeedScreenProps) {
  const t = useT()
  const initial = useMemo(() => initialCode ? parseSeedForGame(initialCode, game.id, manifest) : undefined,
    [initialCode, game.id, manifest])
  const [raw, setRaw] = useState(initialCode ?? '')
  const [loaded, setLoaded] = useState<ParsedSeed | undefined>(() => initial?.ok ? initial.value : undefined)
  const [error, setError] = useState<SeedError | undefined>(() => initial && !initial.ok ? initial.error : undefined)
  const [prepared, setPrepared] = useState<GameLevel>()
  const [problem, setProblem] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const optionsId = useId()

  const fields = manifest.options.quickPlay.fields
  const playOptions = manifest.options.playOptions
  const board = loaded?.board ?? {}
  const options = loaded?.options ?? {}
  const boardChanged = Boolean(loaded && !sameValues(board, loaded.payload.board))
  const optionsChanged = Boolean(loaded && !sameOptions(options, loaded.payload.options))
  const currentCode = loaded ? formatSeedCode({
    game: game.id, version: loaded.payload.version, seed: loaded.payload.seed, board, options,
  }) : ''
  const inputKey = loaded ? JSON.stringify({
    seed: loaded.payload.seed, version: loaded.payload.version, board,
  }) : ''
  const inputKeyRef = useRef(inputKey)
  inputKeyRef.current = inputKey

  function load(code = raw) {
    setRaw(code)
    setProblem(undefined)
    setPrepared(undefined)
    setCopied(false)
    const result = parseSeedForGame(code, game.id, manifest)
    if (!result.ok) {
      setError(result.error)
      setLoaded(undefined)
      return
    }
    setError(undefined)
    setLoaded(result.value)
  }

  async function copy() {
    if (!currentCode) return
    try {
      await navigator.clipboard.writeText(currentCode)
      setCopied(true)
    } catch {
      window.prompt(t('Copy code'), currentCode)
    }
  }

  function updateBoard(key: string, value: string | number | boolean) {
    setProblem(undefined)
    setPrepared(undefined)
    setLoaded(current => current ? { ...current, board: { ...current.board, [key]: value } } : current)
  }

  function updateOption(key: string, checked: boolean) {
    setProblem(undefined)
    setLoaded(current => current ? { ...current, options: { ...current.options, [key]: checked } } : current)
  }

  async function start() {
    if (!loaded || !prepared || busy) return
    setBusy(true)
    setProblem(undefined)
    try {
      const opened = await Promise.resolve(launch(prepared, { playOptions: options }))
      if (opened === false) setBusy(false)
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : t('The game could not prepare this puzzle.'))
      setBusy(false)
    }
  }

  const summary = loaded ? fields.map(field => {
    const choice = field.choices.find(item => String(item.value) === String(board[field.key]))
    const value = choice?.label ? gameText(choice.label, locales) : String(board[field.key] ?? '')
    const label = t(gameText(field.label, locales))
    return value ? label + ': ' + t(value as Message) : label
  }).join(' · ') : ''
  const preparing = Boolean(loaded) && !prepared && !problem

  return <section className="catalog seed-screen" aria-labelledby="seed-title">
    <div className="game-navigation seed-screen-back">
      <button className="text-button back" onClick={back}><ArrowLeft size={17}/> {game.title}</button>
    </div>
    <h1 id="seed-title">{t('Play a seed')}</h1>
    <p className="seed-screen-intro">{loaded ? t('Review the puzzle and adjust its options.')
      : t('Use a code shared by another player.')}</p>
    <form className="seed-card" onSubmit={event => { event.preventDefault(); load() }}>
      <label className="seed-code-field">
        <span>{t('Seed code')}</span>
        <input value={raw} maxLength={4000} placeholder={t('Paste or enter a code')}
          onChange={event => setRaw(event.target.value)} aria-invalid={error ? true : undefined}/>
      </label>
      <button className="primary" type="submit">{t('Load seed')}</button>
    </form>
    {error && <p className="error" role="alert">{seedErrorMessage(t, error)}</p>}
    {loaded && <>
      <div className="seed-loaded-line"><strong>{game.title}{summary ? ' · ' + summary : ''}</strong>
        {boardChanged && <span>{t('Board settings changed')}</span>}
      </div>
      {fields.length > 0 && <details className="seed-card seed-board-settings">
        <summary><span>{t('Board settings')}</span><ChevronDown size={18} aria-hidden="true"/></summary>
        <div className="seed-board-fields">
          {fields.map(field => <label className="quick-play-option-select" key={field.key}>
            <span>{t(gameText(field.label, locales))}</span>
            <BrandSelect value={String(board[field.key] ?? field.choices[0]?.value ?? '')}
              onChange={event => {
                const choice = field.choices.find(item => String(item.value) === event.target.value)
                if (choice) updateBoard(field.key, choice.value)
              }}>
              {field.choices.map(choice => <option key={String(choice.value)} value={String(choice.value)}>
                {t(choice.label ? gameText(choice.label, locales) : String(choice.value) as Message)}
              </option>)}
            </BrandSelect>
          </label>)}
        </div>
      </details>}
      {boardChanged && <p className="seed-warning" role="status">
        {t('Changing board settings changes the puzzle. The seed stays the same.')}
      </p>}
      {playOptions.length > 0 && <section className="seed-card seed-options" aria-labelledby={optionsId}>
        <h2 id={optionsId}>{t('Play options')}</h2>
        <p>{optionsChanged ? t('Play options changed for this play.') : t('Loaded from the shared code.')}</p>
        {playOptions.map(option => <label className="quick-play-option-switch" key={option.key}>
          <span>{t(gameText(option.label, locales))}</span>
          <input type="checkbox" role="switch" checked={Boolean(options[option.key] ?? option.default)}
            onChange={event => updateOption(option.key, event.target.checked)}/>
        </label>)}
      </section>}
      {problem && <p className="error" role="alert">{knownMessage(t, problem)}</p>}
      {!problem && <CartridgePreparer key={inputKey} gameId={game.id} manifest={manifest} locales={locales}
        theme={theme} reader={reader} preferences={preferences} playOptions={options}
        seedInput={{ seed: loaded.payload.seed, version: loaded.payload.version, board }}
        onPrepared={level => {
          if (inputKeyRef.current !== inputKey) return
          setPrepared(level)
          setProblem(undefined)
        }}
        onError={failure => {
          if (inputKeyRef.current !== inputKey) return
          setPrepared(undefined)
          setProblem(runtimeSeedMessage(failure.message) ?? 'The game could not prepare this puzzle.')
        }}/>}
      <button className="primary seed-start" disabled={!prepared || busy} onClick={() => { void start() }}>
        {(busy || preparing) && <span className="loading-spinner" aria-hidden="true"/>}
        {busy || preparing ? t('Preparing puzzle…') : t('Start puzzle')}
      </button>
      <p className="muted seed-note">{t('Uses the same puzzle with your selected options.')}</p>
      <button className="secondary seed-copy" onClick={() => { void copy() }}>{copied ? t('Copied') : t('Copy code')}</button>
    </>}
  </section>
}
