import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { stripVTControlCharacters } from 'node:util'
import { gitScreen, showControls } from '../app/utils/gitScreen.ts'
import { gitCommit, gitDiff, gitStage, gitStatus } from '../server/utils/git.ts'

async function withRepository (run: (root: string, git: (...args: string[]) => string) => Promise<void>) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'agents-dashboard-')))
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' })
  try {
    git('init', '--quiet', '--initial-branch=main')
    git('config', 'user.name', 'Test')
    git('config', 'user.email', 'test@example.com')
    git('config', 'commit.gpgsign', 'false')
    git('config', 'core.hooksPath', '.git/hooks')
    await run(root, git)
  } finally {
    await rm(root, { recursive: true })
  }
}

const states = async (root: string) => (await gitStatus(root))?.files.map(({ path, staged, unstaged }) => [path, staged, unstaged])

test('stages, unstages, and commits exactly the given files', () => withRepository(async (root, git) => {
  await mkdir(join(root, 'sub dir'))
  await writeFile(join(root, 'sub dir/日本 語.txt'), 'one\n')
  await writeFile(join(root, '*.txt'), 'star\n')
  await writeFile(join(root, 'b.txt'), 'b\n')

  // Works before the first commit, from a subdirectory, and does not treat names as patterns.
  const cwd = join(root, 'sub dir')
  await gitStage(cwd, ['*.txt', 'sub dir/日本 語.txt', '../outside', 'none'], true)
  assert.deepEqual(await states(cwd), [['*.txt', 'A', null], ['b.txt', null, '?'], ['sub dir/日本 語.txt', 'A', null]])
  await gitStage(cwd, ['*.txt'], false)
  assert.deepEqual(await states(cwd), [['*.txt', null, '?'], ['b.txt', null, '?'], ['sub dir/日本 語.txt', 'A', null]])

  await assert.rejects(gitCommit(cwd, 'x', ['b.txt']), { failure: { reason: 'changed' } })
  await gitCommit(cwd, '# title\n\nbody', ['sub dir/日本 語.txt'])
  assert.equal(git('log', '--format=%B').trim(), '# title\n\nbody')
  assert.equal((await gitStatus(root))?.branch, 'main')

  await gitStage(root, ['*.txt', 'b.txt'], true)
  await gitCommit(root, 'second', ['*.txt', 'b.txt'])
  git('mv', 'b.txt', 'c.txt')
  await rm(join(root, '*.txt'))
  assert.deepEqual(await states(root), [['*.txt', null, 'D'], ['b.txt', 'D', null], ['c.txt', 'A', null]])
  await gitStage(root, ['*.txt', 'b.txt', 'c.txt'], true)
  await gitStage(root, ['*.txt', 'b.txt', 'c.txt'], false)
  assert.deepEqual(await states(root), [['*.txt', null, 'D'], ['b.txt', null, 'D'], ['c.txt', null, '?']])
}))

test('shows both sides of a partly staged file, but no files without changes', () => withRepository(async root => {
  await writeFile(join(root, 'a'), 'one\n')
  await writeFile(join(root, 'same'), 'secret\n')
  await gitStage(root, ['a', 'same'], true)
  await gitCommit(root, 'first', ['a', 'same'])
  await writeFile(join(root, 'a'), 'two\n')
  await gitStage(root, ['a'], true)
  await writeFile(join(root, 'a'), 'three\n')
  await writeFile(join(root, 'new'), 'text\n')

  const { staged, unstaged } = await gitDiff(root, 'a')
  assert.match(stripVTControlCharacters(staged), /\n@@ -1 \+1 @@\n-one\n\+two\n$/)
  assert.match(stripVTControlCharacters(unstaged), /\n@@ -1 \+1 @@\n-two\n\+three\n$/)
  assert.match(stripVTControlCharacters((await gitDiff(root, 'new')).unstaged), /\nnew file mode 100644\n[\s\S]*\n@@ -0,0 \+1 @@\n\+text\n$/)
  for (const path of ['same', '/etc/hostname', '../x', undefined]) {
    assert.deepEqual(await gitDiff(root, path), { staged: '', unstaged: '', truncated: false })
  }
}))

test('reports conflicts and the output of failing hooks', () => withRepository(async (root, git) => {
  await writeFile(join(root, 'a'), 'base\n')
  git('add', 'a')
  git('commit', '--quiet', '-m', 'base')
  git('switch', '--quiet', '-c', 'other')
  await writeFile(join(root, 'a'), 'other\n')
  git('commit', '--quiet', '-am', 'other')
  git('switch', '--quiet', 'main')
  await writeFile(join(root, 'a'), 'main\n')
  git('commit', '--quiet', '-am', 'main')
  assert.throws(() => git('merge', 'other'))
  assert.deepEqual((await gitStatus(root))?.files, [{ path: 'a', staged: null, unstaged: 'U', conflict: true }])

  await gitStage(root, ['a'], true)
  await writeFile(join(root, '.git/hooks/pre-commit'), '#!/bin/sh\necho "lint failed" >&2\nexit 1\n', { mode: 0o755 })
  await assert.rejects(gitCommit(root, 'merge', ['a']), { failure: { reason: 'git', message: 'lint failed' } })
}))

test('gitStatus returns null outside of repositories', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'agents-dashboard-'))
  try {
    assert.equal(await gitStatus(directory), null)
  } finally {
    await rm(directory, { recursive: true })
  }
})

const labels = {
  detached: 'none', count: 'count', selectAll: '全選択', clear: 'Clear', clean: 'clean',
  conflict: 'conflict', truncated: 'truncated', noDiff: 'no diff',
}

test('gitScreen draws files with clickable parts', () => {
  const file = (path: string, staged: string | null, unstaged: string | null) => ({ path, staged, unstaged, conflict: unstaged === 'U' })
  const files = [file('a', 'M', 'M'), file('b', 'A', null), file('long/directory/日本語.txt', null, '?'), file('c', null, 'U')]
  const diffs = new Map([['a', { staged: 'one\ntwo\n', unstaged: '', truncated: false }]])
  const lines = gitScreen({ root: '/', branch: 'main', files }, diffs, 24, labels)
  const text = lines.map(line => stripVTControlCharacters(line.text).trimEnd())
  assert.deepEqual(text, [
    'main  count', '[ 全選択 ] [ Clear ]', '',
    '▾ [-] MM a', '$ git diff --cached', 'one', 'two', '',
    '▸ [x] A  b', '▸ [ ] ?? …ry/日本語.txt', '▸ [ ]  U c conflict',
  ])
  // Conflicts have to be staged one by one.
  assert.deepEqual(lines[1]?.targets, [
    { start: 1, end: 10, action: { type: 'stage', files: [files[0], files[2]], stage: true } },
    { start: 12, end: 20, action: { type: 'stage', files: [files[0], files[1]], stage: false } },
  ])
  assert.deepEqual(lines[3]?.targets?.[1], { start: 3, end: 5, action: { type: 'stage', files: [files[0]], stage: true } })
  assert.deepEqual(lines[8]?.targets?.[1]?.action, { type: 'stage', files: [files[1]], stage: false })
  assert.deepEqual(lines[8]?.targets?.[2]?.action, { type: 'toggle', path: 'b' })
})

test('showControls keeps colors only', () => {
  assert.equal(showControls('\u001B[1;31mred\u001B[m\t\u001B[2J\r\n\u001B]0;x\u0007\u009B'), '\u001B[1;31mred\u001B[m\t^[[2J^M\n^[]0;x^G\\x9b')
})
