import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PlatformHintPanel, type PlatformHintPresentation } from './PlatformHintPanel.js'

const labels = {
  Hint: 'Hint', 'Close hint': 'Close hint', 'Previous hint stage': 'Previous hint stage',
  'Next hint stage': 'Next hint stage', 'Reveal next hint stage': 'Reveal next hint stage',
  'Hint available in {count}s': 'Hint available in {count}s',
  'Hint, step {step} of {steps}': 'Hint, step {step} of {steps}',
}

function render(hint: PlatformHintPresentation, revision = 1, compact = false) {
  return renderToStaticMarkup(createElement(PlatformHintPanel, {
    labels, hint, revision, compact, onAction: () => undefined, style: { top: 0, height: 160 },
  }))
}

test('the platform hint panel renders the technique title inline with the explanation', () => {
  const panel = render({
    title: 'Hidden single', body: 'Find a digit that can fit in only one cell of a row, column or box.',
    step: 1, revealedStep: 1, steps: 3, coolingDown: true, remainingMs: 8_000, durationMs: 10_000,
  })
  assert.match(panel, /class="cds cds-hint-panel platform-hint-panel"/)
  assert.match(panel, /role="dialog" aria-modal="false"/)
  assert.match(panel, /aria-labelledby="[^"]+"/)
  assert.match(panel, /aria-describedby="[^"]+"/)
  // Title, dash and explanation are one inline flow; the title is bold and the
  // explanation is normal weight.
  assert.match(panel,
    /<h2 id="[^"]+">Hidden single<\/h2><span class="cds-hint-dash" aria-hidden="true"> – <\/span><p id="[^"]+" class="cds-hint-panel-body" aria-live="polite">Find a digit that can fit in only one cell of a row, column or box\.<\/p>/)
  assert.ok(panel.indexOf('cds-hint-panel-close') < panel.indexOf('cds-hint-panel-heading'),
    'the close control leads the heading and sits in the panel upper-right')
  assert.doesNotMatch(panel, /lucide-lightbulb|cds-hint-icon/, 'the panel has no lightbulb icon')
  assert.doesNotMatch(panel, /cds-hint-apply|Apply deduction|cds-hint-card|cds-hint-track|cds-hint-viewport|lucide-lock/)
})

test('the platform hint panel owns compact revealed-stage navigation and cooldown visuals', () => {
  const panel = render({
    title: 'Hidden single', body: 'Look at the highlighted cells.', step: 1, revealedStep: 1, steps: 3,
    coolingDown: true, remainingMs: 8_000, durationMs: 10_000,
  })
  assert.match(panel, /aria-label="Close hint"/)
  assert.match(panel, /aria-label="Previous hint stage"/)
  assert.match(panel, /aria-label="Reveal next hint stage\. Hint available in 8s"/)
  assert.match(panel, /class="cds-button cds-button--quiet cds-hint-nav-button cds-hint-previous is-hidden"/)
  assert.match(panel, /cds-hint-next is-shaking|cds-hint-nav-button cds-hint-next/)
  assert.match(panel, /cds-hint-next-icon/)
  assert.match(panel, /cds-hint-ring/)
  assert.match(panel, /cds-hint-ring-progress/)
  assert.match(panel, /data-cooling="true"/)
  assert.equal((panel.match(/class="cds-hint-dot(?: |")/g) ?? []).length, 3)
  assert.match(panel, /class="visually-hidden">Hint, step 1 of 3<\/span>/)

  const revealedTwo = render({
    title: 'Hidden single', body: 'Look at the highlighted cells.', step: 2, revealedStep: 2, steps: 3,
    coolingDown: true, remainingMs: 8_000, durationMs: 10_000,
  })
  assert.match(revealedTwo, /aria-label="Reveal next hint stage\. Hint available in 8s"/)
  assert.match(revealedTwo, /cds-hint-ring/, 'the cooldown ring stays on the forward control')
  assert.doesNotMatch(revealedTwo, /cds-hint-previous is-hidden/)
  assert.match(revealedTwo, /class="visually-hidden">Hint, step 2 of 3<\/span>/)
})

test('the platform hint panel hides unavailable end arrows without losing slots or dots', () => {
  const finalStage = render({
    title: 'Hidden single', body: 'Place it.', step: 3, revealedStep: 3, steps: 3,
    coolingDown: false, remainingMs: 0, durationMs: 10_000,
  })
  assert.doesNotMatch(finalStage, /cds-hint-apply|Apply deduction/)
  assert.match(finalStage, /class="cds-button cds-button--quiet cds-hint-nav-button cds-hint-next is-hidden"/)
  assert.doesNotMatch(finalStage, /cds-hint-previous is-hidden/)
  assert.equal((finalStage.match(/class="cds-hint-dot(?: |")/g) ?? []).length, 3)
  assert.doesNotMatch(finalStage, /cds-hint-ring/)

  // A game can declare its own stage count; the panel follows the data.
  const fourStages = render({
    title: 'Forced line', body: 'Keep looking.', step: 1, revealedStep: 2, steps: 4,
    coolingDown: false, remainingMs: 0, durationMs: 0,
  })
  assert.equal((fourStages.match(/class="cds-hint-dot(?: |")/g) ?? []).length, 4)
  assert.match(fourStages, /class="visually-hidden">Hint, step 1 of 4<\/span>/)
})

test('very short slots switch to whole-panel scrolling while keeping close and navigation', () => {
  const compact = render({
    title: 'Hidden single', body: 'Find a digit that can fit in only one cell of a row, column or box.',
    step: 1, revealedStep: 1, steps: 3, coolingDown: true, remainingMs: 8_000, durationMs: 10_000,
  }, 1, true)
  assert.match(compact, /platform-hint-panel is-compact/)
  assert.match(compact, /cds-hint-panel-close/)
  assert.match(compact, /cds-hint-nav/)
  assert.match(compact, /cds-hint-panel-content/)
})

test('ephemeral conflict and no-hint messages use the same platform panel without navigation', () => {
  const message = render({
    title: 'Resolve the conflict', body: 'Check the highlighted conflict before requesting a hint.',
  })
  assert.match(message, /<h2 id="[^"]+">Resolve the conflict<\/h2><span class="cds-hint-dash"/)
  assert.match(message, /Check the highlighted conflict before requesting a hint\./)
  assert.match(message, /aria-label="Close hint"/)
  assert.doesNotMatch(message, /cds-hint-nav|cds-hint-dots|cds-hint-ring|cds-hint-apply/)
})
