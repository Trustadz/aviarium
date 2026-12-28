import '../../cartridge-runtime/src/zod-config.js'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  startCartridgeRuntime, type RuntimeClient, type RuntimeInit, type RuntimeSettings,
} from '../../cartridge-runtime/src/index.js'
import type { TapThreeLevel, TapThreeSave } from '../src/contracts.js'
import { prepareInitialSave, prepareLevel } from './helpers.js'
import { RuntimeTapThree, type RuntimeTapThreeHandle } from './RuntimeTapThree.js'

const meta = __CARTRIDGE_PACKAGE__
const rootElement = document.getElementById('cartridge-root') ?? (() => {
  const element = document.createElement('div')
  element.id = 'cartridge-root'
  document.body.append(element)
  return element
})()

let client: RuntimeClient

interface Prepared {
  init: RuntimeInit
  level?: TapThreeLevel
  initialSave?: TapThreeSave
}

function Root() {
  const [prepared, setPrepared] = useState<Prepared>()
  const handleRef = useRef<RuntimeTapThreeHandle>(null)
  const readyRef = useRef<() => void>(undefined)

  useEffect(() => {
    const ready = new Promise<void>(resolve => { readyRef.current = resolve })
    client = startCartridgeRuntime(meta, {
      async onInit(init) {
        document.documentElement.lang = init.locale
        document.body.className = 'app ' + init.theme.className + (init.reader ? ' reader' : '')
        document.body.dataset.input = 'pointer'
        document.body.dataset.theme = init.themeMode
        document.documentElement.dataset.theme = init.themeMode
        rootElement.className = init.theme.className + ' tap-three-runtime'
        const level = prepareLevel(init)
        const initialSave = init.mode === 'gameplay' || init.mode === 'review'
          ? prepareInitialSave(init, level) : undefined
        setPrepared({ init, level, initialSave })
        return ready
      },
      async onCommand(command) {
        await handleRef.current?.command(command.action)
      },
      async onSettings(settings: RuntimeSettings) {
        document.body.classList.toggle('reader', settings.reader)
        document.body.dataset.theme = settings.themeMode
        document.documentElement.dataset.theme = settings.themeMode
      },
    })
  }, [])

  useEffect(() => {
    if (prepared?.init.mode !== 'seed-review' || !prepared.level || !client) return
    const timer = window.setTimeout(() => {
      if (client) client.prepared(prepared.level)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [prepared])

  if (!prepared || !client) return null
  if (prepared.init.mode === 'seed-review') return <SeedReviewHost onMounted={() => readyRef.current?.()}/>
  return <RuntimeTapThree ref={handleRef} init={prepared.init} client={client}
    initialSave={prepared.initialSave!} onMounted={() => readyRef.current?.()}/>
}

function SeedReviewHost({ onMounted }: { onMounted: () => void }) {
  useEffect(() => { onMounted() }, [onMounted])
  return <div className="tap-three-preview" aria-hidden="true"/>
}

createRoot(rootElement).render(<Root />)
