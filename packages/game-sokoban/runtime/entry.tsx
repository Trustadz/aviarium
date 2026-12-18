import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  startCartridgeRuntime, type RuntimeClient, type RuntimeInit, type RuntimeSettings,
} from '../../cartridge-runtime/src/index.js'
import { parseSokobanContent, sokobanBoard, type SokobanBoard as SokobanBoardModel, type SokobanContent } from '../src/board.js'
import type { SokobanLevel, SokobanSave } from '../src/contracts.js'
import { prepareInitialSave, prepareLevel } from './helpers.js'
import { RuntimeSokoban, type RuntimeSokobanHandle } from './RuntimeSokoban.js'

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
  initialSave: SokobanSave
}

function Root() {
  const [prepared, setPrepared] = useState<Prepared>()
  const handleRef = useRef<RuntimeSokobanHandle>(null)
  const readyRef = useRef<() => void>()

  useEffect(() => {
    const ready = new Promise<void>(resolve => { readyRef.current = resolve })
    client = startCartridgeRuntime(meta, {
      onInit(init) {
        const level = prepareLevel(init)
        const content = parseSokobanContent(level.content)
        const board = sokobanBoard(content)
        const initialSave = prepareInitialSave(init, level)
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

  if (!prepared || !client) return null
  return <RuntimeSokoban ref={handleRef} init={prepared.init} client={client} level={prepared.level}
    content={prepared.content} board={prepared.board} initialSave={prepared.initialSave}
    onMounted={() => readyRef.current?.()}/>
}

createRoot(rootElement).render(<Root />)
