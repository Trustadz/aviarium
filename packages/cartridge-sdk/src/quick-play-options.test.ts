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

// The approved Phase 5 extensions: beta content inside a stable game and
// conditional visibility of a whole Quick Play field through the existing
// `requires` declaration shape. These fields mirror Nonograms: Classic uses a
// generator where difficulty owns the size, while the beta Color variation
// keeps a separate Grid size control.
const nonograms = [
  { key: 'variation', choices: [{ value: 'classic' }, { value: 'color', beta: true }] },
  { key: 'difficulty', choices: [
    { value: 'Easy' }, { value: 'Medium' }, { value: 'Hard' },
    { value: 'Extreme', requires: { variation: ['classic'] } },
    { value: 'Genius', requires: { variation: ['classic'] } },
  ] },
  { key: 'size', requires: { variation: ['color'] }, choices: [{ value: 5 }, { value: 10 }, { value: 15 }] },
] satisfies QuickPlayOptionField[]
const nonogramDefaults = { variation: 'classic', difficulty: 'Medium', size: 10 }

test('beta choices are offered only while Show beta games is on', () => {
  const enabled = availableQuickPlayChoices(nonograms, { variation: 'classic', difficulty: 'Medium', size: 10 },
    { betaEnabled: true })
  assert.deepEqual([...enabled.get('variation')!], [0, 1])
  assert.deepEqual([...enabled.get('difficulty')!], [0, 1, 2, 3, 4])
  assert.deepEqual([...enabled.get('size')!], [], 'the Color-only Grid size field is hidden for Classic')

  const disabled = availableQuickPlayChoices(nonograms, { variation: 'classic', difficulty: 'Medium', size: 10 },
    { betaEnabled: false })
  assert.deepEqual([...disabled.get('variation')!], [0], 'Color is not offerable while beta games are off')
  assert.deepEqual([...disabled.get('difficulty')!], [0, 1, 2, 3, 4])
  assert.equal(quickPlaySelectionIsValid(nonograms, { variation: 'color', difficulty: 'Medium', size: 10 },
    { betaEnabled: true }), true)
  assert.equal(quickPlaySelectionIsValid(nonograms, { variation: 'color', difficulty: 'Medium', size: 10 },
    { betaEnabled: false }), false)
  assert.equal(quickPlaySelectionIsValid(nonograms, { variation: 'classic', difficulty: 'Medium', size: 10 },
    { betaEnabled: false }), true, 'a remembered hidden Grid size is ignored while Classic is active')
})

test('conditional fields resolve like the previous Nonograms form', () => {
  // Beta off: a saved Color selection resolves to Classic; hidden size is remembered.
  assert.deepEqual(resolveQuickPlayValues(nonograms, nonogramDefaults,
    { variation: 'color', difficulty: 'Extreme', size: 15 }, undefined, { betaEnabled: false }),
  { variation: 'classic', difficulty: 'Extreme', size: 15 })
  // Beta on: Color keeps its separate Grid size and only supports Easy/Medium/Hard.
  assert.deepEqual(resolveQuickPlayValues(nonograms, nonogramDefaults,
    { variation: 'color', difficulty: 'Extreme', size: 15 }, 'variation', { betaEnabled: true }),
  { variation: 'color', difficulty: 'Hard', size: 15 })
  // Classic hides Grid size; changing variation keeps the remembered size for later.
  assert.deepEqual(resolveQuickPlayValues(nonograms, nonogramDefaults,
    { variation: 'classic', difficulty: 'Medium', size: 10 }, 'variation', { betaEnabled: true }),
  { variation: 'classic', difficulty: 'Medium', size: 10 })
  assert.deepEqual(resolveQuickPlayValues(nonograms, nonogramDefaults,
    { variation: 'color', difficulty: 'Easy', size: 5 }, 'variation', { betaEnabled: true }),
  { variation: 'color', difficulty: 'Easy', size: 5 })
})

test('conditional fields and beta choices keep defaults valid and hidden values out of generation', () => {
  assert.equal(quickPlayOptionsSatisfiable(nonograms, nonogramDefaults, { betaEnabled: true }), true)
  assert.equal(quickPlayOptionsSatisfiable(nonograms, nonogramDefaults, { betaEnabled: false }), true)
  // A size choice is only satisfiable by activating the Color variation.
  assert.equal(quickPlayOptionsSatisfiable(nonograms, { size: 5 }, { betaEnabled: true }), true)
  assert.equal(quickPlayOptionsSatisfiable(nonograms, { variation: 'color' }, { betaEnabled: false }), false)
  assert.equal(quickPlayOptionsSatisfiable(nonograms, { variation: 'color' }, { betaEnabled: true }), true)
  // The previous default is satisfiable even though its hidden size default is inactive.
  assert.equal(validateQuickPlayDependencies(nonograms, nonogramDefaults), undefined)
  // A beta default cannot be the default state when beta games are off.
  assert.equal(validateQuickPlayDependencies(nonograms, { variation: 'color', difficulty: 'Easy', size: 10 })?.code,
    'option_dependency_unsatisfiable_defaults')
})

test('field-level requires validate references and cycles with the existing dependency rules', () => {
  const self: QuickPlayOptionField[] = [
    { key: 'a', requires: { a: ['one'] }, choices: [{ value: 'one' }, { value: 'two' }] },
  ]
  assert.equal(validateQuickPlayDependencies(self)?.code, 'option_dependency_self')
  const unknown: QuickPlayOptionField[] = [
    { key: 'a', requires: { board: ['one'] }, choices: [{ value: 'one' }] },
  ]
  assert.equal(validateQuickPlayDependencies(unknown)?.code, 'option_dependency_unknown_field')
  const invalid: QuickPlayOptionField[] = [
    { key: 'a', choices: [{ value: 'one' }, { value: 'two' }] },
    { key: 'b', requires: { a: ['three'] }, choices: [{ value: 'x' }] },
  ]
  assert.equal(validateQuickPlayDependencies(invalid)?.code, 'option_dependency_invalid_value')
  const cyclic: QuickPlayOptionField[] = [
    { key: 'a', requires: { b: ['x'] }, choices: [{ value: 'one' }] },
    { key: 'b', requires: { a: ['one'] }, choices: [{ value: 'x' }] },
  ]
  assert.equal(validateQuickPlayDependencies(cyclic)?.code, 'option_dependency_cycle')
  // A conditionally visible choice can still be unsatisfiable when its own
  // requirements contradict its field's visibility requirement.
  const contradictory: QuickPlayOptionField[] = [
    { key: 'b', choices: [{ value: 'x' }, { value: 'y' }] },
    { key: 'a', requires: { b: ['x'] }, choices: [{ value: 'one', requires: { b: ['y'] } }] },
  ]
  assert.equal(validateQuickPlayDependencies(contradictory)?.code, 'option_dependency_unsatisfiable')
})

test('beta declarations are option-validated without changing games that do not use them', () => {
  const plain: QuickPlayOptionField[] = [{ key: 'tier', choices: [{ value: 1 }, { value: 2 }] }]
  assert.equal(validateQuickPlayDependencies(plain, { tier: 1 }), undefined)
  assert.deepEqual(resolveQuickPlayValues(plain, { tier: 1 }, { tier: 2 }, undefined, { betaEnabled: false }),
    { tier: 2 })
  assert.deepEqual([...availableQuickPlayChoices(plain, { tier: 1 }, { betaEnabled: false }).get('tier')!], [0, 1])
})
