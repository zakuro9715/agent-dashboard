import type { ControlHandlers } from '../server/utils/tmuxControl.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchCodexScreen } from '../server/utils/agents/codex.ts'
import { controlParser, drawSnapshot } from '../server/utils/tmuxControl.ts'

test('controlParser separates output, results, and notices, wherever the chunks are cut', () => {
  const input = Buffer.from([
    '%begin 1 1 0', '%end 1 1 0', '%session-changed $1 x',
    String.raw`%output %1 \033[1mあ\134 b\015\012`, '%output %2 other',
    '%begin 2 5 1', '%output %1 text of the pane', '%end 9 9 1', '%end 2 5 1', '%begin 2 6 1', 'no pane', '%error 2 6 1',
    '%layout-change @1 x', '',
  ].join('\n'))
  for (const size of [1, 7, input.length]) {
    const output: Buffer[] = []
    const seen: unknown[] = []
    const handlers: ControlHandlers = {
      output: (pane, data) => pane === '%1' ? output.push(data) : seen.push(pane),
      result: ({ ok, lines }) => seen.push([ok, lines.map(String)]),
      notice: name => seen.push(name),
    }
    const parse = controlParser(handlers)
    for (let start = 0; start < input.length; start += size) {parse(input.subarray(start, start + size))}
    assert.equal(Buffer.concat(output).toString(), '\u001B[1mあ\\ b\r\n')
    assert.deepEqual(seen, [
      '%session-changed', '%2', [true, ['%output %1 text of the pane', '%end 9 9 1']], [false, ['no pane']], '%layout-change',
    ])
  }
})

test('drawSnapshot restores the modes of the pane', () => {
  const lines = (...texts: string[]) => texts.map(text => Buffer.from(text))
  assert.deepEqual(drawSnapshot([lines('9 2 0 0 3 1 1 0 0 0 0 0 0 0 1'), lines('one'), lines('one', 'two'), []]), {
    cols: 9, rows: 2, data: 'one\r\ntwo\u001B[0m\u001B[2;4H',
  })
  const { data } = drawSnapshot([lines('9 3 1 1 0 0 0 1 0 1 0 0 1 0 1'), lines('old'), lines('a', 'b', 'c'), lines(String.raw`\033[3`)])
  assert.equal(data, 'old\r\n\u001B[0m\r\n\r\n\u001B[?1049h\u001B[Ha\r\nb\r\nc\u001B[0m\u001B[1;2r\u001B[1;1H'
    + '\u001B[?25l\u001B[?1h\u001B[?1003h\u001B[?1006h\u001B[3')
})

test('matchCodexScreen finds the terminal of a thread without guessing', () => {
  const thread = (id: string, cwd: string, title: string) => ({ id, cwd, title })
  const screen = (pid: number, cwd: string, title: string, startedAt = 0) => ({ pid, cwd, title, startedAt })
  const [a, b, fresh] = [thread('a', '/x', 'Fix the parser'), thread('b', '/x', 'Write docs'), thread('ffffffff-ffff', '/y', 'n')]
  const threads = [a, b, fresh]
  const screens = [screen(1, '/x', 'Write docs | x'), screen(2, '/x', '⠋ Fix the parser | x'), screen(3, '/y', 'y')]
  assert.deepEqual(threads.map(item => matchCodexScreen(item, threads, screens)), [2, 1, 3])
  assert.equal(matchCodexScreen(a, threads, [screen(4, '/x', 'Fix the p… | x')]), 4)

  // A terminal that is newer than a thread without a terminal belongs to another thread.
  const old = thread('01a2a02a-af3e-7bc1-9b95-430daeb2cd00', '/z', 'Old')
  const created = Number.parseInt('01a2a02aaf3e', 16)
  assert.equal(matchCodexScreen(old, [old], [screen(6, '/z', 'z', created - 1000)]), 6)
  assert.equal(matchCodexScreen(old, [old], [screen(6, '/z', 'z', created + 60_000)]), null)

  // The terminal of this thread was closed, and the remaining one shows another thread.
  assert.equal(matchCodexScreen(a, threads, [screen(1, '/x', 'Write docs | x')]), null)
  // Two terminals or threads cannot be told apart.
  assert.equal(matchCodexScreen(fresh, threads, [screen(3, '/y', 'y'), screen(5, '/y', 'y')]), null)
  assert.equal(matchCodexScreen(a, [a, { ...a, id: 'c' }], screens), null)
  assert.equal(matchCodexScreen(a, threads, []), null)
})
