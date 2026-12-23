import { gitDiscard } from '../../../../../utils/git.ts'
import { handleGitRequest } from '../../../../../utils/gitRequest.ts'

export default defineEventHandler(async event => {
  const body = await readBody<{ path?: unknown } | undefined>(event)
  await handleGitRequest(event, cwd => gitDiscard(cwd, body?.path))
  return { done: true }
})
