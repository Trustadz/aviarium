import { useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import type { CartridgeLocaleResources, CartridgeManifest } from '../../../packages/cartridge-sdk/src/manifest.js'
import { CartridgeHost, cartridgeNonce } from './cartridge-host.js'
import { runtimePreferences } from './cartridge-preparation.js'
import { useT } from './i18n.js'
import { usePlatformLabels } from './platform-labels.js'
import './cartridge-preparation.css'

export interface CartridgeGuideExampleProps {
  gameId: string
  manifest: CartridgeManifest
  locales: CartridgeLocaleResources
  demoId: string
  theme: 'light' | 'dark'
  reader: boolean
}

/** One guide interactive example in its own isolated demo runtime. */
export function CartridgeGuideExample({ gameId, manifest, locales, demoId, theme, reader }: CartridgeGuideExampleProps) {
  const t = useT()
  const { locale } = useIntl()
  const platformLabels = usePlatformLabels()
  const container = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [problem, setProblem] = useState(false)

  useEffect(() => {
    const element = container.current
    if (!element) return
    let active = true
    setReady(false)
    setProblem(false)
    const runtime = new CartridgeHost({
      gameId, instanceId: crypto.randomUUID(), attemptId: crypto.randomUUID(), mode: 'guide-demo',
      manifest, locales, locale, platformLabels,
      level: null, demoId, preferences: runtimePreferences({}), playOptions: {},
      reader, reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
      themeMode: theme, testMode: false, allowNewGame: false, challenge: false, replay: false,
      nonce: cartridgeNonce(), container: element,
      onReady: () => { if (active) setReady(true) },
      onStatus: () => undefined,
      onCheckpoint: async () => { throw new Error('state_change_not_allowed') },
      onResult: () => undefined,
      onMilestone: async () => undefined,
      onShare: () => undefined,
      onPrepared: () => undefined,
      onControlRequest: () => undefined,
      onNewGame: async () => undefined,
      onError: () => { if (active) setProblem(true) },
      onClosed: () => { if (active) setProblem(true) },
    })
    void runtime.start().then(
      () => { if (active) setReady(true) },
      () => { if (active) setProblem(true) },
    )
    return () => {
      active = false
      runtime.destroy()
    }
    // The example is remounted when its display settings or demo change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, manifest, locales, demoId, locale, theme, reader])

  return <div className="cartridge-guide-example" data-demo={demoId} data-ready={ready ? 'true' : 'false'}>
    {!ready && !problem && <p role="status">{t('Loading…')}</p>}
    {problem && <p role="alert">{t('This game is not available in this version.')}</p>}
    <div ref={container} className="cartridge-guide-frame"/>
  </div>
}
