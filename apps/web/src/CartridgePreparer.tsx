import { useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import type { CartridgeLocaleResources, CartridgeManifest } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import { CartridgeHost, cartridgeNonce } from './cartridge-host.js'
import type { PreparationSeedInput } from './cartridge-preparation.js'
import { preparedLevel, runtimePreferences } from './cartridge-preparation.js'
import { useT } from './i18n.js'
import { usePlatformLabels } from './platform-labels.js'
import './cartridge-preparation.css'

export interface CartridgePreparerProps {
  gameId: string
  manifest: CartridgeManifest
  locales: CartridgeLocaleResources
  theme: 'light' | 'dark'
  reader: boolean
  preferences: Record<string, string | number | boolean | null | undefined>
  playOptions: Record<string, boolean | number | string | null>
  seedInput: PreparationSeedInput
  onPrepared: (level: GameLevel) => void
  onError: (error: { code: string; message: string }) => void
  onCancel?: () => void
  className?: string
}

/**
 * Platform-owned seed-review/preparation surface. The isolated runtime receives
 * the seed, version and game options and reports a prepared level; the platform
 * still owns attempts, saves and navigation.
 */
export function CartridgePreparer({ gameId, manifest, locales, theme, reader, preferences, playOptions,
  seedInput, onPrepared, onError, onCancel, className }: CartridgePreparerProps) {
  const t = useT()
  const { locale } = useIntl()
  const platformLabels = usePlatformLabels()
  const container = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ onPrepared, onError, onCancel })
  const failure = useRef<string | undefined>(undefined)
  const handled = useRef(false)
  const [ready, setReady] = useState(false)
  const [problem, setProblem] = useState<string>()
  callbacks.current = { onPrepared, onError, onCancel }

  function report(code: string, message: string) {
    if (failure.current) return
    failure.current = code
    setProblem(t('The game could not prepare this puzzle.'))
    callbacks.current.onError({ code, message })
  }

  const inputKey = JSON.stringify(seedInput)
  useEffect(() => {
    const element = container.current
    if (!element) return
    let active = true
    let host: CartridgeHost | undefined
    setReady(false)
    setProblem(undefined)
    failure.current = undefined
    handled.current = false
    const runtime = new CartridgeHost({
      gameId, instanceId: crypto.randomUUID(), attemptId: crypto.randomUUID(), mode: 'seed-review',
      manifest, locales, locale, platformLabels,
      level: null, seedInput, preferences: runtimePreferences(preferences), playOptions,
      reader, reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
      themeMode: theme, testMode: false, allowNewGame: false, challenge: false, replay: false,
      nonce: cartridgeNonce(), container: element,
      onReady: () => { if (active) setReady(true) },
      onStatus: () => undefined,
      onCheckpoint: async () => { throw new Error('state_change_not_allowed') },
      onResult: () => undefined,
      onMilestone: async () => undefined,
      onShare: () => undefined,
      onPrepared: value => {
        if (!active || handled.current) return
        const level = preparedLevel(value)
        if (!level) {
          report('prepared_level_invalid', 'prepared_level_invalid')
          host?.destroy()
          return
        }
        handled.current = true
        setReady(true)
        callbacks.current.onPrepared(level)
      },
      onControlRequest: action => {
        if (action === 'back') callbacks.current.onCancel?.()
      },
      onNewGame: async () => undefined,
      onError: error => {
        if (active) report(error.code, error.message)
      },
      onClosed: () => {
        if (active && !failure.current) report('runtime_closed', 'runtime_closed')
      },
    })
    host = runtime
    void runtime.start().then(
      () => { if (active) setReady(true) },
      error => { if (active) report('runtime_unavailable', error instanceof Error ? error.message : '') },
    )
    return () => {
      active = false
      runtime.destroy()
    }
    // The preparer is remounted when its request changes; display settings recreate it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, manifest, locales, locale, theme, reader, inputKey])

  return <div className={'cartridge-preparer' + (className ? ' ' + className : '')} data-ready={ready ? 'true' : 'false'}>
    {!ready && !problem && <p className="cartridge-preparer-status" role="status">{t('Preparing puzzle…')}</p>}
    {problem && <p className="cartridge-preparer-status error" role="alert">{problem}</p>}
    <div ref={container} className="cartridge-preparer-frame"/>
  </div>
}
