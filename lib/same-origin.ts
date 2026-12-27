/**
 * CSRF check for route handlers that change something. Server actions get the
 * same check from Next.js. A page on another site cannot set either header.
 */
export function isSameOrigin(headers: Headers) {
  const origin = headers.get("origin")
  const host = headers.get("x-forwarded-host") ?? headers.get("host")
  return !!origin && URL.canParse(origin) && new URL(origin).host === host
}
