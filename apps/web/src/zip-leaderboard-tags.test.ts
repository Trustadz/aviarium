import assert from 'node:assert/strict'
import test from 'node:test'
import { createIntl } from 'react-intl'
import type { Translate } from './i18n.js'
import { zipResultTags } from './zip-leaderboard-tags.js'

const intl = createIntl({ locale: 'en' })
const t = ((message, values) => intl.formatMessage({ id: message, defaultMessage: message }, values)) as Translate

test('Zip leaderboards annotate only hints used', () => {
  assert.deepEqual(zipResultTags(t, { aids: undefined }), [])
  assert.deepEqual(zipResultTags(t, { aids: { hints: 0 } }), [])
  assert.deepEqual(zipResultTags(t, { aids: { hints: 1 } }), [{
    label: '1 hint', tone: 'muted', title: '1 hint used',
  }])
  assert.deepEqual(zipResultTags(t, { aids: { hints: 3 } }), [{
    label: '3 hints', tone: 'muted', title: '3 hints used',
  }])
  assert.deepEqual(zipResultTags(t, { aids: { hints: 5 } }), [{
    label: '5 hints', tone: 'muted', title: '5 hints used',
  }])
  assert.deepEqual(zipResultTags(t, { aids: { hints: 2.5 } }), [])
  assert.deepEqual(zipResultTags(t, { aids: { hints: -1 } }), [])
})
