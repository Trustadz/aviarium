import type { CSSProperties } from 'react'
import { markColor } from '../../../packages/nonograms/src/colors.js'
import { isColorPuzzle, type PuzzleContent } from '../../../packages/nonograms/src/puzzles.js'

const bird = [
  '.....##',
  '....##.',
  '#..###.',
  '#####..',
  '.###...',
  '..#....',
  '.####..',
].join('')

export function NonogramsPreview({ puzzle, marks, thumbnail = false }: {
  puzzle?: PuzzleContent; marks?: number[]; thumbnail?: boolean
}) {
  const size = puzzle?.rows.length ?? 7
  const colors = puzzle && isColorPuzzle(puzzle) ? puzzle.colors : undefined
  const pixels = marks ?? (puzzle ? Array(size * size).fill(0) : Array.from(bird, pixel => pixel === '#' ? 1 : 0))
  return <div className={'nonogram-preview' + (thumbnail ? ' nonogram-preview-thumbnail' : '')}
    aria-hidden="true" style={{ '--preview-size': size } as CSSProperties}>
    {pixels.map((mark, index) => {
      const color = colors ? markColor(colors, mark) : undefined
      return <span key={index} data-filled={color ? true : colors ? false : mark === 1} data-color={color}/>
    })}
  </div>
}
