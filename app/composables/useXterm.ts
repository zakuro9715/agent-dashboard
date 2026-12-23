import type { FitAddon } from '@xterm/addon-fit'
import type { ITerminalOptions, Terminal } from '@xterm/xterm'
import type { ShallowRef } from 'vue'
import '@xterm/xterm/css/xterm.css'

/** Creates a terminal in the container once it is mounted. It follows the theme. */
export function useXterm (container: Readonly<ShallowRef<HTMLElement | null>>, options: ITerminalOptions, onReady: () => void) {
  const theme = useTheme()
  let terminal: Terminal | undefined
  let fitAddon: FitAddon | undefined
  let unmounted = false

  function updateTheme () {
    const { colors, dark } = theme.current.value
    if (!terminal) {return}
    terminal.options.theme = {
      background: String(colors.surface),
      foreground: String(colors['on-surface']),
      cursor: String(colors['on-surface']),
      cursorAccent: String(colors.surface),
      selectionBackground: `${colors.primary}66`,
    }
    // The default colors are made for dark backgrounds.
    terminal.options.minimumContrastRatio = dark ? 1 : 4.5
  }

  onMounted(async () => {
    const [{ Terminal }, { FitAddon }, { Unicode11Addon }] = await Promise.all([
      import('@xterm/xterm'),
      import('@xterm/addon-fit'),
      import('@xterm/addon-unicode11'),
      // The size of the characters is measured once.
      document.fonts.load('14px "Roboto Mono"').catch(() => {}),
    ])
    if (unmounted || !container.value) {return}

    terminal = new Terminal({ fontFamily: '"Roboto Mono", monospace', fontSize: 14, allowProposedApi: true, ...options })
    fitAddon = new FitAddon()
    terminal.loadAddon(fitAddon)
    // Programs expect emojis to take two columns.
    terminal.loadAddon(new Unicode11Addon())
    terminal.unicode.activeVersion = '11'
    updateTheme()
    terminal.open(container.value)
    // Copies the selection if there is one. Otherwise the shell gets Ctrl+C.
    terminal.attachCustomKeyEventHandler(event => !(event.ctrlKey && event.key === 'c' && terminal?.hasSelection()))
    onReady()
  })
  watch(theme.current, updateTheme)
  onBeforeUnmount(() => {
    unmounted = true
    terminal?.dispose()
    terminal = undefined
  })

  return {
    terminal: () => terminal,
    /** Size that fills the container, or undefined while it is hidden. */
    fittingSize: () => container.value?.clientWidth ? fitAddon?.proposeDimensions() : undefined,
  }
}
