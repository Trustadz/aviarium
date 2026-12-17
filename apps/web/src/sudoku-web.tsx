import type { PublishedLevel } from '../../../packages/sudoku/src/contracts.js'
import { lazy } from 'react'
import { defaults, quickPlayVersion, type SudokuSave } from '../../../packages/sudoku/src/contracts.js'
import { difficulties, type Difficulty } from '../../../packages/game-sdk/src/index.js'
import { effectivePackRules, packLevels, type PublishedPack } from '../../../packages/sudoku/src/packs.js'
import { sudokuBoardKey } from '../../../packages/sudoku/src/leaderboards.js'
import { SudokuGroups, SudokuFirstMove, SudokuHeldDigit } from './SudokuGuide.js'
import type { GamePlayerProps, WebGameAdapter } from './game-web.js'
import { knownMessage } from './i18n.js'
import { SudokuPreview } from './Grid.js'
import { levelTitle, sudokuResultTags } from './sudoku-copy.js'
import { QuickPlay, sudokuPackPresentation } from './SudokuMenu.js'
import { displayTime } from './format-time.js'
import { createQuickPlayLevel } from './quick-play.js'
import type { GameMenuContext } from './game-web.js'
import type { LocalSession } from './storage.js'

const SudokuPlayer = lazy(async () => {
  const { default: Player } = await import('./Player.js')
  return { default: function GamePlayer(props: GamePlayerProps) {
    const preferences = { ...defaults, ...props.preferences }
    return <Player {...props} session={props.session as LocalSession<SudokuSave>} level={props.level as PublishedLevel}
      pack={props.pack as PublishedPack | undefined} preferences={preferences}
      leaderboard={props.leaderboard}
      persist={data => {
        const pack = props.pack as PublishedPack | undefined
        const rules = pack && props.level.pack ? effectivePackRules(pack, props.level.pack.stop) : undefined
        const save: SudokuSave = { ...data, aids: {
          hints: Boolean(preferences.hints && rules?.hints !== false),
          autoNotes: Boolean(preferences.autoNotes && rules?.autoNotes !== false), mistakes: Boolean(preferences.mistakes),
        } }
        return props.persist(save)
      }}/>
  } }
})

function SudokuMenuOptions(context: GameMenuContext) {
  return <QuickPlay {...context}/>
}

export const sudokuDemos = {
  groups: SudokuGroups, 'first-move': SudokuFirstMove, 'held-digit': SudokuHeldDigit,
} as const

export const sudokuWeb: WebGameAdapter = {
  Player: SudokuPlayer, packs: sudokuPackPresentation,
  menu: context => <SudokuMenuOptions {...context}/>,
  seed: {
    generate: (seed, board) => createQuickPlayLevel(board.difficulty as Difficulty, seed, quickPlayVersion,
      board.size === 6 ? 6 : undefined),
    summary: (t, board) => t(board.difficulty as Difficulty),
  },
  sample: packs => {
    const pack = packs.find(pack => pack.builtIn && pack.data.game === 'sudoku')
    return pack ? packLevels(pack as PublishedPack)[0] : undefined
  },
  preview: (level, data, thumbnail) => level || data ? <SudokuPreview grid={(level as PublishedLevel | undefined)?.grid}
    entries={(data as SudokuSave | undefined)?.board.entries} thumbnail={thumbnail}/> : null,
  levelTitle: (t, level) => levelTitle(t, level as PublishedLevel),
  continueLabel: (t, level) => {
    const sudokuLevel = level as PublishedLevel
    if (sudokuLevel.source === 'Generated' && sudokuLevel.id.startsWith('quick-')) {
      const variant = sudokuLevel.ruleset === 3 ? t('Mini Sudoku') : t('Classic')
      return variant + '\n' + knownMessage(t, sudokuLevel.difficulty)
    }
    return levelTitle(t, sudokuLevel)
  },
  resultDetail: (_t, _level, data) => displayTime(data.elapsedMs),
  progress: (t, data) => {
    const entries = (data as SudokuSave).board.entries
    return t('{filled} of {total} cells filled', { filled: entries.filter(Boolean).length, total: entries.length })
  },
  async createAttempt(level, pack, playOptions) {
    const { createSave } = await import('./Player.js')
    return createSave(level as PublishedLevel, pack as PublishedPack | undefined, playOptions)
  },
  mutationExtras: input => {
    const level = input as PublishedLevel | undefined
    return level?.id.startsWith('quick-') && level.seed && level.generatorVersion === quickPlayVersion
      ? { quickPlay: { seed: level.seed, difficulty: level.difficulty, version: quickPlayVersion, size: level.ruleset === 3 ? 6 : undefined } } : undefined
  },
  favorite: 'favorite',
  connectMessage: 'Connect to install Sudoku on this device.',
  history: true,
  leaderboards: {
    boardHref: level => '/games/sudoku/leaderboards/board/' + encodeURIComponent(sudokuBoardKey(level).key),
    tags: (t, row) => sudokuResultTags(t, row.aids),
  },
}
