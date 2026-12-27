import { useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw } from 'lucide-react'
import { maxTile, noMoves, tilesFromBoard, type Board, type Direction } from '../src/rules.js'
import { createRandom } from '../src/random.js'
import { handleTwenty48Key, Twenty48Board, useTwenty48Tiles } from './Twenty48Board.js'
import type { RuntimeTranslate } from './helpers.js'

const start = [2, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
const startTiles = tilesFromBoard(start)
const directions = [
  ['Move up', ArrowUp],
  ['Move right', ArrowRight],
  ['Move down', ArrowDown],
  ['Move left', ArrowLeft],
] as const

export function Twenty48Example({ translate: t }: { translate: RuntimeTranslate }) {
  const [board, setBoard] = useState<Board>(start)
  const [score, setScore] = useState(0)
  const [gain, setGain] = useState<number | null>()
  const { tiles, slide, reset } = useTwenty48Tiles(startTiles)
  const random = useRef(createRandom('guide', 1))
  const gameOver = noMoves(board)

  function move(direction: Direction) {
    if (gameOver) return
    const moved = slide(direction, random.current)
    setGain(moved?.gain ?? null)
    if (!moved) return
    setBoard(moved.board)
    setScore(current => current + moved.gain)
  }

  const feedback = gameOver ? t('Game over') : gain === null ? t('The tiles cannot move that way. Try another direction.')
    : gain === 0 ? t('The tiles moved and a new tile appeared.')
      : gain === undefined ? undefined : t('Tiles merged. You gained {score} points.', { score: gain })

  return <>
    <p>{t('Try moving left to join the two 2 tiles.')}</p>
    <div className="guide-score"><span>{t('Score')}</span> <strong>{score}</strong></div>
    <Twenty48Board tiles={tiles} label={t('2048 practice board')} className="guide-2048" move={move} describeTiles
      translate={t} onKeyDown={event => handleTwenty48Key(event, move)}/>
    <div className="guide-buttons" role="group" aria-label={t('Move the tiles')}>
      {directions.map(([label, Icon], direction) => <button type="button" key={label}
        className="cds-button cds-button--primary guide-move-button"
        onClick={() => move(direction as Direction)} aria-label={t(label)}><Icon size={19} aria-hidden="true"/></button>)}
    </div>
    <p className="guide-feedback" role="status">{feedback
      ? `${feedback} ${t('Score {score} · highest tile {tile}', { score, tile: maxTile(board) })}`
      : t('Swipe on the board, use your keyboard, or choose an arrow.')}</p>
    <button type="button" className="cds-button cds-button--quiet" onClick={() => {
      setBoard(start)
      setScore(0)
      setGain(undefined)
      reset()
      random.current = createRandom('guide', 1)
    }}><RotateCcw size={16} aria-hidden="true"/> {t('Reset example')}</button>
  </>
}

export const guideDemoContent = {
  goal: Twenty48Example,
}
