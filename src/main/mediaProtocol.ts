import { protocol, net } from 'electron'
import { resolve, normalize } from 'path'
import { homedir } from 'os'
import { pathToFileURL } from 'url'

const SCHEME = 'media'
const PREFIX = `${SCHEME}://local`

// Must run BEFORE app 'ready' so the scheme is treated as secure and supports
// streaming (range requests).
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: { secure: true, supportFetchAPI: true, stream: true, bypassCSP: true }
    }
  ])
}

function isInsideHome(filePath: string): boolean {
  const home = homedir()
  return filePath === home || filePath.startsWith(home + '/')
}

// Must run AFTER app 'ready'. Serves local files via media://local/<abs path> so
// the renderer can load them from both localhost (dev) and file:// (prod) origins.
export function handleMediaProtocol(): void {
  protocol.handle(SCHEME, async (request) => {
    const rawPath = decodeURIComponent(request.url.slice(PREFIX.length))
    // Prevent path traversal — only serve files inside the user's home directory
    const filePath = resolve(normalize(rawPath))
    if (!isInsideHome(filePath)) {
      return new Response('Forbidden', { status: 403 })
    }

    // Forward all headers (critically: the Range header for video chunk buffering)
    const headers: Record<string, string> = {}
    request.headers.forEach((value, key) => { headers[key] = value })

    // pathToFileURL percent-encodes '#', '?', '%' etc. — a raw `file://${path}`
    // string would truncate filenames containing those characters.
    const response = await net.fetch(pathToFileURL(filePath).href, { headers })

    // Add CORS headers so the renderer can use the media element with Web Audio API
    const responseHeaders = new Headers(response.headers)
    responseHeaders.set('Access-Control-Allow-Origin', '*')

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders
    })
  })
}
