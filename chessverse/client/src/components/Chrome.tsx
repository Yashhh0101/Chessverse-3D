import { useEffect, useRef } from 'react'
import {
  Volume2,
  VolumeX,
  Settings2,
  Settings,
  X,
  RotateCcw,
  Mouse,
  Play,
  Swords,
  LayoutGrid,
  ArrowLeft,
} from 'lucide-react'
import { themes, usePreferences } from '../store/preferences'

export function Atmosphere() {
  const canvas = useRef<HTMLCanvasElement>(null!)
  useEffect(() => {
    const ctx = canvas.current.getContext('2d')!
    let n = 47
    const rand = () => {
      n = (Math.imul(1664525, n) + 1013904223) >>> 0
      return n / 4294967296
    }
    const map = Float32Array.from({ length: 65536 }, () => rand() - 0.5)
    const noise = (x: number, y: number) => {
      const i = Math.floor(x),
        j = Math.floor(y),
        key = (i + j * 256) & 65535
      let a = x - i,
        b = y - j
      a *= a * (3 - 2 * a)
      b *= b * (3 - 2 * b)
      return (
        ((1 - a) * map[key] + a * map[(key + 1) & 65535]) * (1 - b) +
        ((1 - a) * map[(key + 256) & 65535] + a * map[(key + 257) & 65535]) * b
      )
    }
    const img = ctx.createImageData(1280, 800)
    for (let y = 0; y < 800; y++)
      for (let x = 0; x < 1280; x++) {
        const u = x / 1280,
          v = y / 800
        let f = 0
        for (let k = 1; k <= 128; k *= 2)
          f += noise(u * k * 6 + v * k * 2, v * k * 4) / Math.pow(k, 0.69)
        const beam = u + v * 0.27
        const ray = 0.6 + noise(beam * 15, 2) * 0.43 + noise(beam * 45, 15) * 0.075
        const light = Math.exp(-(((u - 0.71) / 0.37) ** 2 + ((v - 0.4) / 0.43) ** 2))
        const glow = light * (0.85 - v * 0.36 + f * 0.68) * ray * 170
        const ground = Math.max(0, Math.min(1, (v - 0.45) * 7)) * (1 - v) * 1.8
        const floor = (noise(u * 20, v * 60) * 8 + noise(u * 60, v * 240) * 10 + f * 24 + 52) * ground
        const i = (x + y * 1280) * 4
        const grain = (rand() - 0.5) * (4 + ground * 14)
        const lum = (glow + floor) * (0.12 + 0.88 * Math.min(1, u * 1.5)) + grain
        img.data.set([10 + lum, 10 + lum * 0.75, 11 + lum * 0.49, 255], i)
      }
    ctx.putImageData(img, 0, 0)
    for (let i = 0; i < 460; i++) {
      const x = rand() * 1280,
        y = rand() * 720
      if (x < 480 && rand() < 0.87) continue
      const r = rand() ** 6 * 3 + 0.32
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.shadowColor = '#ffa647'
      ctx.shadowBlur = r * 5
      ctx.fillStyle = 'rgba(255,194,97,' + (rand() * 0.72 + 0.15) / Math.max(1, r) + ')'
      ctx.fill()
    }
  }, [])
  return (
    <div className="ambience" aria-hidden>
      <canvas ref={canvas} width={1280} height={800} />
      {Array.from({ length: 42 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 147.1) % 77) + 22 + '%',
            top: ((i * 81.32) % 95) + '%',
            animationDelay: -i * 0.92 + 's',
            animationDuration: 6 + (i % 9) + 's',
          }}
        />
      ))}
    </div>
  )
}
export function Brand({ action }: { action: () => void }) {
  return (
    <button className="brand" onClick={action} aria-label="Chessverse home">
      <img src="/knight.svg" alt="" />
      Chessverse <b>3D</b>
    </button>
  )
}
export function SoundButton() {
  const muted = usePreferences((s) => s.muted)
  return (
    <button
      className="icon"
      title={muted ? 'Unmute' : 'Mute'}
      aria-label={muted ? 'Unmute' : 'Mute'}
      onClick={() => usePreferences.getState().set({ muted: !muted })}
    >
      {muted ? <VolumeX /> : <Volume2 />}
    </button>
  )
}
export type Page = 'home' | 'modes' | 'guide' | 'about' | 'settings' | 'setup' | 'game'
const nav = [
  ['home', 'Home'],
  ['modes', 'Game Modes'],
  ['guide', 'How to Play'],
  ['about', 'About'],
] as const
export function Header({ page, go, mode }: { page: Page; go: (p: Page) => void; mode?: string }) {
  return (
    <header>
      <Brand action={() => go('home')} />
      {mode ? (
        <div className="game-title">
          <Swords size={18} />
          {mode}
        </div>
      ) : (
        <nav>
          {nav.map(([key, name]) => (
            <button
              key={key}
              className={key === page || (key === 'modes' && page === 'setup') ? 'active' : ''}
              onClick={() => go(key)}
            >
              {name}
            </button>
          ))}
        </nav>
      )}
      <div className="actions">
        <SoundButton />
        <span />
        <button className="icon" onClick={() => go('settings')} aria-label="Settings" title="Settings">
          <Settings />
        </button>
        {mode && (
          <button className="exit" onClick={() => go('home')}>
            <X size={17} /> <span>Exit</span>
          </button>
        )}
      </div>
    </header>
  )
}
export function ThemePicker({ compact = false }: { compact?: boolean }) {
  const { theme, set } = usePreferences()
  return (
    <div className={'theme-picker ' + (compact ? 'compact' : '')}>
      <div className="theme-label">
        {compact ? (
          'Board theme'
        ) : (
          <>
            <Settings2 size={16} /> Board theme
          </>
        )}{' '}
        <b>{themes[theme]}</b>
      </div>
      <div className="swatches">
        {themes.map((name, i) => (
          <button
            key={i}
            aria-label={name}
            title={name}
            aria-pressed={theme === i}
            onClick={() => set({ theme: i })}
          >
            <i />
          </button>
        ))}
      </div>
    </div>
  )
}
export function Home({ go, reset }: { go: (p: Page) => void; reset: () => void }) {
  return (
    <>
      <div className="hero">
        <div className="royal" aria-hidden>
          <span />
          <svg viewBox="0 0 44 32">
            <path fill="currentColor" d="M5 9l9 7L22 3l8 13 9-7-5 16H10zM10 27h24v2H10z" />
            <circle fill="currentColor" cx="5" cy="7" r="2" />
            <circle fill="currentColor" cx="22" cy="3" r="2" />
            <circle fill="currentColor" cx="39" cy="7" r="2" />
          </svg>
          <span />
        </div>
        <h1>
          The Game
          <br />
          <em>of Kings</em>
        </h1>
        <p>Challenge the computer or play with a friend in an immersive 3D chess experience.</p>
        <div className="hero-buttons">
          <button className="primary" onClick={() => go('setup')}>
            <Play size={17} fill="currentColor" />
            Play Now
          </button>
          <button className="outline" onClick={() => go('modes')}>
            <LayoutGrid size={18} />
            Game Modes
          </button>
        </div>
      </div>
      <div className="home-foot">
        <ThemePicker />
        <div className="rotate-help">
          <Mouse size={18} />
          <span>Drag to rotate</span>
          <button title="Reset camera" className="icon" aria-label="Reset camera" onClick={reset}>
            <RotateCcw />
          </button>
        </div>
      </div>
    </>
  )
}
export function Loading() {
  return (
    <div className="loading">
      <img src="/knight.svg" alt="" />
      <span>CHESSVERSE 3D</span>
      <i />
    </div>
  )
}
export function Dialog({
  title,
  close,
  back,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  back?: () => void
  children: React.ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null!)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="panel">
        <div className="dialog-head">
          {back && (
            <button aria-label="Back" onClick={back} className="icon">
              <ArrowLeft />
            </button>
          )}
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
