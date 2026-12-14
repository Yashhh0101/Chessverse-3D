import { Howl, Howler } from 'howler'
import { usePreferences } from '../store/preferences'
import { cues } from './audio/cues'

type GameSound = 'select' | 'move' | 'capture' | 'check' | 'mate' | 'start' | 'win' | 'lose' | 'draw'
type Cue = keyof typeof cues
let activated = false
let installed = false
let actions: Howl | undefined
let music: Howl | undefined
let pending: { cue: Cue; at: number } | undefined
let moves = 0,
  captures = 0
const level = (percent: number) => Math.max(0, Math.min(100, percent)) / 100

function mix() {
  if (!activated) return
  const settings = usePreferences.getState()
  const silent = settings.muted || !settings.master || document.hidden
  Howler.volume(level(settings.master))
  Howler.mute(silent)
  if (!silent && settings.effects && !actions) {
    actions = new Howl({
      src: ['/audio/cues.wav'],
      sprite: cues,
      volume: level(settings.effects),
      onload() {
        actions?.volume(level(usePreferences.getState().effects))
        // Keep the newest cue only. A slow asset fetch must never cause a burst.
        const last = pending
        pending = undefined
        if (last && performance.now() - last.at < 400) play(last.cue)
      },
    })
  }
  if (actions?.state() === 'loaded') actions.volume(level(settings.effects))
  if (silent || !settings.music) {
    if (music?.playing()) music.pause()
    return
  }
  // The score is optional. Fetch and decode only when its channel is enabled.
  music ??= new Howl({
    src: ['/audio/nocturne.wav'],
    loop: true,
    volume: level(settings.music),
    onload: mix,
  })
  if (music.state() === 'loaded') {
    music.volume(level(settings.music))
    if (!music.playing()) music.play()
  }
}

function play(cue: Cue) {
  const { muted, master, effects } = usePreferences.getState()
  if (!actions || muted || !master || !effects || document.hidden) return
  if (actions.state() === 'loaded') actions.play(cue)
  else if (cue !== 'hover') pending = { cue, at: performance.now() }
}

export function sound(name: GameSound) {
  if (name === 'move') return play((['move0', 'move1', 'move2'] as const)[moves++ % 3])
  if (name === 'capture') return play((['capture0', 'capture1'] as const)[captures++ % 2])
  play(name)
}

function buttonFor(event: Event) {
  return event.target instanceof Element
    ? event.target.closest('button:enabled, a[href], [role="button"]:not([aria-disabled="true"])')
    : null
}

export function installAudio() {
  if (installed) return
  installed = true
  const listeners = new AbortController()
  const options = { capture: true, signal: listeners.signal }
  const activate = (event: Event) => {
    if (!event.isTrusted) return
    if (!activated) {
      activated = true
      mix()
    }
    if (Howler.ctx?.state === 'suspended') void Howler.ctx.resume().catch(() => {})
  }
  for (const event of ['pointerdown', 'keydown', 'touchend', 'click']) {
    document.addEventListener(event, activate, options)
  }
  document.addEventListener(
    'click',
    (event) => {
      if (buttonFor(event)) play('click')
    },
    options,
  )
  let hoverAt = -Infinity
  document.addEventListener(
    'pointerover',
    (event) => {
      if (event.pointerType !== 'mouse' || performance.now() - hoverAt < 110) return
      const button = buttonFor(event)
      if (!button || (event.relatedTarget instanceof Node && button.contains(event.relatedTarget)))
        return
      hoverAt = performance.now()
      play('hover')
    },
    options,
  )
  document.addEventListener('visibilitychange', mix, options)
  const unsubscribe = usePreferences.subscribe((s, prev) => {
    if (
      s.master !== prev.master ||
      s.music !== prev.music ||
      s.effects !== prev.effects ||
      s.muted !== prev.muted
    )
      mix()
  })
  if (import.meta.hot)
    import.meta.hot.dispose(() => {
      listeners.abort()
      unsubscribe()
      actions?.unload()
      music?.unload()
    })
}
