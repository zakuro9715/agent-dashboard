import type { TerminalServerMessage } from '../shared/types/terminal.ts'
import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { viewShell } from '../server/utils/terminal.ts'

function recorder () {
  const messages: TerminalServerMessage[] = []
  const send = (message: TerminalServerMessage) => {
    messages.push(message)
  }
  const text = () => messages.map(message => 'data' in message ? message.data : `<${message.type}>`).join('')
  async function shows (expected: string) {
    for (let i = 0; i < 100 && !text().includes(expected); i++) {await sleep(50)}
    assert.ok(text().includes(expected), expected)
  }
  return { send, text, shows }
}

test('a terminal outlives its viewers and shows earlier output again', async () => {
  const shell = process.env.SHELL
  process.env.SHELL = '/bin/sh'
  try {
    const cwd = realpathSync(tmpdir())
    const first = recorder()
    const view = viewShell('a', cwd, first.send)
    view.receive({ type: 'resize', cols: 101, rows: 33 })
    view.receive({ type: 'resize', cols: -1, rows: 0 })
    view.receive({ type: 'input', data: 'pwd; stty size; X=kept\n' })
    await first.shows('33 101\r\n')
    assert.ok(first.text().includes(cwd))
    assert.equal(view.detach(), true)

    const second = recorder()
    const again = viewShell('a', '/', second.send)
    await second.shows('33 101')
    again.receive({ type: 'input', data: 'echo "[$X]"; exit\n' })
    await second.shows('[kept]')
    await second.shows('<exit>')
    assert.ok(!first.text().includes('[kept]'))

    const third = recorder()
    viewShell('a', cwd, third.send).receive({ type: 'input', data: 'exit\n' })
    assert.ok(!third.text().includes('kept'))
    await third.shows('<exit>')
  } finally {
    process.env.SHELL = shell
  }
})
