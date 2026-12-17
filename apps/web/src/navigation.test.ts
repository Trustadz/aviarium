import assert from 'node:assert/strict'
import test from 'node:test'
import { navigationLayer, routeTrail } from './navigation.js'


test('challenge screens keep the day and player layers', () => {
  assert.deepEqual(routeTrail('/challenges'), ['/', '/challenges'])
  assert.deepEqual(routeTrail('/challenges/abc'), ['/', '/challenges', '/challenges/abc'])
  assert.deepEqual(routeTrail('/challenges/abc/sudoku'), ['/', '/challenges', '/challenges/abc', '/challenges/abc/sudoku'])
  assert.deepEqual(routeTrail('/challenges/abc/sudoku/play'),
    ['/', '/challenges', '/challenges/abc', '/challenges/abc/sudoku/play'])
})

test('a game trail moves through the library, menu, and level selector', () => {
  assert.deepEqual(routeTrail('/'), ['/'])
  assert.deepEqual(routeTrail('/games/sudoku'), ['/', '/games/sudoku'])
  assert.deepEqual(routeTrail('/games/sudoku/'), ['/', '/games/sudoku'])
  assert.deepEqual(routeTrail('/games/sudoku/how-to'), ['/', '/games/sudoku', '/games/sudoku/how-to'])
  assert.deepEqual(routeTrail('/games/sudoku/history'), ['/', '/games/sudoku', '/games/sudoku/history'])
  assert.deepEqual(routeTrail('/games/sudoku/packs'), ['/', '/games/sudoku', '/games/sudoku/packs'])
  assert.deepEqual(routeTrail('/games/sudoku/packs/budgies/1'),
    ['/', '/games/sudoku', '/games/sudoku/packs', '/games/sudoku/packs/budgies/1'])
  assert.deepEqual(routeTrail('/games/sudoku/packs/budgies/1/chapters/chapter-1'),
    ['/', '/games/sudoku', '/games/sudoku/packs', '/games/sudoku/packs/budgies/1',
      '/games/sudoku/packs/budgies/1/chapters/chapter-1'])
})

test('leaderboard deep links keep the game and leaderboard layers', () => {
  assert.deepEqual(routeTrail('/games/sudoku/leaderboards'),
    ['/', '/games/sudoku', '/games/sudoku/leaderboards'])
  assert.deepEqual(routeTrail('/games/sudoku/leaderboards/board/quick%3AHard'),
    ['/', '/games/sudoku', '/games/sudoku/leaderboards', '/games/sudoku/leaderboards/board/quick%3AHard'])
  assert.deepEqual(routeTrail('/games/sudoku/leaderboards/pack/budgies/1'),
    ['/', '/games/sudoku', '/games/sudoku/leaderboards', '/games/sudoku/leaderboards/pack/budgies/1'])
})

test('section screens return to the library', () => {
  assert.deepEqual(routeTrail('/about'), ['/', '/about'])
  assert.deepEqual(routeTrail('/admin'), ['/', '/admin'])
})

test('history markers only accept a valid layer depth', () => {
  assert.equal(navigationLayer(undefined), undefined)
  assert.equal(navigationLayer(null), undefined)
  assert.equal(navigationLayer({ aviarium: {} }), undefined)
  assert.equal(navigationLayer({ aviarium: { depth: -1 } }), undefined)
  assert.equal(navigationLayer({ aviarium: { depth: 1.5 } }), undefined)
  assert.deepEqual(navigationLayer({ aviarium: { depth: 2 } }), { depth: 2 })
  assert.deepEqual(navigationLayer({ aviarium: { depth: 3, player: true } }), { depth: 3, player: true })
  assert.deepEqual(navigationLayer({ aviarium: { depth: 3, from: { path: '/games/sudoku' } } }),
    { depth: 3, from: { path: '/games/sudoku' } })
  assert.deepEqual(navigationLayer({ aviarium: { depth: 3, from: { path: 'games/sudoku' } } }), { depth: 3 })
  assert.deepEqual(navigationLayer({ other: true }), undefined)
})
