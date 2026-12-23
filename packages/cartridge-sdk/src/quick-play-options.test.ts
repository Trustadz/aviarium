import assert from 'node:assert/strict'
import test from 'node:test'
import {
  availableQuickPlayChoices, quickPlayOptionsSatisfiable, quickPlaySelectionIsValid, resolveQuickPlayValues,
  validateQuickPlayDependencies, type QuickPlayOptionField,
} from './quick-play-options.js'

const classic = [
  { key: 'size', choices: [{ value: 9 }, { value: 6 }] },
  { key: 'difficulty', choices: [
    { value: 'Easy' }, { value: 'Medium' },
    { value: 'Hard', requires: { size: [9] } },
    { value: 'Extreme', requires: { size: [9] } },
  ] },
] satisfies QuickPlayOptionField[]
const defaults = { size: 9, difficulty: 'Medium' }

test('dependent Quick Play choices are offered only for the selected generation option', () => {
  const all = availableQuickPlayChoices(classic, { size: 9, difficulty: 'Hard' })
  assert.deepEqual([...all.get('difficulty')!], [0, 1, 2, 3])
  const mini = availableQuickPlayChoices(classic, { size: 6, difficulty: 'Medium' })
  assert.deepEqual([...mini.get('difficulty')!], [0, 1])
  assert.equal(quickPlaySelectionIsValid(classic, { size: 6, difficulty: 'Hard' }), false)
  assert.equal(quickPlaySelectionIsValid(classic, { size: 6, difficulty: 'Medium' }), true)
})

test('previously selected dependent values resolve to the closest valid lower choice', () => {
  assert.deepEqual(resolveQuickPlayValues(classic, defaults, { size: 6, difficulty: 'Hard' }),
    { size: 6, difficulty: 'Medium' })
  assert.deepEqual(resolveQuickPlayValues(classic, defaults, { size: 6, difficulty: 'Extreme' }),
    { size: 6, difficulty: 'Medium' })
  assert.deepEqual(resolveQuickPlayValues(classic, defaults, { size: 6, difficulty: 'Hard' }, 'size'),
    { size: 6, difficulty: 'Medium' })
  assert.deepEqual(resolveQuickPlayValues(classic, defaults, { size: 9, difficulty: 'Hard' }),
    { size: 9, difficulty: 'Hard' })
})

test('a current valid choice is preserved even when a lower choice exists', () => {
  assert.deepEqual(resolveQuickPlayValues(classic, defaults, { size: 9, difficulty: 'Extreme' }),
    { size: 9, difficulty: 'Extreme' })
  assert.deepEqual(resolveQuickPlayValues(classic, defaults, { size: 6, difficulty: 'Medium' }),
    { size: 6, difficulty: 'Medium' })
})

test('Quick Play dependency validation rejects self, unknown, invalid and circular references', () => {
  const self: QuickPlayOptionField[] = [{ key: 'size', choices: [
    { value: 9, requires: { size: [9] } }, { value: 6 },
  ] }]
  assert.equal(validateQuickPlayDependencies(self)?.code, 'option_dependency_self')
  const unknown: QuickPlayOptionField[] = [{ key: 'size', choices: [
    { value: 9, requires: { board: [9] } },
  ] }]
  assert.equal(validateQuickPlayDependencies(unknown)?.code, 'option_dependency_unknown_field')
  const invalid: QuickPlayOptionField[] = [{ key: 'size', choices: [{ value: 9 }, { value: 6 }] },
    { key: 'difficulty', choices: [{ value: 'Hard', requires: { size: [12] } }] }]
  assert.equal(validateQuickPlayDependencies(invalid)?.code, 'option_dependency_invalid_value')
  const cyclic: QuickPlayOptionField[] = [
    { key: 'size', choices: [{ value: 9, requires: { difficulty: ['Hard'] } }, { value: 6 }] },
    { key: 'difficulty', choices: [{ value: 'Hard', requires: { size: [9] } }] },
  ]
  assert.equal(validateQuickPlayDependencies(cyclic)?.code, 'option_dependency_cycle')
})

test('Quick Play dependency validation rejects unsatisfiable combinations without a field cycle', () => {
  const fields: QuickPlayOptionField[] = [
    { key: 'a', choices: [{ value: 'a1' }, { value: 'a2' }] },
    { key: 'b', choices: [
      { value: 'b1', requires: { a: ['a1'] } }, { value: 'b2', requires: { a: ['a2'] } },
    ] },
    { key: 'c', choices: [
      { value: 'c1', requires: { b: ['b1'], a: ['a2'] } }, { value: 'c2' },
    ] },
  ]
  assert.equal(quickPlayOptionsSatisfiable(fields, { c: 'c1' }), false)
  assert.equal(quickPlayOptionsSatisfiable(fields, { c: 'c2' }), true)
  assert.equal(validateQuickPlayDependencies(fields)?.code, 'option_dependency_unsatisfiable')
  const badDefaults = [{ key: 'a', choices: [{ value: 'a1' }, { value: 'a2' }] },
    { key: 'b', choices: [
      { value: 'b1', requires: { a: ['a1'] } }, { value: 'b2', requires: { a: ['a2'] } },
    ] }]
  assert.equal(validateQuickPlayDependencies(badDefaults, { a: 'a1', b: 'b2' })?.code,
    'option_dependency_unsatisfiable_defaults')
})

test('fields without dependencies retain all choices and resolve normally', () => {
  const fields: QuickPlayOptionField[] = [{ key: 'tier', choices: [{ value: 1 }, { value: 2 }] }]
  assert.deepEqual([...availableQuickPlayChoices(fields, { tier: 1 }).get('tier')!], [0, 1])
  assert.deepEqual(resolveQuickPlayValues(fields, { tier: 1 }, { tier: 2 }), { tier: 2 })
  assert.equal(validateQuickPlayDependencies(fields), undefined)
})
