import { readAgentSession } from '../../../utils/agents/index.ts'

export default defineEventHandler(async event => {
  const session = await readAgentSession(getRouterParam(event, 'kind') ?? '', getRouterParam(event, 'id') ?? '')
  if (!session) {throw createError({ statusCode: 404, statusMessage: 'Agent is not running' })}
  return session
})
