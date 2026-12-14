import { io } from 'socket.io-client'
import type { Color } from 'chess.js'
import type { Coordinates, Outcome } from '../chess/local'
export type Room = {
  code: string
  gameId: string
  you: Color
  time: string
  startFen: string
  fen: string
  history: string[]
  turn: Color
  clocks: Record<Color, number>
  status: 'waiting' | 'playing' | 'finished'
  connected: Record<Color, boolean>
  rematch: Record<Color, boolean>
  result: Outcome | null
  graceMs: number | null
  received: number
}
type Reply = { ok: true; token: string; state: Room } | { ok: false; error: string }
export const sessionKey = (code: string) => 'chessverse.room.' + code

export class Online {
  private socket = io({ autoConnect: false, forceNew: true, timeout: 6500 })
  private session?: { code: string; token: string }
  private closed = false
  constructor(
    private update: (state: Room) => void,
    private status: (message: string) => void,
    private error: (e: string) => void,
  ) {}
  enter(kind: 'create' | 'join' | 'resume', payload: Record<string, string>) {
    const s = this.socket
    const fail = (message: string) => {
      this.error(message)
      this.status(this.session ? 'Room disconnected' : '')
      s.disconnect()
    }
    s.on('connect_error', () => {
      if (!this.session) fail('Cannot reach the room server. Check the connection and try again.')
    })
    s.on('disconnect', (reason) => {
      if (this.closed || reason === 'io client disconnect') return
      if (reason === 'io server disconnect') return fail('This seat has been opened in another tab.')
      this.status('Reconnecting…')
    })
    s.on('state', (state: Room) => {
      if (this.session && !this.closed) this.update({ ...state, received: performance.now() })
    })
    s.on('connect', () => {
      s.timeout(8000).emit(
        this.session ? 'resume' : kind,
        this.session || payload,
        (err: unknown, reply: Reply) => {
          if (this.closed) return
          if (err) return fail('Room server timed out.')
          if (!reply.ok) return fail(reply.error)
          this.session = { code: reply.state.code, token: reply.token }
          sessionStorage.setItem(sessionKey(reply.state.code), reply.token)
          this.status('')
          this.update({ ...reply.state, received: performance.now() })
        },
      )
    })
    s.connect()
  }
  action(type: 'move' | 'rematch' | 'resign', state: Room, move?: Coordinates) {
    if (!this.socket.connected) return this.error('Waiting for the room connection.')
    this.socket
      .timeout(5000)
      .emit(
        type,
        { gameId: state.gameId, ...(move ? { ...move, ply: state.history.length } : {}) },
        (e: unknown, r: Reply) => {
          if (e) this.error('No confirmation received. Check your connection.')
          else if (!r.ok) this.error(r.error)
        },
      )
  }
  close(leave = false) {
    this.closed = true
    const s = this.socket
    if (this.session && leave) {
      sessionStorage.removeItem(sessionKey(this.session.code))
      if (s.connected) {
        s.timeout(1500).emit('leave', {}, () => s.disconnect())
        return
      }
    }
    s.disconnect()
  }
}
