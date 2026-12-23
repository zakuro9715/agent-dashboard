import assert from 'node:assert/strict'
import { test } from 'node:test'
import { closePane, MAX_PANES, openPane, parsePanes, togglePanes } from '../app/utils/panes.ts'

const many = Array.from({ length: MAX_PANES + 1 }, (_, index) => `a:${index}`)

test('parsePanes ignores invalid and repeated values', () => {
  assert.deepEqual(parsePanes(undefined, undefined), { keys: [], active: 0 })
  assert.deepEqual(parsePanes('a:1', '1'), { keys: ['a:1'], active: 0 })
  assert.deepEqual(parsePanes(['a:1', null, 'x', 'a:1', 'b:2'], '1'), { keys: ['a:1', 'b:2'], active: 1 })
  assert.deepEqual(parsePanes(many, '-1'), { keys: many.slice(0, MAX_PANES), active: 0 })
})

test('openPane replaces the active pane, adds one, or moves to an open one', () => {
  const panes = { keys: ['a:1', 'b:2'], active: 1 }
  assert.deepEqual(openPane({ keys: [], active: 0 }, 'a:1'), { keys: ['a:1'], active: 0 })
  assert.deepEqual(openPane(panes, 'c:3'), { keys: ['a:1', 'c:3'], active: 1 })
  assert.deepEqual(openPane(panes, 'c:3', true), { keys: ['a:1', 'b:2', 'c:3'], active: 2 })
  assert.deepEqual(openPane(panes, 'a:1', true), { keys: ['a:1', 'b:2'], active: 0 })
  assert.deepEqual(openPane({ keys: many.slice(0, MAX_PANES), active: 0 }, 'z:1', true).keys, ['z:1', ...many.slice(1, MAX_PANES)])
})

test('closePane keeps the active pane when it stays open', () => {
  const panes = { keys: ['a:1', 'b:2', 'c:3'], active: 1 }
  assert.deepEqual(closePane(panes, 'a:1'), { keys: ['b:2', 'c:3'], active: 0 })
  assert.deepEqual(closePane(panes, 'b:2'), { keys: ['a:1', 'c:3'], active: 1 })
  assert.deepEqual(closePane({ keys: ['a:1', 'b:2'], active: 1 }, 'b:2'), { keys: ['a:1'], active: 0 })
  assert.deepEqual(closePane(panes, 'x:9'), panes)
})

test('togglePanes opens a whole group, then goes back to one', () => {
  const group = ['a:1', 'b:2', 'c:3']
  assert.deepEqual(togglePanes({ keys: ['x:1', 'b:2'], active: 1 }, group), { keys: group, active: 1 })
  assert.deepEqual(togglePanes({ keys: ['x:1'], active: 0 }, group), { keys: group, active: 0 })
  assert.deepEqual(togglePanes({ keys: ['c:3', 'a:1', 'b:2'], active: 0 }, group), { keys: ['c:3'], active: 0 })
  assert.deepEqual(togglePanes({ keys: ['a:1'], active: 0 }, ['a:1']), { keys: ['a:1'], active: 0 })
  assert.equal(togglePanes({ keys: [], active: 0 }, many).keys.length, MAX_PANES)
})
