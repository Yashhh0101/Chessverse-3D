import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readFile, rmdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { io } from 'socket.io-client'
import { Chess } from 'chess.js'
import { createGameServer } from '../src/server.mjs'

async function fixture(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'chessverse-test-'))
  const file = join(dir, 'games.jsonl')
  const server = await createGameServer({ file, ...options })
  server.http.listen(0, '127.0.0.1')
  await once(server.http, 'listening')
  const url = 'http://127.0.0.1:' + server.http.address().port
  const sockets = []
  let closed
  function close() {
    for (const socket of sockets) socket.disconnect()
    return (closed ??= server.close())
  }
  t.after(async () => {
    await close()
    await unlink(file).catch((e) => {
      if (e.code !== 'ENOENT') throw e
    })
    await rmdir(dir)
  })
  async function connect(origin = url, transport = 'websocket') {
    const socket = io(url, {
      transports: [transport],
      forceNew: true,
      reconnection: false,
      timeout: 3000,
      extraHeaders: { Origin: origin },
    })
    sockets.push(socket)
    socket.on('state', (data) => {
      socket.state = data
    })
    await new Promise((resolve, reject) => {
      socket.once('connect', resolve)
      socket.once('connect_error', reject)
    })
    return socket
  }
  async function start(time = '10+0') {
    const [white, black] = await Promise.all([connect(), connect()])
    const host = await send(white, 'create', { time })
    const { code, gameId } = host.state
    const guest = await send(black, 'join', { code: code.toLowerCase() })
    await stateWhen(white, (s) => s.status === 'playing')
    return { white, black, host, guest, code, gameId }
  }
  async function records() {
    await close()
    return (await readFile(file, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
  }
  return { connect, start, records, url }
}

function request(socket, event, data) {
  return socket.timeout(3000).emitWithAck(event, data)
}

async function send(socket, event, data) {
  const reply = await request(socket, event, data)
  assert.equal(reply.ok, true, event + ' failed: ' + reply.error)
  return reply
}

async function rejected(socket, event, data) {
  const reply = await request(socket, event, data)
  assert.equal(reply.ok, false)
  assert.equal(typeof reply.error, 'string')
}

function stateWhen(socket, check) {
  if (socket.state && check(socket.state)) return Promise.resolve(socket.state)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No matching state received')), 3200)
    function onState(data) {
      if (!check(data)) return
      clearTimeout(timer)
      socket.off('state', onState)
      resolve(data)
    }
    socket.on('state', onState)
  })
}

async function play(white, black, line) {
  for (const uci of line.split(' ')) {
    const { gameId, turn, history } = white.state
    const mover = turn === 'w' ? white : black
    await send(mover, 'move', {
      gameId,
      ply: history.length,
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    })
    await stateWhen(mover === white ? black : white, (s) => s.history.length > history.length)
    assert.equal(white.state.fen, black.state.fen)
    assert.deepEqual(white.state.history, black.state.history)
  }
}

test('health, supported transports and browser origins', async (t) => {
  const { url, connect } = await fixture(t, { production: true })
  const health = await fetch(url + '/api/health')
  assert.deepEqual(await health.json(), { ok: true, storage: 'file' })
  await assert.rejects(connect('https://unexpected.invalid'))
  const host = await connect(url, 'polling')
  const { state } = await send(host, 'create', { time: '3+0' })
  assert.match(state.code, /^[A-Z2-9]{6}$/)
  assert.equal(state.status, 'waiting')
  assert.equal(state.you, 'w')
  assert.deepEqual(state.clocks, { w: 180000, b: 180000 })
  await send(host, 'leave', {})
  await rejected(host, 'join', { code: state.code })
})

test('two clients synchronize, reject illegal, stale and unauthorized moves, archive checkmate', async (t) => {
  const { connect, start, records } = await fixture(t)
  const { white, black, host, guest, code, gameId } = await start()
  assert.equal(guest.state.you, 'b')
  assert.notEqual(host.token, guest.token)
  assert.equal(JSON.stringify(black.state).includes(host.token), false)
  const outsider = await connect()
  await rejected(outsider, 'join', { code })
  await rejected(outsider, 'resume', { code, token: 'x'.repeat(43) })
  const move = { gameId, ply: 0, from: 'e2', to: 'e4' }
  await rejected(outsider, 'move', move)
  await rejected(white, 'create', { time: '10+0' })
  await rejected(black, 'move', move)
  await rejected(white, 'move', { ...move, to: 'e5' })
  await rejected(white, 'move', { ...move, ply: 1 })
  await rejected(white, 'move', { ...move, promotion: 'q' })
  await rejected(white, 'move', { ...move, gameId: 'old' })
  await play(white, black, 'f2f3 e7e5 g2g4 d8h4')
  assert.deepEqual(white.state.history, ['f3', 'e5', 'g4', 'Qh4#'])
  assert.deepEqual(black.state.result, { winner: 'b', reason: 'Checkmate' })
  await rejected(white, 'move', { ...move, ply: 4 })
  await rejected(black, 'resign', { gameId })
  const saved = await records()
  assert.equal(saved.length, 1)
  assert.equal(saved[0].gameId, gameId)
  assert.equal(saved[0].fen, white.state.fen)
  assert.deepEqual(saved[0].result, black.state.result)
  assert.match(saved[0].pgn, /Qh4# 0-1/)
  assert.equal(JSON.stringify(saved).includes(host.token), false)
})

test('grace period restores exact seat, move history and advancing clocks', async (t) => {
  let now = 0
  const { start, connect } = await fixture(t, { now: () => now })
  const { white, black, code, guest, gameId } = await start('2+1')
  now = 2400
  await play(white, black, 'e2e4')
  assert.deepEqual(white.state.clocks, { w: 118600, b: 120000 })
  black.disconnect()
  const offline = await stateWhen(white, (s) => !s.connected.b)
  assert.equal(offline.graceMs, 60000)
  now += 4100
  const returned = await connect()
  const { state } = await send(returned, 'resume', { code, token: guest.token })
  assert.equal(state.you, 'b')
  assert.equal(state.gameId, gameId)
  assert.equal(state.fen, white.state.fen)
  assert.deepEqual(state.history, ['e4'])
  assert.deepEqual(state.clocks, { w: 118600, b: 115900 })
  await stateWhen(white, (s) => s.connected.b)
  await play(white, returned, 'c7c5')
  assert.deepEqual(white.state.clocks, { w: 118600, b: 116900 })
  const replacement = await connect()
  const replaced = once(returned, 'disconnect')
  await send(replacement, 'resume', { code, token: guest.token })
  await replaced
  assert.equal(returned.connected, false)
  await play(white, replacement, 'g1f3')
})

test('server deadlines take priority over late moves; rematch requires consent and swaps sides', async (t) => {
  let now = 0
  const { start, records } = await fixture(t, { now: () => now })
  const { white, black, gameId } = await start('1+0')
  now += 60000
  await rejected(white, 'move', { gameId, ply: 0, from: 'g1', to: 'f3' })
  await stateWhen(black, (s) => s.status === 'finished')
  assert.deepEqual(white.state.result, { winner: 'b', reason: 'Timeout' })
  assert.deepEqual(black.state.clocks, { w: 0, b: 60000 })
  await send(white, 'rematch', { gameId })
  assert.deepEqual(white.state.rematch, { w: true, b: false })
  assert.equal(white.state.status, 'finished')
  await send(black, 'rematch', { gameId })
  await stateWhen(white, (s) => s.status === 'playing')
  assert.notEqual(black.state.gameId, gameId)
  assert.equal(white.state.you, 'b')
  assert.equal(black.state.you, 'w')
  assert.deepEqual(black.state.clocks, { w: 60000, b: 60000 })
  assert.deepEqual(white.state.history, [])
  assert.equal(white.state.result, null)
  await rejected(white, 'resign', { gameId })
  await play(black, white, 'b1c3')
  await send(white, 'resign', { gameId: white.state.gameId })
  assert.deepEqual(white.state.result, { winner: 'w', reason: 'Resignation' })
  const games = await records()
  assert.equal(games.length, 2)
  assert.notEqual(games[0].gameId, games[1].gameId)
})

test('disconnect forfeits after grace expires without waiting for further packets', async (t) => {
  const { start, records } = await fixture(t, { graceMs: 80 })
  const { white, black } = await start('unlimited')
  white.disconnect()
  const finished = await stateWhen(black, (s) => s.status === 'finished')
  assert.deepEqual(finished.result, { winner: 'b', reason: 'Abandonment' })
  assert.deepEqual(finished.clocks, { w: 0, b: 0 })
  assert.equal((await records()).length, 1)
})

test('explicit leave forfeits immediately and invalidates the old seat', async (t) => {
  const { start } = await fixture(t)
  const { white, black, code, guest } = await start()
  await send(black, 'leave', {})
  await stateWhen(white, (s) => s.status === 'finished')
  assert.deepEqual(white.state.result, { winner: 'w', reason: 'Resignation' })
  await rejected(black, 'resume', { code, token: guest.token })
})

test('server preserves repetition history and draws the third occurrence', async (t) => {
  const { start } = await fixture(t)
  const { white, black } = await start()
  await play(white, black, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8')
  assert.deepEqual(white.state.result, { winner: null, reason: 'Threefold repetition' })
})

test('server validates promotion choices and accepts an underpromotion', async (t) => {
  const { start } = await fixture(t)
  const { white, black, gameId } = await start()
  await play(white, black, 'a2a4 h7h5 a4a5 h5h4 a5a6 h4h3 a6b7 h3g2')
  const promote = { gameId, ply: 8, from: 'b7', to: 'a8' }
  await rejected(white, 'move', promote)
  await rejected(white, 'move', { ...promote, promotion: 'k' })
  await play(white, black, 'b7a8n')
  assert.equal(new Chess(black.state.fen).get('a8').type, 'n')
})

test('en passant and castling send complete resulting positions to both players', async (t) => {
  const { start } = await fixture(t)
  const { white, black } = await start()
  await play(white, black, 'e2e4 a7a6 e4e5 d7d5 e5d6')
  assert.equal(new Chess(black.state.fen).get('d5'), undefined)
  await play(white, black, 'e7d6 g1f3 g8f6 f1e2 f8e7 e1g1 e8g8')
  const game = new Chess(white.state.fen)
  for (const rank of ['1', '8']) {
    assert.equal(game.get('f' + rank).type, 'r')
    assert.equal(game.get('g' + rank).type, 'k')
    assert.equal(game.get('h' + rank), undefined)
  }
  assert.deepEqual(white.state.history.slice(-2), ['O-O', 'O-O'])
})

test('a waiting room survives a brief host reconnect and expires after grace', async (t) => {
  let now = 0
  const { connect } = await fixture(t, { now: () => now })
  const host = await connect()
  const { token, state } = await send(host, 'create', { time: '5+0' })
  const code = state.code
  const replacement = await connect()
  const replaced = once(host, 'disconnect')
  await send(replacement, 'resume', { token, code })
  await replaced
  assert.equal(replacement.state.status, 'waiting')
  replacement.disconnect()
  const joining = await connect()
  // Consume an acknowledgement from the same server before advancing its test clock.
  const offline = await request(joining, 'join', { code })
  assert.match(offline.error, /offline/)
  now = 61_000
  const expired = await request(joining, 'resume', { token, code })
  assert.match(expired.error, /expired/)
})

test('input validation and event rate limits apply before room allocation', async (t) => {
  const { connect } = await fixture(t)
  const client = await connect()
  await rejected(client, 'create', { time: '999+999' })
  await rejected(client, 'join', { code: [] })
  for (let i = 0; i < 38; i++) await rejected(client, 'create', null)
  const reply = await request(client, 'create', { time: '1+0' })
  assert.match(reply.error, /Too many/)
})
