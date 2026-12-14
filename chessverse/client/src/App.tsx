import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Chess, type Square, type Move } from 'chess.js'
import { Crown, Handshake, Flag } from 'lucide-react'
import { Atmosphere, Header, Home, Loading, Dialog, type Page } from './components/Chrome'
import {
  Modes,
  Setup,
  Info,
  Preferences,
  defaults,
  modes,
  type Mode,
  type Config,
} from './components/Panels'
import { Match, nameOf, opposite } from './components/Match'
import { usePreferences } from './store/preferences'
import { Online, sessionKey, type Room } from './game/online'
import { LocalGame, type Coordinates } from './chess/local'
import { Stockfish } from './chess/ai'
import { sound } from './game/audio'
import './styles/play.css'

const Board = lazy(() => import('./three/Board'))
const demo = new Chess()
for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'd6']) demo.move(m)
const pages: Record<string, Page> = {
  modes: 'modes',
  guide: 'guide',
  about: 'about',
  settings: 'settings',
  new: 'setup',
  join: 'setup',
}
class GraphicsBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <div className="loading">
        <img src="/knight.svg" alt="" />
        <p>The 3D scene could not load. Check WebGL 2 and your connection.</p>
        <button className="primary" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    ) : (
      this.props.children
    )
  }
}
export default function App() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [, path, detail = ''] = pathname.split('/')
  const [loaded, setLoaded] = useState(false)
  const [reset, bump] = useState(0)
  const [config, configure] = useState<Config>(defaults)
  const [local, setLocal] = useState<LocalGame | null>(null)
  const [room, setRoom] = useState<Room | null>(null)
  const [connection, setConnection] = useState('')
  const [connecting, setConnecting] = useState(false)
  const online = useRef<Online | null>(null)
  const engine = useRef<Stockfish | null>(null)
  const [error, setError] = useState('')
  const [aiError, setAIError] = useState('')
  const [revision, setRevision] = useState(0)
  const [modal, setModal] = useState('')
  const [selected, select] = useState<Square | null>(null)
  const [flip, setFlip] = useState(false)
  const [promotion, promote] = useState<Coordinates | null>(null)
  const { angle, autoFlip } = usePreferences()
  const game = !!(local || room)
  const page: Page = game ? 'game' : pages[path] || 'home'
  const mode: Mode =
    path === 'join' || detail === 'online' ? 'online' : detail === 'local' ? 'local' : 'computer'
  const chess = useMemo(() => {
    if (!room) return local?.chess || demo
    const position = new Chess(room.startFen)
    for (const san of room.history) position.move(san)
    return position
  }, [room?.gameId, room?.fen, room?.history.length, local])
  const fen = chess.fen()
  const moves = useMemo(() => (game ? chess.history({ verbose: true }) : []), [chess, fen, game])
  const last = moves.at(-1)
  const result = room?.result || local?.result || null
  const turn = chess.turn()
  const bot = config.mode === 'computer'
  const computerTurn = bot && local && !result && config.color !== turn
  const allowed =
    game &&
    !result &&
    !computerTurn &&
    (!room || (!connection && room.you === turn && room.status === 'playing'))
  const movable = useMemo(
    () =>
      allowed
        ? chess
            .board()
            .flat()
            .filter((s) => s?.color === turn)
            .map((s) => s!.square)
        : [],
    [allowed, fen],
  )
  const legal = useMemo(
    () => (allowed && selected ? chess.moves({ square: selected, verbose: true }).map((m) => m.to) : []),
    [allowed, selected, fen],
  )
  const refresh = useCallback(() => setRevision((v) => v + 1), [])
  const orient = useCallback((b: boolean) => {
    setFlip(b)
    bump((r) => r + 1)
  }, [])
  const clean = () => {
    select(null)
    promote(null)
    setAIError('')
    setError('')
    setModal('')
  }
  function go(to: Page) {
    if (game) {
      setModal(to === 'settings' ? 'Settings' : 'Exit')
      return
    }
    online.current?.close()
    setConnecting(false)
    setError('')
    navigate(to === 'home' ? '/' : to === 'setup' ? '/new/computer' : '/' + to)
  }
  function leave() {
    engine.current?.cancel()
    online.current?.close(true)
    online.current = null
    setRoom(null)
    setLocal(null)
    clean()
    setConnection('')
    setConnecting(false)
    orient(false)
    navigate('/', { replace: true })
  }
  function connect(kind: 'create' | 'join' | 'resume', payload: Record<string, string>) {
    setConnecting(true)
    setError('')
    online.current?.close()
    let previous = ''
    const client = new Online(
      (state) => {
        if (previous !== state.gameId) {
          previous = state.gameId
          configure({ ...defaults, mode: 'online', time: state.time, color: state.you })
          clean()
          orient(state.you === 'b')
          sound('start')
          navigate('/room/' + state.code, { replace: true })
        }
        setRoom(state)
        setConnecting(false)
      },
      setConnection,
      (msg) => {
        setError(msg)
        setConnecting(false)
        if (kind === 'resume' && !previous) navigate('/join/' + payload.code, { replace: true })
      },
    )
    online.current = client
    client.enter(kind, payload)
  }
  useEffect(() => {
    if (!game && path === 'room') {
      const token = sessionStorage.getItem(sessionKey(detail))
      if (token) connect('resume', { code: detail, token })
      else navigate('/join/' + detail, { replace: true })
    }
    if (!game && page !== 'setup' && path !== 'room' && online.current) {
      online.current.close()
      online.current = null
      setConnecting(false)
    }
    if (game && pathname !== (room ? '/room/' + room.code : '/play')) {
      navigate(room ? '/room/' + room.code : '/play', { replace: true })
      setModal('Exit')
    }
  }, [pathname])
  useEffect(
    () => () => {
      online.current?.close()
      engine.current?.dispose()
    },
    [],
  )
  function play(c: Config) {
    clean()
    if (c.mode === 'online')
      return c.code ? connect('join', { code: c.code }) : connect('create', { time: c.time })
    const next = new LocalGame(c.time, c.fen)
    configure(c)
    setLocal(next)
    orient(c.mode === 'local' ? autoFlip && next.chess.turn() === 'b' : c.color === 'b')
    navigate('/play', { replace: true })
    sound('start')
  }
  useEffect(() => {
    select(null)
    promote(null)
    if (local && !bot && autoFlip) setFlip(turn === 'b')
    if (last)
      sound(
        chess.isCheckmate() ? 'mate' : chess.inCheck() ? 'check' : last.captured ? 'capture' : 'move',
      )
  }, [fen, local, room?.gameId])
  useEffect(() => {
    if (local && !bot && autoFlip) setFlip(local.chess.turn() === 'b')
  }, [autoFlip])
  useEffect(() => {
    if (!computerTurn || !local) return
    let stale = false
    engine.current ??= new Stockfish()
    const ai = engine.current
    const timer = setTimeout(
      async () => {
        try {
          const chosen = await ai.choose(chess, config.level, local.clocks()[turn])
          if (!stale) {
            if (!local.move(chosen) && !local.result) throw Error('Engine returned an invalid move.')
            refresh()
          }
        } catch (e) {
          if (!stale && (e as Error).name !== 'AbortError') setAIError((e as Error).message)
        }
      },
      config.time === '1+0' ? 90 : 300,
    )
    return () => {
      stale = true
      clearTimeout(timer)
      ai.cancel()
    }
  }, [computerTurn, local, fen, revision])
  useEffect(() => {
    if (!result) return
    promote(null)
    select(null)
    const timer = setTimeout(
      () => {
        setModal('Result')
        sound(
          result.winner === null
            ? 'draw'
            : config.mode === 'local' || result.winner === config.color
              ? 'win'
              : 'lose',
        )
      },
      result.reason === 'Checkmate' ? 1100 : 400,
    )
    return () => clearTimeout(timer)
  }, [result?.winner, result?.reason, local, room?.gameId])
  useEffect(() => {
    if (!error || !game) return
    const t = setTimeout(() => setError(''), 3800)
    return () => clearTimeout(t)
  }, [error, game])
  function commit(move: Coordinates) {
    if (!allowed) return
    select(null)
    promote(null)
    setError('')
    if (room) online.current?.action('move', room, move)
    else if (local) {
      local.move(move)
      refresh()
    }
  }
  function pick(s: Square | null, from = selected) {
    if (!allowed || !s) {
      select(null)
      return
    }
    if (movable.includes(s)) {
      select(s)
      sound('select')
      return
    }
    if (!from) return
    const m = chess.moves({ square: from, verbose: true }).find((m) => m.to === s)
    if (!m) {
      select(null)
      return
    }
    if (m.promotion) promote({ from, to: s })
    else commit({ from, to: s })
  }
  function notation(v: string) {
    try {
      const raw = v.trim()
      if (/^[a-h][27][a-h][18]$/.test(raw)) {
        const from = raw.slice(0, 2) as Square,
          to = raw.slice(2) as Square
        if (chess.moves({ square: from, verbose: true }).some((m) => m.to === to && m.promotion)) {
          promote({ from, to })
          return true
        }
      }
      const m: Move = new Chess(fen).move(raw)
      commit({ from: m.from, to: m.to, ...(m.promotion ? { promotion: m.promotion } : {}) })
      return true
    } catch {
      setError('Illegal move. Try a highlighted square or use notation like Nf3.')
      return false
    }
  }
  function action(id: string) {
    if (id === 'Flip board') orient(!flip)
    else if (id === 'Reset camera') bump((r) => r + 1)
    else if (id === 'Retry') {
      setAIError('')
      refresh()
    } else if ((id === 'Undo' || id === 'Redo') && local) {
      engine.current?.cancel()
      if (id === 'Undo') local.undo(bot && turn === config.color ? 2 : 1)
      else local.redo(bot ? 2 : 1)
      clean()
      refresh()
    } else setModal(id)
  }
  function confirm() {
    if (modal === 'Exit') return leave()
    if (modal === 'Restart') play(config)
    if (modal === 'Resign') {
      if (room) online.current?.action('resign', room)
      else {
        local?.resign(bot ? config.color : turn)
        refresh()
      }
    }
    setModal('')
  }
  const close = () => (game ? setModal('') : go('home'))
  const mineWon = result?.winner === config.color
  const title =
    result?.winner == null
      ? 'Draw'
      : config.mode === 'local'
        ? nameOf(result.winner) + ' wins'
        : mineWon
          ? 'Victory'
          : 'Defeat'
  const chosen = modal === 'Result' && result
  return (
    <main className={game ? 'playing' : 'landing'}>
      <Atmosphere />
      <Header
        page={page}
        go={go}
        mode={game ? modes.find((m) => m.key === config.mode)!.title : undefined}
      />
      <GraphicsBoundary>
        <div className="board-wrap">
          <Suspense fallback={null}>
            <Board
              hero={!game}
              {...{ chess, fen, selected, legal, movable, reset, flip, angle, last }}
              ended={!!result}
              onPick={pick}
              onReady={() => setLoaded(true)}
            />
          </Suspense>
        </div>
        {(!loaded || (connecting && path === 'room')) && <Loading />}
      </GraphicsBoundary>
      {!game ? (
        <Home go={go} reset={() => bump(reset + 1)} />
      ) : (
        <Match
          {...{ config, local, room, chess, result, moves, allowed, connection, aiError }}
          canUndo={!!local?.canUndo && (!bot || moves.some((m) => m.color === config.color))}
          canRedo={!!local?.canRedo && !result}
          flipped={flip}
          settings={action}
          notation={notation}
          timeout={refresh}
        />
      )}
      {page === 'modes' && <Modes close={close} choose={(m) => navigate('/new/' + m)} />}
      {page === 'setup' && (
        <Setup
          key={pathname}
          {...{ mode, error, connecting, play, close }}
          back={() => go('modes')}
          code={path === 'join' ? detail.toUpperCase().slice(0, 6) : ''}
        />
      )}
      {(page === 'settings' || modal === 'Settings') && <Preferences close={close} />}
      {(page === 'guide' || page === 'about') && (
        <Info about={page === 'about'} close={close} play={() => go('setup')} />
      )}
      {promotion && !result && (
        <Dialog title="Promote your pawn" close={() => promote(null)}>
          <div className="promotion">
            {['Queen', 'Rook', 'Bishop', 'Knight'].map((label, i) => (
              <button
                key={i}
                className="outline"
                onClick={() => commit({ ...promotion, promotion: 'qrbn'[i] })}
              >
                {label}
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {['Resign', 'Restart', 'Exit'].includes(modal) && (
        <Dialog title={modal + ' game?'} close={close}>
          <p>
            {modal === 'Resign'
              ? 'Your opponent will win by resignation.'
              : modal === 'Restart'
                ? 'Reset both clocks and return to the starting position?'
                : room?.status === 'playing'
                  ? 'Leaving this room will resign the game.'
                  : result
                    ? 'Export your PGN before leaving if you want a copy of this game.'
                    : 'Return to the main menu and close this game?'}
          </p>
          <div className="pair">
            <button className="outline" onClick={close}>
              Cancel
            </button>
            <button className="primary" onClick={confirm}>
              {modal}
            </button>
          </div>
        </Dialog>
      )}
      {chosen && (
        <Dialog title="Game over" close={close}>
          <motion.div
            className="result"
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5 }}
          >
            {!chosen.winner ? <Handshake /> : title === 'Defeat' ? <Flag /> : <Crown />}
            <h3>{title}</h3>
            <p>{chosen.reason}</p>
            {room?.rematch[opposite(room.you)] && <p>Your friend wants a rematch.</p>}
            <div className="pair">
              <button className="outline" onClick={close}>
                Review board
              </button>
              <button
                className="primary"
                disabled={
                  !!room &&
                  (room.rematch[room.you] || !room.connected[opposite(room.you)] || !!connection)
                }
                onClick={() => {
                  if (room) online.current?.action('rematch', room)
                  else play({ ...config, color: bot ? opposite(config.color) : 'w' })
                }}
              >
                {room && !room.connected[opposite(room.you)]
                  ? 'Friend offline'
                  : room?.rematch[room.you]
                    ? 'Requested'
                    : 'Rematch'}
              </button>
            </div>
            <button className="quiet mt-5" onClick={leave}>
              Main menu
            </button>
          </motion.div>
        </Dialog>
      )}
      {error && game && (
        <div role="alert" className="toast" onClick={() => setError('')}>
          {error}
        </div>
      )}
    </main>
  )
}
