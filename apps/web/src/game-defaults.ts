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
  return knownMessage(t, level.title, level.game)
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
  return knownMessage(t, level.title, level.game) + '\n' + knownMessage(t, difficulty, level.game)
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
    title: (t, pack) => pack.builtIn ? knownMessage(t, pack.data.title, pack.data.game) : pack.data.title,
    description: (t, pack) => pack.builtIn ? knownMessage(t, pack.data.description, pack.data.game) : pack.data.description,
    chapterTitle: (t, pack, chapter) => pack.builtIn ? knownMessage(t, chapter.title, pack.data.game) : chapter.title,
    chapterDescription: (t, pack, chapter) => pack.builtIn ? knownMessage(t, chapter.description, pack.data.game) : chapter.description,
    levelTitle: (t, level) => knownMessage(t, level.title, level.game),
    detail: () => undefined,
    details: () => undefined,
    chapterDetails: (t, _pack, chapter) => difficultyRange(t,
      chapter.puzzles.map(puzzle => (puzzle as { difficulty?: unknown }).difficulty)),
    ruleLabels: (t, _pack, chapter) => {
      const rules = ruleKeys(chapter.rules)
      return [t(rules.inOrder ? 'In order' : 'Pick & choose')]
    },
    challenge(t, _pack, chapter, stop) {
      const defaults = ruleKeys(chapter.rules)
      const rules = ruleKeys(effectiveChapterRules(chapter as PackChapter<PackEntry>, stop))
      return rules.inOrder !== defaults.inOrder ? t(rules.inOrder ? 'In order' : 'Pick & choose') : ''
    },
  }
}
