import assert from 'node:assert/strict'
import test from 'node:test'
import { chapterProgress, packProgress, packProgressPath } from '../../../packages/game-sdk/src/packs.js'
import { nonogramsGame } from '../../../packages/nonograms/src/game.js'
import { sudokuGame } from '../../../packages/sudoku/src/game.js'
import { serverGameFromDefinition } from './server-game-adapter.js'

for (const [definition, chapterSizes] of [
  [sudokuGame, [12, 16, 20, 18, 24, 18]],
  [nonogramsGame, [14, 18, 16, 22, 20, 18]],
] as const) {
  test(definition.id + ' campaign verifies every puzzle and keeps starter progress', async () => {
    const packs = serverGameFromDefinition(definition).packs!
    const [starter, campaign] = packs.builtIn
    const previous = { ...starter, data: await packs.verify(starter.data, []), builtIn: true }
    const history = [packProgressPath(previous)]
    const current = { ...campaign, data: await packs.verify(campaign.data, []), builtIn: true, history }
    assert.equal(current.id, previous.id)
    assert.ok(current.revision > previous.revision)
    assert.deepEqual(current.data.chapters.map(chapter => chapter.puzzles.length), chapterSizes)

    const levels = packs.levels(current)
    assert.equal(new Set(levels.map(level => level.id)).size, 108)
    assert.equal(new Set(levels.map(level => level.grid ?? JSON.stringify(level.content))).size, 108)
    assert.ok(current.data.chapters.some(chapter => chapter.puzzles.some(puzzle => puzzle.rules)))
    if (definition.id === 'sudoku') {
      assert.ok(levels.some(level => level.ruleset === 3 && level.grid?.length === 36))
      assert.ok(levels.some(level => level.ruleset === 2 && level.grid?.length === 81))
    } else {
      assert.ok(levels.some(level => (level.content as { rows: unknown[] }).rows.length === 15))
    }

    // A later pack release can reorder and add entries without renumbering old puzzles.
    const [openingChapter, ...otherChapters] = current.data.chapters
    const revision = current.revision + 1
    const future = { ...current, revision, data: { ...current.data, chapters: [{
      ...openingChapter, puzzles: [
        { ...openingChapter.puzzles[0], levelId: 'future-level', levelRevision: revision },
        ...openingChapter.puzzles,
      ],
    }, ...otherChapters] } }
    const futurePath = packProgressPath(future)
    assert.equal(futurePath.stops[0].revision, revision)
    assert.deepEqual(futurePath.stops.slice(1).map(({ id, revision }) => [id, revision]),
      packProgressPath(current).stops.map(({ id, revision }) => [id, revision]))

    const completions = packs.levels(previous).map(oldLevel => {
      const level = levels.find(level => level.id === oldLevel.id)
      assert.equal(level?.revision, oldLevel.revision)
      assert.equal(level?.grid, oldLevel.grid)
      assert.deepEqual(level?.content, oldLevel.content)
      return { level: oldLevel.id, revision: oldLevel.revision, packRevision: previous.revision }
    })

    const [first, second] = current.data.chapters
    const progress = chapterProgress(current, completions, first.id)
    assert.equal(packProgress(current, completions).solved.filter(Boolean).length, completions.length)
    assert.equal(progress.playable[progress.next], true)
    assert.equal(progress.solved[progress.next], false)
    assert.equal(chapterProgress(current, completions, second.id).unlocked, false)

    const allFirstChapter = packProgressPath(current).stops.filter(stop => stop.chapter === first.id)
      .map(stop => ({ level: stop.id, revision: stop.revision, packRevision: current.revision }))
    assert.equal(chapterProgress(current, allFirstChapter, second.id).unlocked, true)
  })
}
