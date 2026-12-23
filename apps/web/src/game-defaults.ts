import { difficulties, type GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { GameScoring } from '../../../packages/game-sdk/src/game.js'
import type { GameAttempt } from '../../../packages/game-sdk/src/progress.js'
import { effectiveChapterRules, type PackChapter, type PackEntry } from '../../../packages/game-sdk/src/packs.js'
import type { PackPresentation } from './GamePacks.js'
import { displayTime } from './format-time.js'
import { knownMessage, type Translate } from './i18n.js'
import type { Message } from './messages.js'

/** Platform defaults for a game whose browser implementation is a cartridge runtime. */
export function defaultLevelTitle(t: Translate, level: GameLevel) {
  if (level.source === 'Challenge') return t('Daily challenge')
  return knownMessage(t, level.title)
}

export function defaultResultDetail(scoring: GameScoring, t: Translate, _level: GameLevel | undefined,
  attempt: GameAttempt) {
  return scoring.format === 'time' ? displayTime(attempt.elapsedMs) : undefined
}

export function defaultConnectMessage(): Message {
  return 'Connect to install {game} on this device.'
}

/** A generated level's title and difficulty form the Continue detail. */
export function defaultContinueLabel(t: Translate, level: GameLevel) {
  const difficulty = (level as GameLevel & { difficulty?: string | null }).difficulty
  if (level.source !== 'Generated' || !difficulty || level.title === difficulty) return undefined
  return knownMessage(t, level.title) + '\n' + knownMessage(t, difficulty)
}

/** Favourite preference key convention for a game without a legacy browser adapter. */
export function defaultFavoriteKey(gameId: string) {
  return 'favorite' + gameId.split(/[-_]/).map(part => part ? part[0]!.toUpperCase() + part.slice(1) : part).join('')
}

/**
 * Generic pack presentation for runtime games. Pack documents are data; their
 * titles and built-in text resolve through the game's locale resources, while
 * common rule vocabulary comes from the platform catalog. Game-specific
 * difficulty, puzzle-count and variant facts are supplied separately through
 * the presentation-fact pipeline.
 */
export function runtimePackPresentation(): PackPresentation {
  const ruleKeys = (rules: unknown) => (rules && typeof rules === 'object' ? rules as Record<string, unknown> : {})
  const difficultyRange = (t: Translate, values: readonly unknown[]) => {
    const present = new Set(values.filter((value): value is string =>
      typeof value === 'string' && difficulties.includes(value as typeof difficulties[number])))
    const ordered = difficulties.filter(difficulty => present.has(difficulty))
    if (!ordered.length) return undefined
    return ordered.length === 1 ? t(ordered[0]!) : t(ordered[0]!) + '–' + t(ordered[ordered.length - 1]!)
  }
  const levelDifficulty = (level: GameLevel) => (level as GameLevel & { difficulty?: string | null }).difficulty ?? undefined
  return {
    menuLabel: 'Packs',
    title: (t, pack) => pack.builtIn ? knownMessage(t, pack.data.title) : pack.data.title,
    description: (t, pack) => pack.builtIn ? knownMessage(t, pack.data.description) : pack.data.description,
    chapterTitle: (t, pack, chapter) => pack.builtIn ? knownMessage(t, chapter.title) : chapter.title,
    chapterDescription: (t, pack, chapter) => pack.builtIn ? knownMessage(t, chapter.description) : chapter.description,
    levelTitle: (t, level) => knownMessage(t, level.title),
    detail: () => undefined,
    details: () => undefined,
    chapterDetails: (t, _pack, chapter) => difficultyRange(t,
      chapter.puzzles.map(puzzle => (puzzle as { difficulty?: unknown }).difficulty)),
    ruleLabels: (t, _pack, chapter) => {
      const rules = ruleKeys(chapter.rules)
      return [
        t(rules.inOrder ? 'In order' : 'Pick & choose'),
        rules.hints === false && t('No hints'),
        rules.autoNotes === false && t('No Auto notes'),
        typeof rules.lives === 'number' && t('{count, plural, one {# life} other {# lives}}', { count: rules.lives }),
        rules.timeTrial === true && t('Always show timer'),
        rules.diagonal === true && t('Diagonal Sudoku'),
        rules.hideClueConflicts === true && t('Clue conflicts hidden'),
      ].filter((label): label is string => typeof label === 'string')
    },
    challenge(t, _pack, chapter, stop) {
      const defaults = ruleKeys(chapter.rules)
      const rules = ruleKeys(effectiveChapterRules(chapter as PackChapter<PackEntry>, stop))
      return [
        rules.inOrder !== defaults.inOrder && t(rules.inOrder ? 'In order' : 'Pick & choose'),
        rules.hints !== defaults.hints && t(rules.hints === false ? 'No hints' : 'Hints available'),
        rules.autoNotes !== defaults.autoNotes && t(rules.autoNotes === false ? 'No Auto notes' : 'Auto notes available'),
        rules.timeTrial !== defaults.timeTrial && t(rules.timeTrial ? 'Always show timer' : 'Use timer preference'),
        rules.diagonal !== defaults.diagonal && t(rules.diagonal ? 'Diagonal Sudoku' : 'Classic Sudoku'),
        rules.hideClueConflicts !== defaults.hideClueConflicts &&
          t(rules.hideClueConflicts ? 'Clue conflicts hidden' : 'Clue conflicts highlighted'),
        rules.lives !== defaults.lives && (typeof rules.lives === 'number'
          ? t('{count, plural, one {# life} other {# lives}}', { count: rules.lives }) : t('Unlimited lives')),
      ].filter(Boolean).join(' · ')
    },
  }
}
