import { useEffect, useRef } from 'react'
import { useIntl } from 'react-intl'
import type { CartridgeLocaleResources, CartridgeManifest } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import { CartridgeHost, cartridgeNonce } from './cartridge-host.js'
import type { PreparationSeedInput } from './cartridge-preparation.js'
import { preparedLevel, runtimePreferences } from './cartridge-preparation.js'
import { usePlatformLabels } from './platform-labels.js'
import './cartridge-preparation.css'

export interface CartridgePreparerProps {
  gameId: string
  manifest: CartridgeManifest
  locales: CartridgeLocaleResources
  theme: 'light' | 'dark'
  reader: boolean
  preferences: Record<string, unknown>
  playOptions: Record<string, boolean | number | string | null>
  seedInput: PreparationSeedInput
  onPrepared: (level: GameLevel) => void
  onError: (error: { code: string; message: string }) => void
  onCancel?: () => void
  className?: string
}

/**
 * Platform-owned seed-review/preparation. The runtime is offscreen: the
 * platform needs the prepared level, not a playable or visible preview. The
 * platform still owns all attempts, saves, navigation and error presentation.
 */
export function CartridgePreparer({ gameId, manifest, locales, theme, reader, preferences, playOptions,
  seedInput, onPrepared, onError, onCancel, className }: CartridgePreparerProps) {
  const { locale } = useIntl()
  const platformLabels = usePlatformLabels()
  const container = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ onPrepared, onError, onCancel })
  const failure = useRef<string | undefined>(undefined)
  const handled = useRef(false)
  const preparedTimer = useRef<number | undefined>(undefined)
  const mountTimer = useRef<number | undefined>(undefined)
  callbacks.current = { onPrepared, onError, onCancel }

  function clearPreparationTimers() {
    if (preparedTimer.current !== undefined) {
      window.clearTimeout(preparedTimer.current)
      preparedTimer.current = undefined
    }
    if (mountTimer.current !== undefined) {
      window.clearTimeout(mountTimer.current)
      mountTimer.current = undefined
    }
  }

  function report(code: string, message: string) {
    if (failure.current) return
    failure.current = code
    console.error('Cartridge preparation failed:', code, message)
    clearPreparationTimers()
    callbacks.current.onError({ code, message })
  }

  const inputKey = JSON.stringify(seedInput)
  useEffect(() => {
    const element = container.current
    if (!element) return
    let active = true
    let host: CartridgeHost | undefined
    failure.current = undefined
    handled.current = false
    clearPreparationTimers()
    mountTimer.current = window.setTimeout(() => {
      if (!active || handled.current) return
      report('runtime_prepared_timeout', 'runtime_prepared_timeout')
      host?.destroy()
    }, 20_000)
    const runtime = new CartridgeHost({
      gameId, instanceId: crypto.randomUUID(), attemptId: crypto.randomUUID(), mode: 'seed-review',
      manifest, locales, locale, platformLabels,
      level: null, seedInput, preferences: runtimePreferences({ ...preferences, ...playOptions }), playOptions,
      reader, reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
      themeMode: theme, testMode: false, allowNewGame: false, challenge: false, replay: false,
      nonce: cartridgeNonce(), container: element,
      onReady: () => {
        if (!active || handled.current || preparedTimer.current !== undefined) return
        preparedTimer.current = window.setTimeout(() => {
          if (!active || handled.current) return
          report('runtime_prepared_timeout', 'runtime_prepared_timeout')
          host?.destroy()
        }, 10_000)
      },
      onStatus: () => undefined,
      onCheckpoint: async () => { throw new Error('state_change_not_allowed') },
      onResult: () => undefined,
      onMilestone: async () => undefined,
      onShare: () => undefined,
      onPrepared: value => {
        if (!active || handled.current) return
        const level = preparedLevel(value, gameId)
        if (!level) {
          report('prepared_level_invalid', 'prepared_level_invalid')
          host?.destroy()
          return
        }
        handled.current = true
        clearPreparationTimers()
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
      () => undefined,
      error => { if (active) report('runtime_unavailable', error instanceof Error ? error.message : '') },
    )
    return () => {
      active = false
      clearPreparationTimers()
      runtime.destroy()
    }
    // The preparer is remounted when its request changes; display settings recreate it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, manifest, locales, locale, theme, reader, inputKey])

  // The frame stays in the document so the isolated runtime can complete its
  // handshake, but it is clipped and inert: no player-visible board preview.
  return <div className={'cartridge-preparer' + (className ? ' ' + className : '')} aria-hidden="true" inert>
    <div ref={container} className="cartridge-preparer-frame"/>
  </div>
}
