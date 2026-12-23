import { gitStage } from '../../../../../utils/git.ts'
import { handleGitRequest } from '../../../../../utils/gitRequest.ts'

export default defineEventHandler(async event => {
  const body = await readBody<{ paths?: unknown, stage?: unknown } | undefined>(event)
  await handleGitRequest(event, cwd => gitStage(cwd, body?.paths, body?.stage))
  return { done: true }
})
