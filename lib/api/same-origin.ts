// Next's internal request URL may use the listen address rather than the public
// host. Match the forwarded protocol and request host, as existing mutations do.
export function hasForeignOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  const url = new URL(request.url)
  const protocol = request.headers.get('x-forwarded-proto')?.split(',')[0].trim() || url.protocol.slice(0, -1)
  return origin !== `${protocol}://${request.headers.get('host') || url.host}`
}
