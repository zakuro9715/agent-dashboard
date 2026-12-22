import { isLocalRequest } from '../utils/localRequest.ts'

export default defineEventHandler(event => {
  if (!event.path.startsWith('/api/')) {return}
  if (!isLocalRequest(event.method, getRequestHeader(event, 'host'), getRequestHeader(event, 'origin'))) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }
})
