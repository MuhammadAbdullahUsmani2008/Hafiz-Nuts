/* Behind a proxy (Hostinger) `request.url` holds an internal address, so match
 * the Origin against the host the browser asked for. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  if (!URL.canParse(origin)) return false;
  const { host } = new URL(origin);
  return [
    request.headers.get("x-forwarded-host"),
    request.headers.get("host"),
  ].includes(host);
}
