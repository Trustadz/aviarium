import '../../cartridge-runtime/src/zod-config.js'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  startCartridgeRuntime, type RuntimeClient, type RuntimeHintAction, type RuntimeInit, type RuntimeSettings,
} from '../../cartridge-runtime/src/index.js'
import type { NonogramLevel, NonogramSave } from '../src/contracts.js'
import { prepareInitialSave, prepareLevel, prepareSeedLevel, translator } from './helpers.js'
import { RuntimeNonograms, type RuntimeNonogramsHandle } from './RuntimeNonograms.js'
import { guideDemoContent } from './RuntimeNonogramsGuide.js'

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
  level?: NonogramLevel
  initialSave?: NonogramSave
  demoId?: string
}

function GuideHost({ init, demoId, onMounted }: { init: RuntimeInit; demoId: string; onMounted: () => void }) {
  const Demo = guideDemoContent[demoId as keyof typeof guideDemoContent] as
    (typeof guideDemoContent[keyof typeof guideDemoContent]) | undefined
  useEffect(() => {
    if (Demo) onMounted()
    // The demo is fixed for this runtime instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoId])
  if (!Demo) return null
  return <div className="cds nonogram-guide-runtime"><Demo translate={translator(init)}/></div>
}

function Root() {
  const [prepared, setPrepared] = useState<Prepared>()
  const [reader, setReader] = useState(false)
  const handleRef = useRef<RuntimeNonogramsHandle>(null)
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
        rootElement.className = init.theme.className + ' nonogram-runtime'
        setReader(init.reader)
        if (init.mode === 'guide-demo') {
          const demoId = init.demoId ?? ''
          if (!(demoId in guideDemoContent)) throw new Error('unknown_guide_demo')
          setPrepared({ init, demoId })
          return ready
        }
        if (init.mode === 'seed-review') {
          const level = await prepareSeedLevel(init)
          setPrepared({ init, level })
          return ready
        }
        const level = await prepareLevel(init)
        const initialSave = init.mode === 'gameplay' || init.mode === 'review'
          ? prepareInitialSave(init, level) : undefined
        setPrepared({ init, level, initialSave })
        return ready
      },
      async onCommand(command) {
        await handleRef.current?.command(command.action)
      },
      async onHintAction(action: RuntimeHintAction) {
        handleRef.current?.hintAction(action)
      },
      async onSettings(settings: RuntimeSettings) {
        document.body.classList.toggle('reader', settings.reader)
        document.body.dataset.theme = settings.themeMode
        document.documentElement.dataset.theme = settings.themeMode
        setReader(settings.reader)
      },
    })
  }, [])

  useEffect(() => {
    if (prepared?.init.mode !== 'seed-review' || !prepared.level || !client) return
    // Let the runtime client post its ready handshake first. The host also
    // buffers prepared until ready; this keeps the normal sequence ordered.
    const timer = window.setTimeout(() => {
      if (client) client.prepared(prepared.level)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [prepared])

  if (!prepared || !client) return null
  if (prepared.init.mode === 'guide-demo')
    return <GuideHost init={prepared.init} demoId={prepared.demoId ?? ''} onMounted={() => readyRef.current?.()}/>
  if (prepared.init.mode === 'seed-review') return <SeedReviewHost onMounted={() => readyRef.current?.()}/>
  return <RuntimeNonograms ref={handleRef} init={prepared.init} client={client} level={prepared.level!}
    initialSave={prepared.initialSave!} reader={reader} onMounted={() => readyRef.current?.()}/>
}

function SeedReviewHost({ onMounted }: { onMounted: () => void }) {
  useEffect(() => { onMounted() }, [onMounted])
  return <div className="nonogram-runtime-preview" aria-hidden="true"/>
}

createRoot(rootElement).render(<Root />)
