import type { PlayOptions } from '../../game-sdk/src/progress.js'
import type { PublishedLevel, SudokuSave } from './contracts.js'
import { effectiveChapterRules, packStopAt } from '../../game-sdk/src/packs.js'
import type { PublishedPack } from './packs.js'
import { rulesFor, sudokuSize } from './rules.js'

/** Create the initial save for a published or generated Sudoku level. */
export function createSave(level: PublishedLevel, pack?: PublishedPack, playOptions?: PlayOptions): SudokuSave {
  const boardRules = rulesFor(level.ruleset === 2, sudokuSize(level.grid.length))
  return {
    game: 'sudoku', level: level.id, levelRevision: level.revision,
    ruleset: level.ruleset === 3 ? 3 : level.ruleset === 2 ? 2 : 1, format: 1,
    board: boardRules.create(Array.from(level.grid, Number)), undo: [], redo: [], elapsedMs: 0, completed: false,
    ended: false, resumable: true,
    hintsUsed: 0, packRevision: pack?.revision, ...(playOptions ? { playOptions } : {}),
    lives: (() => {
      const location = pack && level.pack ? packStopAt(pack, level.pack.stop) : undefined
      return location ? effectiveChapterRules(location.chapter, location.chapterStop).lives ?? undefined : undefined
    })(),
  }
}
