import type { GitDiff, GitFile, GitStatus } from '../../shared/types/git.ts'

export type GitAction =
  | { type: 'stage', files: GitFile[], stage: boolean }
  | { type: 'toggle', path: string }

/** Clickable columns of a line, counted from 1 and including the end */
export interface GitTarget {
  start: number
  end: number
  action: GitAction
}

export interface GitLine {
  text: string
  targets?: GitTarget[]
}

const sgr = (code: number) => (text: string) => `\u001B[${code}m${text}\u001B[0m`
const bold = sgr(1)
const dim = sgr(2)
const red = sgr(31)
const green = sgr(32)
const yellow = sgr(33)
const cyan = sgr(36)

// Characters that take two columns, as far as they are likely in paths and labels.
const WIDE = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/

export function textWidth (text: string): number {
  return [...text].reduce((width, character) => width + (WIDE.test(character) ? 2 : 1), 0)
}

/** Keeps the end, which tells paths apart. */
function cutStart (text: string, width: number): string {
  if (textWidth(text) <= width) {return text}
  const characters = [...text]
  while (characters.length > 0 && textWidth(characters.join('')) > width - 1) {characters.shift()}
  return `…${characters.join('')}`
}

/** Makes control characters visible, as they would act on the terminal. Colors, tabs, and line breaks stay. */
export function showControls (text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/(\u001B\[[\d;]*m)|[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, (character, color?: string) => {
    if (color) {return color}
    const code = character.codePointAt(0)!
    return code < 128 ? `^${String.fromCodePoint(code ^ 64)}` : String.raw`\x${code.toString(16)}`
  })
}

function diffOf (command: string, output: string): GitLine[] {
  if (!output) {return []}
  const lines = showControls(output).replace(/\n$/, '').split('\n')
  // A cut diff can end with a color.
  lines[lines.length - 1] += '\u001B[0m'
  return [{ text: dim(`$ git diff ${command}`) }, ...lines.map(text => ({ text }))]
}

export interface GitScreenLabels {
  detached: string
  count: string
  selectAll: string
  clear: string
  clean: string
  conflict: string
  truncated: string
  noDiff: string
}

/** Draws the state of a repository like `git status --short`, with `git diff` below the opened files. */
export function gitScreen (
  { branch, files }: GitStatus,
  diffs: Map<string, GitDiff | null>,
  columns: number,
  labels: GitScreenLabels,
): GitLine[] {
  const staged = files.filter(file => file.staged)
  // Staging a conflict marks it as resolved, which should be a decision about each file.
  const selectable = files.filter(file => file.unstaged && !file.conflict)

  const toolbar: GitLine = { text: '', targets: [] }
  for (const [label, action, enabled] of [
    [labels.selectAll, { type: 'stage', files: selectable, stage: true }, selectable.length > 0],
    [labels.clear, { type: 'stage', files: staged, stage: false }, staged.length > 0],
  ] satisfies [string, GitAction, boolean][]) {
    const start = toolbar.targets!.at(-1)?.end ?? 0
    const width = textWidth(label) + 4
    toolbar.text += `${enabled ? cyan(`[ ${label} ]`) : dim(`[ ${label} ]`)} `
    toolbar.targets!.push({ start: start + (start ? 2 : 1), end: start + (start ? 1 : 0) + width, action })
  }

  const lines: GitLine[] = [
    { text: `${bold(showControls(branch ?? labels.detached))}  ${dim(labels.count)}` },
    toolbar,
    { text: '' },
  ]
  if (files.length === 0) {lines.push({ text: labels.clean })}

  for (const file of files) {
    const opened = diffs.has(file.path)
    const box = file.staged ? green(file.unstaged ? '[-]' : '[x]') : '[ ]'
    const letters = file.unstaged === '?' ? red('??') : `${green(file.staged ?? ' ')}${red(file.unstaged ?? ' ')}`
    const note = file.conflict ? ` ${labels.conflict}` : ''
    const path = cutStart(showControls(file.path.replaceAll('\n', '\u0000')), columns - 10 - textWidth(note))
    lines.push({
      text: `${opened ? '▾' : '▸'} ${box} ${letters} ${opened ? bold(path) : path}${yellow(note)}`,
      targets: [
        { start: 1, end: 2, action: { type: 'toggle', path: file.path } },
        { start: 3, end: 5, action: { type: 'stage', files: [file], stage: !!file.unstaged } },
        { start: 6, end: columns, action: { type: 'toggle', path: file.path } },
      ],
    })

    const diff = diffs.get(file.path)
    if (!diff) {continue}
    const body = [
      ...diffOf('--cached', diff.staged),
      ...diffOf('', diff.unstaged),
    ]
    lines.push(...body.length > 0 ? body : [{ text: dim(labels.noDiff) }])
    if (diff.truncated) {lines.push({ text: yellow(labels.truncated) })}
    lines.push({ text: '' })
  }
  return lines
}
