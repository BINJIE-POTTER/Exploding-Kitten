import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import sirv from 'sirv'
import { Rooms } from './rooms'
import { attachGame } from './socket'

const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT ?? (dev ? 5173 : 3000))
const host = process.env.HOST ?? '0.0.0.0'
const server = createServer()
const rooms = new Rooms()
const closeSockets = attachGame(server, rooms, process.env.PUBLIC_ORIGIN)
const vite = dev
  ? await (
      await import('vite')
    ).createServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    })
  : null

const assets =
  vite?.middlewares ??
  sirv(fileURLToPath(new URL('./public/', import.meta.url)), {
    etag: true,
    gzip: true,
    setHeaders(res, path) {
      if (path.startsWith('/assets/'))
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      else res.setHeader('Cache-Control', 'no-cache')
    },
  })

// The host opening localhost can share a LAN address with a second phone.
// Reverse-proxied sites always share their public browser origin.
const lan = Object.values(networkInterfaces())
  .flat()
  .find(
    (i) =>
      i &&
      !i.internal &&
      i.family === 'IPv4' &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address),
  )
server.on('request', (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Frame-Options', 'DENY')
  if (!dev)
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "connect-src 'self' ws: wss:",
        "object-src 'none'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
      ].join('; '),
    )
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end()
    return
  }
  if (req.url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok')
    return
  }
  if (req.url === '/invite-origin') {
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '')
    const origin =
      local && lan && host === '0.0.0.0' && !process.env.PUBLIC_ORIGIN
        ? 'http://' + lan.address + ':' + port
        : null
    res
      .writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      .end(JSON.stringify(origin))
    return
  }
  assets(req, res, () => {
    res.writeHead(404).end()
  })
})
server.listen(port, host, () => {
  console.log('夜局  http://localhost:' + port)
  if (lan && host === '0.0.0.0') console.log('局域网  http://' + lan.address + ':' + port)
})
function stop() {
  closeSockets()
  void vite?.close()
  server.close()
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
