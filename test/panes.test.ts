import assert from 'node:assert/strict'
import { test } from 'node:test'
import { closePane, openPane, paneColumns, parsePanes } from '../app/utils/panes.ts'

test('parsePanes ignores invalid and repeated values', () => {
  assert.deepEqual(parsePanes(undefined, undefined), { keys: [], active: 0 })
  assert.deepEqual(parsePanes('a:1', '1'), { keys: ['a:1'], active: 0 })
  assert.deepEqual(parsePanes(['a:1', null, 'x', 'a:1', 'b:2'], '1'), { keys: ['a:1', 'b:2'], active: 1 })
  assert.equal(parsePanes(['a:1', 'b:2', 'c:3', 'd:4', 'e:5'], '-1').keys.length, 4)
})

test('openPane replaces the active pane, adds one, or moves to an open one', () => {
  const panes = { keys: ['a:1', 'b:2'], active: 1 }
  assert.deepEqual(openPane({ keys: [], active: 0 }, 'a:1'), { keys: ['a:1'], active: 0 })
  assert.deepEqual(openPane(panes, 'c:3'), { keys: ['a:1', 'c:3'], active: 1 })
  assert.deepEqual(openPane(panes, 'c:3', true), { keys: ['a:1', 'b:2', 'c:3'], active: 2 })
  assert.deepEqual(openPane(panes, 'a:1', true), { keys: ['a:1', 'b:2'], active: 0 })
  assert.deepEqual(openPane({ keys: ['a:1', 'b:2', 'c:3', 'd:4'], active: 0 }, 'e:5', true).keys, ['e:5', 'b:2', 'c:3', 'd:4'])
})

test('closePane keeps the active pane when it stays open', () => {
  const panes = { keys: ['a:1', 'b:2', 'c:3'], active: 1 }
  assert.deepEqual(closePane(panes, 'a:1'), { keys: ['b:2', 'c:3'], active: 0 })
  assert.deepEqual(closePane(panes, 'b:2'), { keys: ['a:1', 'c:3'], active: 1 })
  assert.deepEqual(closePane({ keys: ['a:1', 'b:2'], active: 1 }, 'b:2'), { keys: ['a:1'], active: 0 })
  assert.deepEqual(closePane(panes, 'x:9'), panes)
})

test('paneColumns depends on the window width', () => {
  assert.deepEqual([1, 2, 3, 4].map(count => paneColumns(count, 1280)), [1, 2, 2, 2])
  assert.deepEqual([1, 2, 3, 4].map(count => paneColumns(count, 1920)), [1, 2, 3, 2])
  assert.equal(paneColumns(4, 2560), 4)
})
