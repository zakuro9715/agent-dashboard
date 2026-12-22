const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i

/**
 * Whether a request comes from this dashboard. Other sites can make the browser send requests here, either
 * directly (caught by Origin) or by pointing their own domain at 127.0.0.1 (caught by Host).
 */
export function isLocalRequest (method: string, host?: string, origin?: string): boolean {
  if (!host || !LOCAL_HOST.test(host)) {return false}
  if (method === 'GET' || method === 'HEAD') {return true}
  return origin === `http://${host}`
}
