import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { Server } from 'socket.io'
import { Room, requireInput, controls, InputError, expired } from './room.mjs'
import { openResults } from './results.mjs'

const dist = fileURLToPath(new URL('../../client/dist/', import.meta.url))
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const codeFrom = (value) => {
  requireInput(
    typeof value === 'string' && /^[a-z0-9]{6}$/i.test(value),
    'Enter a six-character room code.',
  )
  return value.toUpperCase()
}

function newCode(rooms) {
  let code
  do {
    code = [...randomBytes(6)].map((byte) => alphabet[byte % alphabet.length]).join('')
  } while (rooms.has(code))
  return code
}

function limit(max, windowMs) {
  const counts = new Map()
  return (key) => {
    const now = performance.now()
    for (const [id, entry] of counts) {
      if (entry.expires > now) break
      counts.delete(id)
    }
    if (!counts.has(key)) {
      if (counts.size >= 20_000) return false
      counts.set(key, { count: 0, expires: now + windowMs })
    }
    return ++counts.get(key).count <= max
  }
}

function allowOrigin(req, origins, production) {
  const { origin, host } = req.headers
  if (!origin || origins.includes(origin)) return true
  try {
    const parsed = new URL(origin)
    if (!['https:', 'http:'].includes(parsed.protocol)) return false
    return (
      parsed.host === host ||
      (!production && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname))
    )
  } catch {
    return false
  }
}

export async function createGameServer({
  origins = [],
  production = false,
  graceMs = 60_000,
  now = () => performance.now(),
  uri,
  file,
} = {}) {
  const results = await openResults({ uri, file })
  const app = express()
  app.disable('x-powered-by')
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    res.set('Referrer-Policy', 'same-origin')
    next()
  })
  app.get('/api/health', (_req, res) => res.json({ ok: true, storage: results.storage }))
  app.use(express.static(dist))
  app.use((req, res, next) => {
    if (req.method !== 'GET' || !req.headers.accept?.includes('text/html')) return next()
    res.sendFile('index.html', { root: dist })
  })
  const http = createServer(app)
  const canConnect = limit(180, 60_000)
  const canEnter = limit(120, 60_000)
  const io = new Server(http, {
    maxHttpBufferSize: 4096,
    allowRequest(req, cb) {
      cb(null, allowOrigin(req, origins, production) && canConnect(req.socket.remoteAddress))
    },
    cors: { origin: origins, methods: ['GET', 'POST'] },
  })

  const rooms = new Map()
  const sessions = new WeakMap()
  const slowDown = 'Too many requests. Try again shortly.'

  io.on('connection', (socket) => {
    const canSend = limit(40, 10_000)
    const ip = socket.handshake.address
    function detach(leaving) {
      const room = sessions.get(socket)
      sessions.delete(socket)
      const at = now()
      if (room?.reconcile(at)) room.disconnect(socket, leaving, at)
    }

    function process(event, data) {
      requireInput(canSend('events'), slowDown)
      requireInput(data && typeof data === 'object' && !Array.isArray(data))
      const at = now()
      if (event === 'leave') {
        detach(true)
        return { ok: true }
      }
      if (event === 'create' || event === 'join' || event === 'resume') {
        requireInput(canEnter(ip), slowDown)
        requireInput(!sessions.has(socket), 'Leave the current room first.')
        let room
        if (event === 'create') {
          requireInput(controls.has(data.time), 'Select a valid time control.')
          requireInput(rooms.size < 1000, 'The server is busy. Try again later.')
          const code = newCode(rooms)
          room = new Room(code, data.time, socket, {
            graceMs,
            now,
            record: results.record,
            remove: () => rooms.delete(code),
          })
          rooms.set(code, room)
        } else {
          room = rooms.get(codeFrom(data.code))
          requireInput(room?.reconcile(at), expired)
          if (event === 'join') room.join(socket)
          else {
            const previous = room.resume(socket, data.token)
            if (previous) {
              sessions.delete(previous)
              previous.disconnect(true)
            }
          }
        }
        sessions.set(socket, room)
        const you = room.color(socket)
        const reply = { ok: true, token: room.seats[you].token, state: room.snapshot(you) }
        room.publish()
        return reply
      }
      const room = sessions.get(socket)
      requireInput(room?.reconcile(at), 'Reconnect to the room first.')
      room.action(socket, event, data, at)
      room.publish()
      return { ok: true }
    }

    for (const event of ['create', 'join', 'resume', 'move', 'resign', 'rematch', 'leave']) {
      socket.on(event, (data, reply) => {
        let response
        try {
          response = process(event, data)
        } catch (error) {
          const expected = error instanceof InputError
          if (!expected) console.error('Unexpected error handling %s: %s', event, error.name)
          response = { ok: false, error: expected ? error.message : 'Could not process request.' }
        }
        if (typeof reply === 'function') reply(response)
      })
    }
    socket.on('disconnect', () => detach(false))
  })

  return {
    http,
    async close() {
      await new Promise((resolve) => io.close(resolve))
      for (const room of rooms.values()) room.dispose()
      await results.close()
    },
  }
}
