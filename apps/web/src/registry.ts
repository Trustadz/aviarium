import type { WebGame } from './game-web.js'
import { nonogramsWeb } from './nonograms-web.js'
import { minesweeperWeb } from './minesweeper-web.js'
import { twenty48Web } from './twenty48-web.js'
import { zipWeb } from './zip-web.js'
import { sokobanWeb } from './sokoban-web.js'
import { sudokuWeb } from './sudoku-web.js'

export const games: readonly WebGame[] = [sudokuWeb, nonogramsWeb, twenty48Web, zipWeb, minesweeperWeb, sokobanWeb].map(game => ({ ...game, url: '/games/' + game.id }))
export const findGame = (id: string) => games.find(game => game.id === id)
