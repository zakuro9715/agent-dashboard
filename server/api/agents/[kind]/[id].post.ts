import { SendError } from '../../../utils/agents/common.ts'
import { sendToAgent } from '../../../utils/agents/index.ts'

export default defineEventHandler(async event => {
  const body = await readBody<{ text?: unknown } | undefined>(event)
  try {
    await sendToAgent(getRouterParam(event, 'kind') ?? '', getRouterParam(event, 'id') ?? '', body?.text)
  } catch (error) {
    if (!(error instanceof SendError)) {throw error}
    throw createError({
      statusCode: error.reason === 'invalid-text' ? 400 : 409,
      statusMessage: 'Not sent',
      data: { reason: error.reason },
    })
  }
  return { sent: true }
})
