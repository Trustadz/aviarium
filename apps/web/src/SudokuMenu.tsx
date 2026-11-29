import type { PublishedLevel } from '../../../packages/sudoku/src/contracts.js'
import { levelTitle, packChapterDescription, packChapterTitle, packDescription, packTitle } from './sudoku-copy.js'
import { knownMessage, useT, type Translate } from './i18n.js'
import { useState } from 'react'
import { Share2, Shuffle } from 'lucide-react'
import { difficulties, type Difficulty } from '../../../packages/game-sdk/src/index.js'
import { type GradedPack, type PackRules, type PublishedPack } from '../../../packages/sudoku/src/packs.js'
import { miniDifficulties, quickPlayVersion } from '../../../packages/sudoku/src/contracts.js'
import { formatSeedCode, parseSeedCode } from '../../../packages/sudoku/src/seed-code.js'
import { errorMessage } from './api.js'
import type { PackPresentation } from './GamePacks.js'
import { effectiveChapterRules, type PackChapter, type PackEntry } from '../../../packages/game-sdk/src/packs.js'

const sudokuPath = '/games/sudoku'

export function PuzzleShare({ level }: { level: PublishedLevel }) {
  const t = useT()
  const [show, setShow] = useState(false)
  const [copied, setCopied] = useState(false)
  if (!level.seed || level.pack || level.generatorVersion !== quickPlayVersion) return null
  const seed = formatSeedCode(level.seed, level.difficulty, level.generatorVersion, level.ruleset === 3 ? 6 : undefined)
  async function share() {
    setCopied(false)
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: seed })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    setShow(true)
  }
  return show ? <div className="puzzle-share">
    <input readOnly aria-label={t("Seed code")} value={seed} onFocus={event => event.target.select()}/>
    {navigator.clipboard && <button className="secondary" onClick={() => {
      void navigator.clipboard.writeText(seed).then(() => setCopied(true)).catch(() => undefined)
    }}>{copied ? t("Copied") : t("Copy seed")}</button>}
    <button className="secondary" onClick={() => { setShow(false); setCopied(false) }}>{t("Close")}</button>
  </div>
    : <button className="text-button" onClick={() => { void share() }}><Share2 size={16}/>{" "}{t("Share seed")}</button>
}

export function QuickPlay({ canPlay, profile, generate }: {
  canPlay: boolean; profile: string
  generate: (difficulty: Difficulty, seed?: string, version?: number, size?: 6) => Promise<void>
}) {
  const t = useT()
  const params = new URLSearchParams(location.search)
  const received = params.get('sharedSeed')?.trim() ?? ''
  const sharedCode = parseSeedCode(received)
  const difficultyKey = 'aviarium:sudoku-difficulty:' + profile
  const [difficulty, setDifficulty] = useState(() => {
    const saved = localStorage.getItem(difficultyKey)
    return difficulties.find(value => value === saved) ?? 'Easy'
  })
  const sizeKey = 'aviarium:sudoku-size:' + profile
  const [size, setSize] = useState(() => localStorage.getItem(sizeKey) === '6' ? 6 : 9)
  const [hasSeed, setHasSeed] = useState(() => params.has('seed') || Boolean(sharedCode))
  const [seed, setSeed] = useState(() => sharedCode ? received : params.get('seed')?.slice(0, 100) ?? '')
  const legacyForm = params.has('version') && seed === params.get('seed')
  const embedded = hasSeed && !legacyForm ? parseSeedCode(seed) : undefined
  const legacyDifficulty = hasSeed && seed === params.get('seed')
    ? difficulties.find(value => value === params.get('difficulty')) : undefined
  const seedDifficulty = embedded?.difficulty ?? legacyDifficulty
  const selectedSize = embedded ? ('size' in embedded ? 6 : 9) : legacyForm && hasSeed ? 9 : size
  const availableDifficulties: readonly Difficulty[] = selectedSize === 6 ? miniDifficulties : difficulties
  const chosenDifficulty = seedDifficulty ?? difficulty
  const selectedDifficulty = availableDifficulties.includes(chosenDifficulty) ? chosenDifficulty : 'Easy'
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  return <section className="quick-play panel" aria-labelledby="quick-title">
    <form onSubmit={event => {
      event.preventDefault()
      setProblem(''); setBusy(true)
      const legacyVersion = hasSeed && legacyForm ? Number(params.get('version')) : undefined
      void generate(selectedDifficulty, hasSeed ? (embedded?.seed ?? seed.trim()) : undefined,
        embedded?.version ?? legacyVersion, selectedSize === 6 ? 6 : undefined)
        .catch(error => setProblem(errorMessage(error))).finally(() => setBusy(false))
    }}>
      <div className="quick-play-header">
        <h2 id="quick-title">{t("Quick Play")}</h2>
        <button type="button" className="text-button" aria-expanded={hasSeed} disabled={busy}
          onClick={() => setHasSeed(!hasSeed)}>{hasSeed ? t("Random seed") : t("Enter seed")}</button>
      </div>
      {hasSeed && <label className="quick-seed">{t("Puzzle seed")}<input maxLength={120} value={seed} required
        onChange={event => setSeed(event.target.value)}/></label>}
      <div className="quick-play-actions sudoku-options">
        <select aria-label={t("Grid size")} value={selectedSize} disabled={busy || Boolean(embedded) || (hasSeed && legacyForm)}
          onChange={event => {
            const next = Number(event.target.value)
            setSize(next)
            localStorage.setItem(sizeKey, String(next))
          }}>
          <option value={9}>{t('Classic Sudoku')} · 9 × 9</option>
          <option value={6}>{t('Mini Sudoku')} · 6 × 6</option>
        </select>
        <select aria-label={t("Difficulty")} value={selectedDifficulty} disabled={busy || Boolean(seedDifficulty)}
          onChange={event => {
            const next = event.target.value as Difficulty
            setDifficulty(next)
            localStorage.setItem(difficultyKey, next)
          }}>
          {availableDifficulties.map(value => <option key={value} value={value}>{t(value)}</option>)}
        </select>
        <button type="submit" className="primary" disabled={!canPlay || busy || (hasSeed && (!seed.trim() || (!embedded && seed.trim().length > 100)))}>
          <Shuffle size={17}/>{busy ? t("Preparing puzzle…") : hasSeed ? t("Play seed") : t("New puzzle")}
        </button>
      </div>
      {problem && <p className="error" role="alert">{knownMessage(t, problem)}</p>}
    </form>
  </section>
}

type GradedChapter = GradedPack['chapters'][number]

function gradeRange(t: Translate, chapters: readonly GradedChapter[]) {
  const tiers = chapters.flatMap(chapter => chapter.puzzles.map(puzzle => difficulties.indexOf(puzzle.difficulty)))
  if (!tiers.length) return undefined
  const min = Math.min(...tiers), max = Math.max(...tiers)
  return min === max ? t(difficulties[min]) : t(difficulties[min]) + '–' + t(difficulties[max])
}

export function displayTime(elapsedMs: number) {
  const seconds = Math.floor(elapsedMs / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function ruleLabels(t: Translate, rules: PackRules) {
  return [t(rules.inOrder ? 'In order' : 'Pick & choose'), !rules.hints && t('No hints'),
    !rules.autoNotes && t('No Auto notes'), rules.lives && t('{count, plural, one {# life} other {# lives}}', { count: rules.lives }),
    rules.timeTrial && t('Always show timer'), rules.diagonal && t('Diagonal Sudoku')].filter((label): label is string => typeof label === 'string')
}

export const sudokuPackPresentation: PackPresentation = {
  menuLabel: 'Sudoku menu',

  title: (t, pack) => packTitle(t, pack as PublishedPack),
  description: (t, pack) => packDescription(t, pack as PublishedPack),
  chapterTitle: (t, pack, chapter) => packChapterTitle(t, pack as PublishedPack, chapter),
  chapterDescription: (t, pack, chapter) => packChapterDescription(t, pack as PublishedPack, chapter),
  levelTitle: (t, level) => levelTitle(t, level as PublishedLevel),
  detail: (t, level) => [level.ruleset === 3 && t('Mini Sudoku'), t((level as PublishedLevel).difficulty)].filter(Boolean).join(' · '),
  details: (t, pack) => gradeRange(t, (pack as PublishedPack).data.chapters),
  chapterDetails: (t, _pack, chapter) => gradeRange(t, [chapter as GradedChapter]),
  ruleLabels: (t, _pack, chapter) => ruleLabels(t, chapter.rules as PackRules),
  challenge(t, _pack, chapter, stop) {
    const defaults = chapter.rules as PackRules
    const rules = effectiveChapterRules(chapter as PackChapter<PackEntry, PackRules>, stop)
    return [
      rules.inOrder !== defaults.inOrder && t(rules.inOrder ? 'In order' : 'Pick & choose'),
      rules.hints !== defaults.hints && t(rules.hints ? 'Hints available' : 'No hints'),
      rules.autoNotes !== defaults.autoNotes && t(rules.autoNotes ? 'Auto notes available' : 'No Auto notes'),
      rules.timeTrial !== defaults.timeTrial && t(rules.timeTrial ? 'Always show timer' : 'Use timer preference'),
      Boolean(rules.diagonal) !== Boolean(defaults.diagonal) && t(rules.diagonal ? 'Diagonal Sudoku' : 'Classic Sudoku'),
      rules.lives !== defaults.lives && (rules.lives
        ? t('{count, plural, one {# life} other {# lives}}', { count: rules.lives }) : t('Unlimited lives')),
    ].filter(Boolean).join(' · ')
  },
  bestTime(t, _pack, chapter, stop, completions) {
    if (effectiveChapterRules(chapter as PackChapter<PackEntry, PackRules>, stop).timeTrial && completions.length)
      return t('Best {time}', { time: displayTime(Math.min(...completions.map(save => save.elapsedMs))) })
  },
}
