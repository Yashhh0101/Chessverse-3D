import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { Chess, DEFAULT_POSITION } from 'chess.js'

const colors = ['w', 'b']
const other = (color) => (color === 'w' ? 'b' : 'w')
const expired = 'That room has expired. Create a new game.'
const archiveMs = 300_000
export const controls = new Set(['1+0', '2+1', '3+0', '5+0', '10+0', '15+10', '30+0', 'unlimited'])

export class InputError extends Error {}
export function requireInput(valid, message = 'Invalid request.') {
  if (!valid) throw new InputError(message)
}

function seat(socket) {
  return { socket, token: randomBytes(32).toString('base64url'), offlineAt: null, rematch: false }
}

function ending(game) {
  if (game.isCheckmate()) return { winner: other(game.turn()), reason: 'Checkmate' }
  if (game.isStalemate()) return { winner: null, reason: 'Stalemate' }
  if (game.isInsufficientMaterial()) return { winner: null, reason: 'Insufficient material' }
  if (game.isThreefoldRepetition()) return { winner: null, reason: 'Threefold repetition' }
  if (game.isDrawByFiftyMoves()) return { winner: null, reason: 'Fifty-move rule' }
}

// All state transitions run synchronously. The only source of elapsed time is the server.
export class Room {
  constructor(code, time, creator, { graceMs, now, record, remove }) {
    this.code = code
    this.time = time
    this.now = now
    this.graceMs = graceMs
    this.record = record
    this.remove = remove
    this.seats = { w: seat(creator), b: null }
    const [minutes, seconds] = time === 'unlimited' ? [0, 0] : time.split('+').map(Number)
    this.initial = minutes * 60_000
    this.increment = seconds * 1000
    this.reset('waiting')
  }

  reset(status) {
    this.gameId = randomUUID()
    this.game = new Chess()
    this.history = []
    this.status = status
    this.result = null
    this.clocks = { w: this.initial, b: this.initial }
    this.since = this.now()
    for (const s of Object.values(this.seats)) if (s) s.rematch = false
  }

  color(socket) {
    const color = colors.find((c) => this.seats[c]?.socket === socket)
    requireInput(color, 'Reconnect to the room first.')
    return color
  }

  join(socket) {
    requireInput(this.status === 'waiting', 'That room is full.')
    requireInput(this.seats.w.socket, 'The host is offline. Try again shortly.')
    this.seats.b = seat(socket)
    this.status = 'playing'
    this.since = this.now()
  }

  resume(socket, token) {
    requireInput(typeof token === 'string' && /^[\w-]{43}$/.test(token))
    const s = Object.values(this.seats).find(
      (player) => player?.token && timingSafeEqual(Buffer.from(player.token), Buffer.from(token)),
    )
    requireInput(s, 'Your seat is no longer available.')
    const previous = s.socket
    s.socket = socket
    s.offlineAt = null
    return previous
  }

  disconnect(socket, leaving, now) {
    const color = this.color(socket)
    const player = this.seats[color]
    if (leaving && this.status === 'playing')
      this.finish({ winner: other(color), reason: 'Resignation' }, now)
    player.socket = null
    player.offlineAt = now
    player.rematch = false
    if (leaving) player.token = null
    if (Object.values(this.seats).every((s) => !s?.token)) this.dispose()
    else this.publish()
  }

  action(socket, event, data, now) {
    const color = this.color(socket)
    requireInput(data.gameId === this.gameId, 'This game has changed.')
    if (event === 'rematch') {
      requireInput(this.status === 'finished', 'The current game is still in progress.')
      requireInput(this.seats[other(color)].socket, 'The other player is offline.')
      this.seats[color].rematch = true
      if (this.seats[other(color)].rematch) {
        this.seats = { w: this.seats.b, b: this.seats.w }
        this.reset('playing')
      }
      return
    }
    requireInput(this.status === 'playing', 'The game is not in progress.')
    if (event === 'resign') {
      this.finish({ winner: other(color), reason: 'Resignation' }, now)
      return
    }
    requireInput(data.ply === this.history.length, 'That move is out of date.')
    requireInput(this.game.turn() === color, 'Wait for your turn.')
    const { from, to, promotion } = data
    requireInput([from, to].every((square) => typeof square === 'string' && /^[a-h][1-8]$/.test(square)))
    const promotes = this.game.get(from)?.type === 'p' && /[18]$/.test(to)
    requireInput(
      promotes ? ['q', 'r', 'b', 'n'].includes(promotion) : promotion === undefined,
      'Invalid promotion.',
    )
    let move
    try {
      move = this.game.move({ from, to, promotion })
    } catch {
      throw new InputError('Illegal move.')
    }
    this.history.push(move.san)
    if (this.initial) this.clocks[color] += this.increment - (now - this.since)
    this.since = now
    const result = ending(this.game)
    if (result) this.finish(result, now)
  }

  remaining(now) {
    const times = { ...this.clocks }
    if (this.initial && this.status === 'playing') times[this.game.turn()] -= now - this.since
    return { w: Math.max(0, Math.ceil(times.w)), b: Math.max(0, Math.ceil(times.b)) }
  }

  finish(result, now) {
    this.clocks = this.remaining(now)
    this.result = result
    this.status = 'finished'
    this.game.setHeader(
      'Result',
      result.winner === null ? '1/2-1/2' : result.winner === 'w' ? '1-0' : '0-1',
    )
    this.game.setHeader('Event', 'Chessverse 3D')
    this.record({
      gameId: this.gameId,
      time: this.time,
      result,
      playedAt: new Date(),
      pgn: this.game.pgn(),
      fen: this.game.fen(),
      clocks: this.clocks,
    })
  }

  deadlines() {
    const offlineAt = Object.values(this.seats)
      .filter((s) => s && !s.socket)
      .map((s) => s.offlineAt)
    const grace = this.status === 'finished' ? Infinity : Math.min(...offlineAt) + this.graceMs
    const flag =
      this.initial && this.status === 'playing' ? this.since + this.clocks[this.game.turn()] : Infinity
    const archive =
      this.status === 'finished' && offlineAt.length === 2
        ? Math.max(...offlineAt) + archiveMs
        : Infinity
    return { grace, flag, archive }
  }

  // Reconcile deadlines on every command too, including packets arriving before a delayed timer.
  reconcile(now = this.now()) {
    const { grace, flag, archive } = this.deadlines()
    if (archive <= now || (this.status === 'waiting' && grace <= now)) {
      this.dispose()
      return false
    }
    if (flag <= now && flag <= grace) {
      const winner = other(this.game.turn())
      const canMate = this.game
        .board()
        .flat()
        .some((p) => p?.color === winner && p.type !== 'k')
      this.finish(
        canMate
          ? { winner, reason: 'Timeout' }
          : { winner: null, reason: 'Timeout with insufficient material' },
        flag,
      )
      this.publish()
    } else if (grace <= now) {
      const winner = colors.find((c) => this.seats[c].socket) ?? null
      this.finish({ winner, reason: 'Abandonment' }, grace)
      this.publish()
    }
    return true
  }

  snapshot(you) {
    const now = this.now()
    const { grace } = this.deadlines()
    const { w, b } = this.seats
    return {
      code: this.code,
      gameId: this.gameId,
      you,
      time: this.time,
      startFen: DEFAULT_POSITION,
      fen: this.game.fen(),
      history: this.history.slice(),
      turn: this.game.turn(),
      clocks: this.remaining(now),
      status: this.status,
      result: this.result,
      connected: { w: !!w.socket, b: !!b?.socket },
      rematch: { w: w.rematch, b: !!b?.rematch },
      graceMs: Number.isFinite(grace) ? Math.max(0, Math.ceil(grace - now)) : null,
    }
  }

  publish() {
    for (const c of colors) this.seats[c]?.socket?.emit('state', this.snapshot(c))
    this.schedule()
  }

  schedule() {
    clearTimeout(this.timer)
    const { grace, flag, archive } = this.deadlines()
    const heartbeat = this.status === 'playing' ? 3000 : Infinity
    const delay = Math.min(heartbeat, Math.min(grace, flag, archive) - this.now())
    if (Number.isFinite(delay)) {
      this.timer = setTimeout(
        () => {
          if (!this.reconcile()) return
          if (this.status === 'playing') this.publish()
          else this.schedule() // Handle a cleanup timer that woke before its deadline.
        },
        Math.max(1, Math.ceil(delay)),
      ).unref()
    }
  }

  dispose() {
    clearTimeout(this.timer)
    this.remove()
  }
}

export { expired }
