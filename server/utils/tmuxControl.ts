/** Undoes the escaping of `%output` lines and of `capture-pane -C`, where a backslash precedes three octal digits. */
function unescape (text: string): Buffer {
  return Buffer.from(text.replace(/\\([0-7]{3})/g, (_, digits: string) => String.fromCodePoint(Number.parseInt(digits, 8))), 'latin1')
}

export interface ControlHandlers {
  /** Output of a pane. It can end inside of a character. */
  output: (pane: string, data: Buffer) => void
  /** Result of the next command, in the order in which the commands were sent */
  result: (result: { ok: boolean, lines: Buffer[] }) => void
  /** Another notification, such as `%layout-change` */
  notice: (name: string) => void
}

/** Parses what `tmux -C` prints. Returns a function that takes the next chunk. */
export function controlParser (handlers: ControlHandlers): (chunk: Buffer) => void {
  let rest = ''
  let block: { id: string, own: boolean, lines: Buffer[] } | null = null

  function parseLine (line: string) {
    if (block) {
      const end = line.match(/^%(end|error) (\d+ \d+) \d+$/)
      if (end?.[2] === block.id) {
        // Attaching has a result too, but it is not the one of a command that was sent.
        if (block.own) {handlers.result({ ok: end[1] === 'end', lines: block.lines })}
        block = null
      } else {
        block.lines.push(Buffer.from(line, 'latin1'))
      }
      return
    }
    const begin = line.match(/^%begin (\d+ \d+) (\d+)$/)
    if (begin) {
      block = { id: begin[1]!, own: begin[2] === '1', lines: [] }
      return
    }
    const output = line.match(/^%output (%\d+) (.*)$/s)
    if (output) {
      handlers.output(output[1]!, unescape(output[2]!))
    } else if (line.startsWith('%')) {
      handlers.notice(line.split(' ', 1)[0]!)
    }
  }

  return chunk => {
    // One character for each byte, as lines can contain incomplete characters.
    const lines = (rest + chunk.toString('latin1')).split('\n')
    rest = lines.pop()!
    for (const line of lines) {parseLine(line)}
  }
}

const FORMATS = [
  'pane_width', 'pane_height', 'history_size', 'alternate_on', 'cursor_x', 'cursor_y', 'cursor_flag',
  'keypad_cursor_flag', 'keypad_flag', 'mouse_any_flag', 'mouse_button_flag', 'mouse_standard_flag', 'mouse_sgr_flag',
  'scroll_region_upper', 'scroll_region_lower',
] as const

const MAX_HISTORY = 5000

/** Commands whose results together describe what a pane shows */
export function snapshotCommands (pane: string): string[] {
  return [
    `display-message -p -t ${pane} "${FORMATS.map(name => `#{${name}}`).join(' ')}"`,
    `capture-pane -p -e -N -S -${MAX_HISTORY} -E -1 -t ${pane}`,
    `capture-pane -p -e -N -t ${pane}`,
    // The start of an escape sequence that the pane has not received completely
    `capture-pane -p -P -C -t ${pane}`,
  ]
}

const joinLines = (lines: Buffer[]) => lines.map(line => line.toString()).join('\r\n')

/** Turns the results of the commands into output that makes a new terminal look like the pane. */
export function drawSnapshot ([info, history, screen, pending]: Buffer[][]): { cols: number, rows: number, data: string } {
  const values = info![0]!.toString().split(' ').map(Number)
  const get = (name: typeof FORMATS[number]) => values[FORMATS.indexOf(name)] ?? 0
  const cols = get('pane_width')
  const rows = get('pane_height')

  let data = ''
  // Without a history, tmux returns the first line of the screen instead.
  if (get('history_size') > 0) {data += `${joinLines(history!)}\r\n`}
  // Keeps the history above the screen, which an alternate screen covers.
  if (get('alternate_on')) {data += `\u001B[0m${'\r\n'.repeat(rows - 1)}\u001B[?1049h\u001B[H`}
  data += `${joinLines(screen!)}\u001B[0m`
  if (get('scroll_region_upper') > 0 || get('scroll_region_lower') < rows - 1) {
    data += `\u001B[${get('scroll_region_upper') + 1};${get('scroll_region_lower') + 1}r`
  }
  data += `\u001B[${get('cursor_y') + 1};${get('cursor_x') + 1}H`
  if (!get('cursor_flag')) {data += '\u001B[?25l'}
  if (get('keypad_cursor_flag')) {data += '\u001B[?1h'}
  if (get('keypad_flag')) {data += '\u001B='}
  if (get('mouse_standard_flag')) {data += '\u001B[?1000h'}
  if (get('mouse_button_flag')) {data += '\u001B[?1002h'}
  if (get('mouse_any_flag')) {data += '\u001B[?1003h'}
  if (get('mouse_sgr_flag')) {data += '\u001B[?1006h'}
  data += unescape(pending!.map(line => line.toString('latin1')).join('')).toString()
  return { cols, rows, data }
}
