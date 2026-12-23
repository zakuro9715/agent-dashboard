import { stopCommand } from '../../utils/shell.ts'

export default defineEventHandler(event => {
  if (!stopCommand(getRouterParam(event, 'id') ?? '')) {
    throw createError({ statusCode: 404, statusMessage: 'Command is not running' })
  }
  return { stopped: true }
})
