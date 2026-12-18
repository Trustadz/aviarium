import assert from 'node:assert/strict'
import test from 'node:test'
import { mutationHeader } from '../../game-sdk/src/progress.js'
import { emptyPresentationFacts, presentationFactsSchema } from '../../game-sdk/src/presentation.js'

test('presentation facts accept structured, language-independent values', () => {
  const facts = presentationFactsSchema.parse({
    version: 1,
    facts: [
      { key: 'score', value: 2048 },
      { key: 'reachedGoal', value: true },
      { key: 'difficulty', value: 'hard' },
      { key: 'zip.hintsUsed', value: 3, format: 'number' },
    ],
  })
  assert.equal(facts.facts.length, 4)
  assert.deepEqual(emptyPresentationFacts(), { version: 1, facts: [] })
})

test('presentation facts reject markup, prose, duplicates and unknown versions', () => {
  assert.throws(() => presentationFactsSchema.parse({
    version: 1, facts: [{ key: 'summary', value: '<b>You won!</b>' }],
  }), /Invalid string|regex/)
  assert.throws(() => presentationFactsSchema.parse({
    version: 1, facts: [{ key: 'summary', value: 'You solved the puzzle quickly' }],
  }), /Invalid string|regex/)
  assert.throws(() => presentationFactsSchema.parse({
    version: 1, facts: [{ key: 'score', value: 1 }, { key: 'score', value: 2 }],
  }), /duplicate presentation fact key/)
  assert.throws(() => presentationFactsSchema.parse({ version: 2, facts: [] }), /Invalid input: expected 1/)
  assert.throws(() => presentationFactsSchema.parse({
    version: 1, facts: Array.from({ length: 17 }, (_, index) => ({ key: 'fact' + index, value: index })),
  }), /Too big|max/)
})

test('presentation facts stay outside game-owned save data in a mutation', () => {
  const mutation = {
    mutationId: '00000000-0000-4000-8000-000000000000',
    sessionId: '00000000-0000-4000-8000-000000000001',
    baseRevision: 0,
    archived: false,
    data: {
      game: 'sudoku', level: 'quick-x', levelRevision: 1, ruleset: 1, format: 1,
      elapsedMs: 10, completed: false,
    },
    presentation: { version: 1, facts: [{ key: 'filled', value: 12 }] },
  }
  const parsed = mutationHeader.parse(mutation)
  assert.deepEqual(parsed.presentation, { version: 1, facts: [{ key: 'filled', value: 12 }] })
  assert.equal('presentation' in parsed.data, false)
  assert.equal(mutationHeader.parse({ ...mutation, presentation: undefined }).presentation, undefined)
})
