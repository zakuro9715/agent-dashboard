import { stopAllCommands } from '../utils/shell.ts'
import { closeAllTerminals } from '../utils/terminal.ts'

function stopAll () {
  stopAllCommands()
  closeAllTerminals()
}

// Nobody could stop the commands and shells from the dashboard after the server has ended.
export default defineNitroPlugin(nitro => {
  nitro.hooks.hook('close', stopAll)
  process.once('exit', stopAll)
})
