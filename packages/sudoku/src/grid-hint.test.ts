import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Grid } from '../runtime/Grid.js'
import { bit } from './rules.js'

test('hint targets keep pencil marks and mark the relevant candidate', () => {
  const entries = Array<number>(81).fill(0)
  const notes = Array<number>(81).fill(0)
  notes[18] = bit(1) | bit(4)
  const markup = renderToStaticMarkup(createElement(Grid, {
    entries, notes, selected: 18, select: () => undefined, enter: () => undefined,
    hintCells: new Set([18]), hintCandidates: [{ index: 18, candidate: 4 }],
    translate: (message: string) => message,
  }))
  assert.match(markup, /class="[^"]*\bhinted\b/)
  assert.equal((markup.match(/class="note-hint"/g) ?? []).length, 1)
  assert.match(markup, /class="note-hint">4</)
  assert.match(markup, /class="cell-notes"/)
})
