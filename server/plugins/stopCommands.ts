import { closeHostedAgents } from '../utils/agentHost.ts'
import { stopAllCommands } from '../utils/shell.ts'
import { closeAllShells } from '../utils/terminal.ts'

function stopAll () {
  stopAllCommands()
  closeAllShells()
  closeHostedAgents()
}

// Nobody could stop the commands, shells, and agents from the dashboard after the server has ended.
export default defineNitroPlugin(nitro => {
  nitro.hooks.hook('close', stopAll)
  process.once('exit', stopAll)
})
