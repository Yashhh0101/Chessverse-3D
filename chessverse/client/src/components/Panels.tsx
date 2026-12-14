import { useState } from 'react'
import {
  Bot,
  Users,
  Globe,
  ChevronRight,
  ArrowRight,
  Lightbulb,
  Clock3,
  Check,
  Copy,
  Link,
  MousePointer2,
  Move3D,
  ShieldCheck,
  BookOpen,
} from 'lucide-react'
import {
  type Settings,
  initial,
  usePreferences,
  controls,
  controlNames,
  levels,
} from '../store/preferences'
import { Dialog, ThemePicker } from './Chrome'
import { parsePosition } from '../chess/local'
import type { Color } from 'chess.js'
import type { Difficulty } from '../chess/ai'
export type Mode = 'computer' | 'local' | 'online'
export type Config = {
  mode: Mode
  color: Color
  time: string
  level: Difficulty
  fen?: string
  code?: string
}
export const defaults: Config = { mode: 'computer', level: 3, color: 'w', time: '10+0' }
export const modes = [
  {
    key: 'computer',
    title: 'Play vs Computer',
    description: 'Take on Stockfish at one of five levels.',
    icon: Bot,
  },
  {
    key: 'local',
    title: 'Local Multiplayer',
    description: 'Share this board and take turns on one device.',
    icon: Users,
  },
  {
    key: 'online',
    title: 'Online Multiplayer',
    description: 'Create a private room or join with a code.',
    icon: Globe,
  },
] as const
export function Modes({ close, choose }: { close: () => void; choose: (mode: Mode) => void }) {
  return (
    <Dialog title="Game Modes" close={close}>
      <div className="mode-list">
        {modes.map(({ key, title, icon: Icon, description }) => (
          <button key={key} onClick={() => choose(key)}>
            <Icon />
            <div>
              <strong>{title}</strong>
              <p>{description}</p>
            </div>
            <ChevronRight size={19} />
          </button>
        ))}
      </div>
    </Dialog>
  )
}
function Choices({
  options,
  value,
  change,
  label,
}: {
  options: string[]
  value: number
  change: (v: number) => void
  label: string
}) {
  return (
    <div className="choices" role="group" aria-label={label}>
      {options.map((name, i) => (
        <button key={i} aria-pressed={i === value} onClick={() => change(i)}>
          {name}
        </button>
      ))}
    </div>
  )
}
export function Setup({
  mode,
  code,
  back,
  close,
  play,
  error,
  connecting,
}: {
  mode: Mode
  code: string
  back: () => void
  close: () => void
  play: (c: Config) => void
  error: string
  connecting: boolean
}) {
  const [level, setLevel] = useState<Difficulty>(3)
  const [side, setSide] = useState<Color>('w')
  const [time, setTime] = useState('10+0')
  const [join, setJoin] = useState(code ? 1 : 0)
  const [room, setRoom] = useState(code)
  const [fen, setFen] = useState('')
  const [invalid, setInvalid] = useState('')
  const online = mode === 'online'
  const joining = online && join === 1
  function submit() {
    let start
    if (fen.trim() && !online) {
      try {
        start = parsePosition(fen).fen()
      } catch (e) {
        setInvalid((e as Error).message)
        return
      }
    }
    play({ mode, level, color: side, time, code: joining ? room : undefined, fen: start })
  }
  return (
    <Dialog title={modes.find((m) => m.key === mode)!.title} close={close} back={back}>
      <fieldset disabled={connecting} className="stack">
        {online && (
          <Choices
            label="Room type"
            options={['Create room', 'Join room']}
            value={join}
            change={setJoin}
          />
        )}
        {mode === 'computer' && (
          <>
            <div>
              <h4>Difficulty</h4>
              <Choices
                label="Difficulty"
                options={levels}
                value={level - 1}
                change={(i) => setLevel((i + 1) as Difficulty)}
              />
            </div>
            <div>
              <h4>Play as</h4>
              <div className="choices">
                {(['w', 'b'] as const).map((c) => (
                  <button key={c} aria-pressed={c === side} onClick={() => setSide(c)}>
                    <i className={'side ' + c} />
                    {c === 'w' ? 'White' : 'Black'}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
        {mode === 'local' && <Switch label="Rotate after each turn" field="autoFlip" />}
        {joining ? (
          <label>
            <h4>Room code</h4>
            <input
              aria-label="Room code"
              className="room-input"
              value={room}
              placeholder="ABC123"
              maxLength={6}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && room.length === 6) submit()
              }}
              onChange={(e) => setRoom(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            />
          </label>
        ) : (
          <div>
            <h4>
              <Clock3 size={15} /> Time control
            </h4>
            <div className="time-grid">
              {controls.map((t, i) => (
                <button key={t} aria-pressed={t === time} onClick={() => setTime(t)}>
                  {i === 7 ? '∞' : t}
                  <small>{controlNames[i]}</small>
                </button>
              ))}
            </div>
          </div>
        )}
        {online ? (
          <p className="muted">
            {joining
              ? 'Enter the six-character code from your friend. You play Black.'
              : 'You play White. Your clock starts when your friend joins the room.'}
          </p>
        ) : (
          <details>
            <summary>Custom starting position</summary>
            <input
              className="fen"
              placeholder="Paste a FEN position"
              aria-label="Starting FEN"
              value={fen}
              onChange={(e) => {
                setFen(e.target.value)
                setInvalid('')
              }}
              maxLength={160}
            />
          </details>
        )}
        {(invalid || error) && <p role="alert">{invalid || error}</p>}
        <button
          className="primary w-full"
          onClick={submit}
          disabled={connecting || (joining && room.length !== 6)}
        >
          {connecting
            ? 'Connecting…'
            : joining
              ? 'Join Game'
              : online
                ? 'Create Private Room'
                : 'Start Game'}
          <ArrowRight size={18} />
        </button>
      </fieldset>
    </Dialog>
  )
}
type Key<T> = { [K in keyof Settings]: Settings[K] extends T ? K : never }[keyof Settings]
function Switch({ field, label }: { field: Key<boolean>; label: string }) {
  const s = usePreferences()
  return (
    <label className="setting">
      {label}
      <button
        type="button"
        className="switch"
        role="switch"
        aria-checked={s[field]}
        aria-label={label}
        onClick={() => s.set({ [field]: !s[field] })}
      >
        <i />
      </button>
    </label>
  )
}
function Slider({
  field,
  label,
  min = 0,
  max = 100,
}: {
  field: Key<number>
  label: string
  min?: number
  max?: number
}) {
  const s = usePreferences()
  return (
    <label className="setting range">
      {label}
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        value={s[field]}
        onChange={(e) => s.set({ [field]: +e.target.value })}
      />
      <b>
        {s[field]}
        {field === 'angle' ? '°' : '%'}
      </b>
    </label>
  )
}
function Select({ field, label, options }: { field: Key<string>; label: string; options: string[] }) {
  const s = usePreferences()
  return (
    <label className="setting">
      {label}
      <select value={s[field]} onChange={(e) => s.set({ [field]: e.target.value })}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  )
}
export function Preferences({ close }: { close: () => void }) {
  const [tab, change] = useState(0)
  const quality = ['Low', 'Medium', 'High', 'Ultra']
  return (
    <Dialog title="Settings" close={close}>
      <Choices label="Settings" value={tab} change={change} options={['Board', 'Graphics', 'Audio']} />
      <div className="settings">
        {tab === 0 ? (
          <>
            <ThemePicker compact />
            <Select label="Piece finish" field="pieces" options={['Imperial', 'Rosewood', 'Platinum']} />
            <Switch field="coordinates" label="Board coordinates" />
            <Switch field="hints" label="Legal move hints" />
            <Switch field="autoFlip" label="Rotate in local multiplayer" />
          </>
        ) : tab === 1 ? (
          <>
            <Select label="Graphics quality" field="graphics" options={quality} />
            <Select label="Shadow quality" field="shadows" options={['Off', ...quality]} />
            <Slider field="ambient" label="Ambient light" />
            <Slider field="angle" label="Playing angle" min={28} max={89} />
            <Select label="Animation speed" field="speed" options={['Slow', 'Normal', 'Fast']} />
            <Switch field="adaptive" label="Adaptive resolution" />
          </>
        ) : (
          <>
            <Switch field="muted" label="Mute all sounds" />
            <Slider field="master" label="Master volume" />
            <Slider field="effects" label="Sound effects" />
            <Slider field="music" label="Ambient music" />
            <p>Set music above zero to play the original piano score.</p>
          </>
        )}
      </div>
      <div className="flex items-center justify-between gap-4">
        <button className="quiet" onClick={() => usePreferences.getState().set(initial)}>
          Restore defaults
        </button>
        <button className="primary" onClick={close}>
          Done
        </button>
      </div>
    </Dialog>
  )
}
export function Info({ about, close, play }: { about: boolean; close: () => void; play: () => void }) {
  return (
    <Dialog title={about ? 'About Chessverse' : 'How to Play'} close={close}>
      {about ? (
        <div className="story">
          <img src="/knight.svg" className="mx-auto my-6 w-20" alt="" />
          <p>
            Chessverse 3D brings a custom Staunton set to your screen. Play across the table, invite a
            friend to a private match or test yourself against Stockfish.
          </p>
          <p>
            Three.js renders the board. Chess.js checks each move, and Stockfish 17.1 runs on your
            device. Online rooms use temporary player sessions.
          </p>
          <a href="/engine/NOTICE.txt" target="_blank" rel="noreferrer">
            Engine credits and licenses ↗
          </a>
        </div>
      ) : (
        <div className="story">
          {(
            [
              [
                ShieldCheck,
                'Win by checkmate',
                'Attack the opposing king so it has no legal escape. White moves first. A king cannot move into check.',
              ],
              [
                MousePointer2,
                'Make a move',
                'Select a piece, then a highlighted square, or drag it there. You can also type a move like e4 or g1f3 below the move list.',
              ],
              [
                Move3D,
                'Look around',
                'Drag an empty square to orbit. Scroll or pinch to zoom, and right-drag or Shift-drag to pan. Reset restores the playing angle.',
              ],
              [
                Clock3,
                'Watch the clock',
                'In 2+1, each player starts with two minutes and gains one second per move. Clocks continue while menus are open.',
              ],
              [
                Lightbulb,
                'Special moves',
                'Castle by moving the king two squares. Capture en passant immediately after a neighboring pawn advances two squares. Choose a new piece when a pawn reaches the last rank.',
              ],
            ] as const
          ).map(([Icon, title, desc]) => (
            <section key={title}>
              <Icon />
              <div>
                <strong>{title}</strong>
                <p>{desc}</p>
              </div>
            </section>
          ))}
          <details>
            <summary>
              <BookOpen size={16} /> Piece movements
            </summary>
            <p>
              Rooks move along ranks and files. Bishops move diagonally. Queens combine both. Kings move
              one square. Knights jump two squares in one direction and one across. Pawns move forward
              one, or two on their first move, and capture diagonally forward.
            </p>
          </details>
        </div>
      )}
      <button onClick={play} className="primary w-full mt-6">
        Play Now <ArrowRight size={18} />
      </button>
    </Dialog>
  )
}
export async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value)
  } catch {
    const field = document.createElement('textarea')
    field.value = value
    ;(document.querySelector('dialog[open]') || document.body).appendChild(field)
    field.select()
    const ok = document.execCommand('copy')
    field.remove()
    if (!ok) window.prompt('Copy to clipboard', value)
  }
}
export function Invite({ code }: { code: string }) {
  const [copied, setCopied] = useState('')
  async function handle(type: string) {
    await copy(type === 'code' ? code : location.origin + '/join/' + code)
    setCopied(type)
    setTimeout(() => setCopied(''), 1800)
  }
  return (
    <div className="invite">
      <button title="Copy room code" onClick={() => handle('code')}>
        {code}
        {copied === 'code' ? <Check size={15} /> : <Copy size={15} />}
      </button>
      <button onClick={() => handle('link')}>
        <Link size={15} />
        {copied === 'link' ? 'Copied' : 'Copy invite'}
      </button>
    </div>
  )
}
