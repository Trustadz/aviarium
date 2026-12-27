import '../../cartridge-runtime/src/zod-config.js'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  startCartridgeRuntime, type RuntimeClient, type RuntimeInit, type RuntimeSettings,
} from '../../cartridge-runtime/src/index.js'
import { parseSokobanContent, sokobanBoard, type SokobanBoard as SokobanBoardModel, type SokobanContent } from '../src/board.js'
import type { SokobanLevel, SokobanSave } from '../src/contracts.js'
import { prepareInitialSave, prepareLevel } from './helpers.js'
import { RuntimeSokoban, type RuntimeSokobanHandle } from './RuntimeSokoban.js'
import { RuntimeSokobanGuide } from './RuntimeSokobanGuide.js'
import { RuntimeSokobanPreview } from './RuntimeSokobanPreview.js'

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
  level: SokobanLevel
  content: SokobanContent
  board: SokobanBoardModel
  initialSave?: SokobanSave
}

function Root() {
  const [prepared, setPrepared] = useState<Prepared>()
  const handleRef = useRef<RuntimeSokobanHandle>(null)
  const readyRef = useRef<() => void>(undefined)

  useEffect(() => {
    const ready = new Promise<void>(resolve => { readyRef.current = resolve })
    client = startCartridgeRuntime(meta, {
      onInit(init) {
        const level = prepareLevel(init)
        const content = parseSokobanContent(level.content)
        const board = sokobanBoard(content)
        const stateful = init.mode === 'gameplay' || init.mode === 'review'
        const initialSave = stateful ? prepareInitialSave(init, level) : undefined
        document.documentElement.lang = init.locale
        document.body.className = 'app ' + init.theme.className + (init.reader ? ' reader' : '')
        document.body.dataset.input = 'pointer'
        document.body.dataset.theme = init.themeMode
        document.documentElement.dataset.theme = init.themeMode
        rootElement.className = init.theme.className + ' sokoban-runtime'
        setPrepared({ init, level, content, board, initialSave })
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
    if (prepared?.init.mode !== 'seed-review' || !client) return
    // Let the runtime client post its ready handshake first. The host also
    // buffers prepared until ready; this keeps the normal sequence ordered.
    const timer = window.setTimeout(() => {
      if (client) client.prepared(prepared.level)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [prepared])

  if (!prepared || !client) return null
  if (prepared.init.mode === 'guide-demo') return <RuntimeSokobanGuide init={prepared.init}
    content={prepared.content} onMounted={() => readyRef.current?.()}/>
  if (prepared.init.mode === 'seed-review') return <RuntimeSokobanPreview init={prepared.init}
    content={prepared.content} onMounted={() => readyRef.current?.()}/>
  return <RuntimeSokoban ref={handleRef} init={prepared.init} client={client} level={prepared.level}
    content={prepared.content} board={prepared.board} initialSave={prepared.initialSave!}
    onMounted={() => readyRef.current?.()}/>
}

createRoot(rootElement).render(<Root />)
