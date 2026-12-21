import { useEffect } from 'react'
import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import { sokobanBoard, sokobanInitialState, type SokobanContent } from '../src/board.js'
import { translate as makeTranslate } from './helpers.js'
import { SokobanBoard } from './ui/SokobanBoard.js'

export interface RuntimeSokobanPreviewProps {
  init: RuntimeInit
  content: SokobanContent
  onMounted: () => void
}

/** Read-only seed-review preview. The platform owns the form and navigation. */
export function RuntimeSokobanPreview({ init, content, onMounted }: RuntimeSokobanPreviewProps) {
  const t = (message: string, values?: Record<string, string | number>) => makeTranslate(init, message, values)
  const board = sokobanBoard(content)
  useEffect(() => { onMounted() }, [])
  return <div className="sokoban-runtime-preview">
    <div className="sokoban-board-wrap">
      <SokobanBoard content={content} state={sokobanInitialState(board)} onMove={() => undefined}
        label={t('Sokoban board')} translate={t} disabled className="sokoban-preview-board"/>
    </div>
  </div>
}
