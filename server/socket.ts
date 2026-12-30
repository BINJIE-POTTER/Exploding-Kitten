import type { Server } from 'node:http'
import { isIP } from 'node:net'
import { WebSocket, WebSocketServer } from 'ws'
import { parseMessage } from './messages'
import { Rooms, type Peer } from './rooms'

class Bucket {
  private amount: number
  private last = Date.now()
  constructor(
    private limit: number,
    private rate: number,
  ) {
    this.amount = limit
  }
  use() {
    const now = Date.now()
    this.amount = Math.min(this.limit, this.amount + ((now - this.last) * this.rate) / 1000)
    this.last = now
    if (this.amount < 1) return false
    this.amount--
    return true
  }
  get idle() {
    return Date.now() - this.last > 120_000
  }
}

export function attachGame(server: Server, rooms: Rooms, origin?: string) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4_096, perMessageDeflate: false })
  const missed = new WeakSet<WebSocket>()
  const greetings = new Map<string, Bucket>()
  const connected = new Map<string, number>()
  const expected = origin ? new URL(origin).origin : null

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    if (req.url !== '/live' || req.method !== 'GET') return socket.destroy()
    const from = req.headers.origin
    const real = req.headers['x-real-ip']
    const ip =
      process.env.TRUST_PROXY === '1' && typeof real === 'string' && isIP(real)
        ? real
        : (req.socket.remoteAddress ?? '')
    const sameOrigin = expected
      ? from === expected
      : from === 'http://' + req.headers.host || from === 'https://' + req.headers.host
    if (!sameOrigin || wss.clients.size >= 800 || (connected.get(ip) ?? 0) >= 80)
      return socket.destroy()
    wss.handleUpgrade(req, socket, head, (ws) => {
      const budget = new Bucket(24, 8)
      if (!greetings.has(ip)) greetings.set(ip, new Bucket(90, 2))
      connected.set(ip, (connected.get(ip) ?? 0) + 1)
      const peer: Peer = {
        send(message) {
          if (ws.readyState !== WebSocket.OPEN) return
          if (ws.bufferedAmount > 512 * 1024) return ws.terminate()
          ws.send(JSON.stringify(message))
        },
        close() {
          ws.close(1000)
        },
      }
      const greetTimer = setTimeout(() => {
        if (!rooms.has(peer)) peer.close()
      }, 12_000)
      ws.on('pong', () => missed.delete(ws))
      ws.on('close', () => {
        clearTimeout(greetTimer)
        const count = (connected.get(ip) ?? 1) - 1
        if (count) connected.set(ip, count)
        else connected.delete(ip)
        rooms.disconnect(peer)
      })
      ws.on('error', () => ws.terminate())
      ws.on('message', (data, binary) => {
        if (binary || !budget.use()) return ws.close(1008)
        const m = parseMessage(data.toString())
        if (!m) {
          peer.send({ type: 'error', code: 'invalid', message: '输入无效，请检查房间码、昵称或牌组' })
          return
        }
        if (m.type !== 'command' && !greetings.get(ip)!.use()) {
          peer.send({ type: 'error', code: 'busy', message: '入座请求过多，请稍后重试' })
          return
        }
        rooms.receive(peer, m)
        if (rooms.has(peer)) clearTimeout(greetTimer)
      })
    })
  })

  const clock = setInterval(() => rooms.tick(), 125)
  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (missed.has(ws)) {
        ws.terminate()
        continue
      }
      missed.add(ws)
      ws.ping()
    }
    for (const [ip, b] of greetings) if (!connected.has(ip) && b.idle) greetings.delete(ip)
  }, 8000)
  return () => {
    clearInterval(clock)
    clearInterval(ping)
    for (const ws of wss.clients) ws.terminate()
    wss.close()
  }
}
