import type { PublishedLevel } from '../../../packages/sudoku/src/contracts.js'
import { lazy } from 'react'
import { defaults, quickPlayVersion, type SudokuSave } from '../../../packages/sudoku/src/contracts.js'
import { difficulties, type Difficulty } from '../../../packages/game-sdk/src/index.js'
import { sudoku } from '../../../packages/sudoku/src/metadata.js'
import { effectivePackRules, packLevels, type PublishedPack } from '../../../packages/sudoku/src/packs.js'
import { sudokuBoardKey } from '../../../packages/sudoku/src/leaderboards.js'
import sudokuCardArt from './art/game-menu/library-cards/sudoku-card-art.svg'
import sudokuAppIcon from './art/game-menu/app-icons/sudoku.svg'
import sudokuDarkAppIcon from './art/game-menu/app-icons/sudoku-dark.svg'
import sudokuContinueArt from './art/game-menu/continue-cards/sudoku.webp'
import sudokuMascot from './art/game-menu/mascots/sudoku-mascot.svg'
import type { GuideSection } from './GameGuide.js'
import { SudokuGroups, SudokuFirstMove, SudokuHeldDigit } from './SudokuGuide.js'
import type { GamePlayerProps, WebGame } from './game-web.js'
import { knownMessage } from './i18n.js'
import { SudokuPreview } from './Grid.js'
import { levelTitle, sudokuResultTags } from './sudoku-copy.js'
import { displayTime, QuickPlay, sudokuPackPresentation } from './SudokuMenu.js'
import { createQuickPlayLevel } from './quick-play.js'
import type { GameMenuContext } from './game-web.js'
import type { LocalSession } from './storage.js'

const sudokuGuide: readonly GuideSection[] = [
  {
    title: 'The goal',
    paragraphs: [
      'Fill the empty squares with digits from 1 to 9. Every row across, column down, and outlined 3 × 3 box must contain each digit exactly once.',
      'In Mini Sudoku each row, column, and 2 × 3 box contains the digits 1 through 6 exactly once.',
      'The numbers already on the board are fixed. Choose Row, Column, or Box in the example to see which squares belong together.',
    ],
    Example: SudokuGroups,
  },
  {
    title: 'Find your first number',
    paragraphs: [
      'Start with a nearly full row. This row has one empty square. Which digit from 1 to 9 is missing?',
      'In a game, select an empty square and tap a number or type it. When more than one number is missing, check the square’s row, column, and box to rule out digits already there.',
    ],
    Example: SudokuFirstMove,
  },
  {
    title: 'Hold a number to place it again',
    paragraphs: [
      'Press and hold 7 on the number pad, then let go. Aviarium keeps 7 selected and highlights matching numbers. Now tap the two outlined empty squares to place a 7 in each.',
      'Tap the held number again to release it. In a game, tapping a different number also releases it.',
    ],
    Example: SudokuHeldDigit,
  },
  {
    title: 'Use the controls',
    paragraphs: [
      'Turn on Notes to pencil in possible digits. Auto notes fills candidates based on the numbers already on the board. You can change automatic note deletion in the Quick Play options.',
      'Hint opens a panel that suggests a solving technique. Ask it to highlight the relevant squares, then reveal what to enter or which candidate to remove. Hints cool down for 10 seconds between uses. Some packs limit which aids you can use.',
      'Undo and Redo step through your moves. Pause hides the board and stops the timer. Reset puzzle clears your entries and notes while keeping the current attempt and its elapsed time.',
    ],
  },
]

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

export const sudokuWeb: Omit<WebGame, 'url'> = {
  ...sudoku, studioDescription: 'Design Sudoku puzzles, arrange them in packs, and test how they play.',
  theme: 'sudoku-theme', mascot: sudokuMascot, continueArt: sudokuContinueArt, cardArt: sudokuCardArt, appIcon: sudokuAppIcon, darkAppIcon: sudokuDarkAppIcon, guide: sudokuGuide,
  Studio: lazy(() => import('./SudokuStudio.js')), Player: SudokuPlayer, packs: sudokuPackPresentation,
  menu: context => <SudokuMenuOptions {...context}/>,
  playOptions: [
    { key: 'hints', label: 'Hints', default: true },
    { key: 'autoNotes', label: 'Auto notes', default: true },
    { key: 'autoNoteDeletion', label: 'Remove conflicting notes', default: true },
    { key: 'mistakes', label: 'Highlight conflicts', default: true },
    { key: 'timer', label: 'Show timer', default: true },
  ],
  seed: {
    generate: (seed, board) => createQuickPlayLevel(board.difficulty as Difficulty, seed, quickPlayVersion,
      board.size === 6 ? 6 : undefined),
    summary: (t, board) => t(board.difficulty as Difficulty),
  },
  sample: packs => {
    const pack = packs.find(pack => pack.builtIn && pack.data.game === sudoku.id)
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
