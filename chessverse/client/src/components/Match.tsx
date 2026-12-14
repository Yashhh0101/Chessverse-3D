import { useState, useEffect, useRef } from 'react'
import type { Move, Color, Chess } from 'chess.js'
import {
  ArrowRight,
  Bot,
  UserRound,
  Flag,
  Undo2,
  Redo2,
  RefreshCw,
  FlipVertical2,
  Scan,
  Clipboard,
  Download,
  Check,
  Crown,
  Radio,
  WifiOff,
  Clock3,
} from 'lucide-react'
import { SoundButton } from './Chrome'
import { type Config, copy, Invite } from './Panels'
import type { Room } from '../game/online'
import { levels } from '../store/preferences'
import type { LocalGame, Outcome } from '../chess/local'
export const nameOf = (c: Color) => (c === 'w' ? 'White' : 'Black')
export const opposite = (c: Color): Color => (c === 'w' ? 'b' : 'w')
type MatchProps = {
  config: Config
  local: LocalGame | null
  room: Room | null
  chess: Chess
  result: Outcome | null
  moves: Move[]
  allowed: boolean
  flipped: boolean
  connection: string
  canUndo: boolean
  canRedo: boolean
  settings: (action: string) => void
  notation: (v: string) => boolean
  timeout: () => void
  aiError: string
}

function Clock({
  color,
  active,
  room,
  local,
  timeout,
}: {
  color: Color
  active: boolean
  room: Room | null
  local: LocalGame | null
  timeout: () => void
}) {
  const value = () =>
    room
      ? room.clocks[color] - (active ? performance.now() - room.received : 0)
      : local?.clocks()[color] || 0
  const [, tick] = useState(0)
  const unlimited = (local?.time || room?.time) === 'unlimited'
  useEffect(() => {
    if (!active || unlimited) return
    const id = setInterval(() => {
      if (local?.result) timeout()
      tick((n) => n + 1)
    }, 100)
    return () => clearInterval(id)
  }, [active, unlimited, local, timeout])
  const ms = Math.max(0, value())
  const secs = Math.ceil(ms / 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    <span className={'clock ' + (ms < 10000 && !unlimited ? 'urgent' : '')}>
      {unlimited
        ? '∞'
        : ms < 10000
          ? '0:' + pad(Math.floor(ms / 1000)) + '.' + Math.floor((ms % 1000) / 100)
          : pad(Math.floor(secs / 60)) + ':' + pad(secs % 60)}
    </span>
  )
}
function Player({ color, p }: { color: Color; p: MatchProps }) {
  const { config, room, result, moves, chess, local, timeout } = p
  const mine = color === config.color
  const bot = config.mode === 'computer' && !mine
  const active = !result && (!room || room.status === 'playing') && chess.turn() === color
  const removed = moves
    .filter((m) => m.color === color && m.captured)
    .map((m) => m.captured!)
    .sort()
  return (
    <div className={'player ' + (active ? 'active' : '')}>
      <div className={'avatar ' + color}>
        {bot ? <Bot /> : result?.winner === color ? <Crown /> : <UserRound />}
      </div>
      <div className="player-name">
        <strong>
          <i className={'side ' + color} />
          {bot
            ? 'Stockfish'
            : config.mode === 'local'
              ? nameOf(color)
              : mine
                ? 'You'
                : room?.status === 'waiting'
                  ? 'Waiting…'
                  : 'Friend'}
        </strong>
        {removed.length ? (
          <span className="captured" title={'Captured ' + removed.join(', ').toUpperCase()}>
            {removed.map((pc, i) => (
              <svg key={i} viewBox="0 0 22 24" aria-label={'Captured ' + pc}>
                <path fill="currentColor" d={icons[pc]} />
              </svg>
            ))}
          </span>
        ) : (
          <small>
            {bot
              ? levels[config.level - 1]
              : config.mode === 'local'
                ? 'Player ' + (color === 'w' ? '1' : '2')
                : nameOf(color)}
          </small>
        )}
      </div>
      <Clock color={color} {...{ active, local, room, timeout }} />
    </div>
  )
}
const icons: Record<string, string> = {
  p: 'M4 22v-3c3-2 4-4 4-7C1 8 8 1 11 2c5 0 8 7 3 10 1 3 1 5 4 7v3z',
  r: 'M3 22v-3l3-3V9L3 7V2h4v3h2V2h4v3h2V2h4v5l-3 2v7l3 3v3z',
  n: 'M3 22v-3q1-5 9-9l-6 2-3-3 5-6 5-2 1 3q6 3 5 18z',
  b: 'M4 22v-3l4-4v-3Q0 8 11 1l2 2-3 6 5-5q6 4-1 8v3l4 4v3z',
  q: 'M3 22v-3l3-2L1 4l6 6 4-9 4 9 6-6-5 13 3 2v3z',
}
function save(chess: Chess, result: Outcome | null, p: MatchProps) {
  const names = (c: Color) =>
    p.config.mode === 'local'
      ? nameOf(c)
      : p.config.color === c
        ? 'Player'
        : p.room
          ? 'Friend'
          : 'Stockfish'
  chess.setHeader('White', names('w'))
  chess.setHeader('Black', names('b'))
  chess.setHeader('Event', 'CHESSVERSE 3D')
  chess.setHeader(
    'Result',
    !result ? '*' : result.winner === 'w' ? '1-0' : result.winner === 'b' ? '0-1' : '1/2-1/2',
  )
  const text = p.local?.pgn() || chess.pgn()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }))
  a.download = 'Chessverse-' + (p.room?.code || p.config.mode) + '.pgn'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export function Match(p: MatchProps) {
  const { room, chess, moves, allowed, settings, result, connection, config } = p
  const [typed, setTyped] = useState('')
  const [copied, setCopied] = useState(false)
  const turn = chess.turn()
  const history = useRef<HTMLDivElement>(null!)
  useEffect(() => {
    history.current.scrollTop = history.current.scrollHeight
    setTyped('')
  }, [moves])
  const rows: { number: number; w?: string; b?: string }[] = []
  for (const m of moves) {
    const number = Number(m.before.split(' ')[5])
    if (rows.at(-1)?.number !== number) rows.push({ number })
    rows.at(-1)![m.color] = m.san
  }
  const waiting = room?.status === 'waiting'
  const remote = room && opposite(room.you)
  const status = result
    ? result.reason
    : waiting
      ? 'Waiting for a friend'
      : chess.inCheck()
        ? nameOf(turn) + ' in check'
        : config.mode === 'computer' && !allowed
          ? 'Stockfish is thinking…'
          : nameOf(turn) + ' to move'
  const button = (title: string, Icon: typeof Undo2, disabled = false) => (
    <button
      className="icon"
      aria-label={title}
      title={title}
      onClick={() => settings(title)}
      disabled={disabled}
    >
      <Icon />
    </button>
  )
  return (
    <>
      <aside className="hud">
        <div className="players">
          <Player color={p.flipped ? 'w' : 'b'} p={p} />
          <Player color={p.flipped ? 'b' : 'w'} p={p} />
        </div>
        <div className="sheet">
          <div className={'turn ' + (chess.inCheck() ? 'danger' : '')} role="status">
            <span className="pulse" />
            {status}
            {result ? (
              <button className="text-button" onClick={() => settings('Result')}>
                Result
              </button>
            ) : (
              <small>
                <Clock3 size={14} />
                {config.time === 'unlimited' ? '∞' : config.time}
              </small>
            )}
          </div>
          {room && (
            <div className="room-state">
              <Invite code={room.code} />
              <small>
                {connection || !room.connected[remote!] ? <WifiOff size={14} /> : <Radio size={14} />}
                {connection ||
                  (waiting
                    ? 'Share your code to start'
                    : room.connected[remote!]
                      ? 'Friend connected'
                      : 'Friend offline' +
                        (room.graceMs !== null
                          ? ' · ' + Math.ceil(room.graceMs / 1000) + 's to reconnect'
                          : ''))}
              </small>
              {result && room.rematch[remote!] && (
                <button className="text-button" onClick={() => settings('Result')}>
                  Rematch requested
                </button>
              )}
            </div>
          )}
          {p.aiError && (
            <button className="error-note" onClick={() => settings('Retry')}>
              {p.aiError} Retry
            </button>
          )}
          <div className="history-head">
            <h4>Moves</h4>
            <button
              title="Copy FEN"
              aria-label="Copy FEN"
              onClick={async () => {
                await copy(chess.fen())
                setCopied(true)
                setTimeout(() => setCopied(false), 1800)
              }}
            >
              {copied ? <Check size={15} /> : <Clipboard size={15} />}
              {copied ? 'Copied' : 'FEN'}
            </button>
            <button onClick={() => save(chess, result, p)} aria-label="Export PGN" title="Export PGN">
              <Download size={15} /> PGN
            </button>
          </div>
          <div className="history" ref={history}>
            {rows.length ? (
              rows.map((r) => (
                <div className="ply" key={r.number}>
                  <small>{r.number}.</small>
                  <span>{r.w || '…'}</span>
                  <span>{r.b}</span>
                </div>
              ))
            ) : (
              <div className="empty">No moves yet</div>
            )}
          </div>
          {!result && !waiting && (
            <form
              className="notation"
              onSubmit={(e) => {
                e.preventDefault()
                if (allowed && p.notation(typed)) setTyped('')
              }}
            >
              <input
                aria-label="Enter move"
                disabled={!allowed}
                autoComplete="off"
                placeholder={allowed ? 'Enter move, e.g. e4' : 'Waiting for opponent…'}
                value={typed}
                maxLength={12}
                onChange={(e) => setTyped(e.target.value)}
              />
              <button aria-label="Play move" disabled={!allowed || !typed}>
                <ArrowRight size={17} />
              </button>
            </form>
          )}
        </div>
        {!waiting && (
          <div className="match-end">
            <button onClick={() => settings(result ? 'Result' : 'Resign')} disabled={!!connection}>
              {result ? <RefreshCw size={15} /> : <Flag size={15} />}
              {result ? 'Rematch' : 'Resign'}
            </button>
          </div>
        )}
      </aside>
      <div className="board-tools">
        {!room && (
          <>
            {button('Undo', Undo2, !p.canUndo)}
            {button('Redo', Redo2, !p.canRedo)}
            {button('Restart', RefreshCw)}
            <span />
          </>
        )}
        {button('Flip board', FlipVertical2)}
        {button('Reset camera', Scan)}
        <SoundButton />
      </div>
    </>
  )
}
