import { gitPush } from '../../../../../utils/git.ts'
import { handleGitRequest } from '../../../../../utils/gitRequest.ts'

export default defineEventHandler(async event => {
  const body = await readBody<{ target?: unknown, head?: unknown } | undefined>(event)
  await handleGitRequest(event, cwd => gitPush(cwd, body?.target, body?.head))
  return { done: true }
})
