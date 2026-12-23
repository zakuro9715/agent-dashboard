import { StartError } from '../utils/agentHost.ts'
import { startAgent } from '../utils/agents/index.ts'

export default defineEventHandler(async event => {
  const body = await readBody<Record<string, unknown> | undefined>(event)
  try {
    return await startAgent(body ?? {})
  } catch (error) {
    if (!(error instanceof StartError)) {throw error}
    throw createError({ statusCode: 409, statusMessage: 'Not started', data: { reason: error.reason } })
  }
})
