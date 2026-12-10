import type { WebGame } from './game-web.js'
import { nonogramsWeb } from './nonograms-web.js'
import { twenty48Web } from './twenty48-web.js'
import { zipWeb } from './zip-web.js'
import { sokobanWeb } from './sokoban-web.js'
import { sudokuWeb } from './sudoku-web.js'

export const games: readonly WebGame[] = [sudokuWeb, nonogramsWeb, twenty48Web, zipWeb, sokobanWeb].map(game => ({ ...game, url: '/games/' + game.id }))
export const findGame = (id: string) => games.find(game => game.id === id)
