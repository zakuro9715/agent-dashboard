import { gitCommit } from '../../../../../utils/git.ts'
import { handleGitRequest } from '../../../../../utils/gitRequest.ts'

export default defineEventHandler(async event => {
  const body = await readBody<{ message?: unknown, staged?: unknown } | undefined>(event)
  await handleGitRequest(event, cwd => gitCommit(cwd, body?.message, body?.staged))
  return { done: true }
})
