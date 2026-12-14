// Rebuild the two original PCM assets and the matching Howler sprite map with
// node client/src/game/audio/render.mjs. No samples or audio tools required.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const output = resolve(import.meta.dirname, '../../../public/audio')
mkdirSync(output, { recursive: true })
const tau = 2 * Math.PI
const hz = (note) => 440 * 2 ** ((note - 69) / 12)
let seed = 2026
const noise = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2147483648 - 1

function track(rate, seconds, loop = false) {
  const size = Math.round(rate * seconds)
  const left = new Float32Array(size)
  const right = new Float32Array(size)
  function add(start, duration, pan, voice) {
    const offset = Math.round(start * rate)
    const length = Math.round(duration * rate)
    const l = Math.sqrt(1 - pan),
      r = Math.sqrt(1 + pan)
    for (let i = 0; i < length; i++) {
      const j = (i + offset) % size
      if (!loop && i + offset >= size) break
      const signal = voice(i / rate) * Math.min(1, (length - i) / (rate * 0.012))
      left[j] += signal * l
      right[j] += signal * r
    }
  }
  // Brief aperiodic excitation, simulating the hammer or contact surface.
  function impact(at, weight, decay, pan) {
    let lo = 0,
      hi = 0
    add(at, 7 * decay, pan, (t) => {
      hi += 0.7 * (noise() - hi)
      lo += 0.14 * (hi - lo)
      return (hi - lo) * weight * Math.exp(-t / decay) * Math.min(1, t * 5000)
    })
  }
  function modes(start, base, gain, pan, partials, attack) {
    for (const [ratio, level, decay] of partials) {
      const speed = base * ratio * tau
      if (speed > rate * Math.PI * 0.91) continue
      const phase = noise() * Math.PI
      add(
        start,
        7 * decay,
        pan,
        (t) =>
          gain *
          level *
          Math.sin(t * speed + phase) *
          (1 - Math.exp(-t / attack)) *
          Math.exp(-t / decay),
      )
    }
  }
  function wood(at, pitch, gain, pan = 0) {
    impact(at, gain * 0.64, 0.004, pan)
    modes(
      at,
      pitch,
      gain,
      pan,
      [
        [0.49, 0.75, 0.022],
        [1, 0.81, 0.017],
        [1.86, 0.63, 0.019],
        [2.41, 0.41, 0.01],
        [3.09, 0.29, 0.009],
        [4.73, 0.31, 0.006],
        [6.45, 0.18, 0.008],
        [8.31, 0.16, 0.005],
      ],
      0.0004,
    )
    modes(
      at + 0.002,
      139,
      gain,
      0,
      [
        [1, 0.47, 0.023],
        [2.11, 0.2, 0.031],
      ],
      0.003,
    )
  }
  function brass(at, note, gain, pan = 0) {
    modes(
      at,
      hz(note),
      gain,
      pan,
      [
        [1, 1, 0.39],
        [1.003, 0.35, 0.34],
        [2.01, 0.34, 0.18],
        [2.71, 0.13, 0.086],
        [4.03, 0.1, 0.083],
        [5.6, 0.09, 0.074],
      ],
      0.003,
    )
  }
  function felt(at, note, gain, pan = 0) {
    impact(at, gain * 0.05, 0.01, pan)
    modes(
      at,
      hz(note),
      gain,
      pan,
      [
        [1, 1, 1.04],
        [0.9981, 0.33, 0.79],
        [2.002, 0.47, 0.76],
        [2.005, 0.13, 0.7],
        [3.006, 0.23, 0.55],
        [4.014, 0.13, 0.24],
        [5.025, 0.08, 0.14],
        [7.04, 0.04, 0.09],
      ],
      0.008,
    )
  }
  // Delayed, filtered stereo reflections. Wrap tails across the music loop.
  function room(mix, seconds) {
    for (const side of [left, right]) {
      const dry = new Float32Array(side)
      for (let n = 0; n < 36; n++) {
        const delay = Math.round((rate * seconds * (n + 1 + noise() * 0.4)) / 36)
        const amount = mix * Math.exp(-n / 11) * (noise() > 0 ? 1 : -1)
        let low = 0
        // Warm up the one-pole filter from the previous bar before sample zero.
        for (let i = loop ? -96 : delay; i < size; i++) {
          low += 0.36 * (dry[(i + size - delay) % size] - low)
          if (i >= 0) side[i] += low * amount
        }
      }
    }
  }
  function finish(target) {
    let peak = 0
    for (const channel of [left, right]) {
      for (let i = 0; i < size; i++) {
        if (!loop) channel[i] *= Math.min(1, (size - i) / (rate * 0.08))
        peak = Math.max(peak, Math.abs(channel[i]))
      }
    }
    const pcm = Buffer.alloc(size * 4)
    for (let i = 0; i < size; i++) {
      pcm.writeInt16LE(Math.round((left[i] * target * 32767) / peak), i * 4)
      pcm.writeInt16LE(Math.round((right[i] * target * 32767) / peak), i * 4 + 2)
    }
    return pcm
  }
  return { add, impact, modes, wood, brass, felt, room, finish }
}

function wave(name, rate, pcm) {
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + pcm.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(2, 22)
  head.writeUInt32LE(rate, 24)
  head.writeUInt32LE(rate * 4, 28)
  head.writeUInt16LE(4, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(pcm.length, 40)
  writeFileSync(resolve(output, name + '.wav'), Buffer.concat([head, pcm]))
}

const clips = []
const sprite = []
let offset = 0
function cue(name, ms, peak, generate) {
  const sound = track(32000, ms / 1000)
  generate(sound)
  sound.room(ms > 500 ? 0.14 : 0.09, ms > 500 ? 0.61 : 0.11)
  sprite.push('  ' + name + ': [' + offset + ', ' + ms + '],')
  clips.push(sound.finish(peak), Buffer.alloc(70 * 32 * 4))
  offset += ms + 70
}
cue('hover', 115, 0.075, (t) => {
  t.impact(0, 0.66, 0.008, 0)
  t.modes(
    0,
    1120,
    0.4,
    0,
    [
      [1, 1, 0.009],
      [3.33, 0.24, 0.005],
    ],
    0.001,
  )
})
cue('click', 185, 0.25, (t) => {
  t.wood(0, 590, 1)
  t.wood(0.024, 770, 0.45)
})
cue('select', 220, 0.34, (t) => {
  t.wood(0, 480, 1)
  t.modes(
    0,
    1510,
    0.33,
    0,
    [
      [1, 1, 0.034],
      [1.87, 0.58, 0.022],
    ],
    0.002,
  )
})
for (const [variant, pitch] of [334, 312, 357].entries()) {
  cue('move' + variant, 295, 0.68, (t) => {
    t.impact(0, 0.08, 0.018, -0.08)
    t.wood(0.024, pitch, 1)
    t.wood(0.043, pitch * 1.1, 0.18)
  })
}
for (const [variant, pitch] of [407, 441].entries()) {
  cue('capture' + variant, 415, 0.77, (t) => {
    t.wood(0, pitch, 0.7, -0.27)
    t.modes(
      0,
      1620,
      0.51,
      -0.22,
      [
        [1, 1, 0.026],
        [2.11, 0.59, 0.014],
      ],
      0.0004,
    )
    t.impact(0.023, 0.17, 0.05, 0)
    t.wood(0.079, pitch * 0.66, 1.1, 0.12)
    t.wood(0.118, 543, 0.21, 0.25)
  })
}
cue('check', 970, 0.42, (t) => {
  t.wood(0, 368, 1)
  t.brass(0.012, 57, 0.72, -0.22)
  t.brass(0.107, 73, 0.49, 0.26)
})
cue('mate', 1450, 0.5, (t) => {
  t.wood(0, 240, 0.77)
  t.felt(0.01, 38, 0.96)
  t.brass(0.044, 57, 0.55)
})
for (const [name, notes, ms, peak] of [
  ['start', [50, 57, 64], 1340, 0.32],
  ['win', [50, 57, 66, 69, 76, 74], 2400, 0.38],
  ['lose', [65, 64, 57, 50], 2050, 0.33],
  ['draw', [50, 57, 62, 64], 1950, 0.3],
]) {
  cue(name, ms, peak, (t) => {
    notes.forEach((note, i) => {
      const at = i * 0.122 + (i === notes.length - 1 ? 0.087 : 0)
      const pan = -0.35 + (0.7 * i) / notes.length
      t.felt(at, note, 0.73, pan)
      t.brass(at, note + 12, note > 65 ? 0.14 : 0.29, -pan)
    })
  })
}
wave('cues', 32000, Buffer.concat(clips))
writeFileSync(
  resolve(import.meta.dirname, 'cues.ts'),
  [
    '// Generated with render.mjs alongside public/audio/cues.wav.',
    "import type { SoundSpriteDefinitions } from 'howler'",
    'export const cues = {',
    ...sprite,
    '} satisfies SoundSpriteDefinitions',
    '',
  ].join('\n'),
)

// Eight slow bars in D minor. Three slightly detuned, independently bowed
// voices per string note sit behind a sparse felt-piano melody.
const song = track(24000, 40, true)
const score = [
  [
    [38, 45, 53, 64],
    [
      [0, 50],
      [1.5, 69],
      [2.25, 65],
      [3.35, 64],
    ],
  ],
  [
    [34, 41, 50, 57],
    [
      [0, 46],
      [1, 53],
      [2.5, 62],
    ],
  ],
  [
    [31, 43, 50, 58],
    [
      [0, 43],
      [1.5, 65],
      [2, 62],
      [3, 57],
    ],
  ],
  [
    [36, 43, 52, 55],
    [
      [0, 48],
      [1.75, 60],
      [3.5, 64],
    ],
  ],
  [
    [41, 48, 57, 60],
    [
      [0, 53],
      [1, 69],
      [1.75, 72],
      [2.75, 67],
    ],
  ],
  [
    [34, 41, 50, 65],
    [
      [0, 46],
      [1, 57],
      [2, 65],
      [2.75, 64],
    ],
  ],
  [
    [31, 43, 53, 62],
    [
      [0, 43],
      [1.5, 62],
      [2.25, 58],
      [3, 57],
    ],
  ],
  [
    [33, 40, 52, 57],
    [
      [0, 45],
      [1.25, 60],
      [2, 64],
      [3.5, 57],
    ],
  ],
]
score.forEach(([chord, melody], bar) => {
  chord.forEach((midi, part) => {
    for (let v = -1; v <= 1; v++) {
      const angular = tau * hz(midi) * (1 + 0.0025 * v)
      const phase = noise() * Math.PI
      const intensity = [0.095, 0.062, 0.047, 0.033][part]
      song.add(bar * 5 + Math.abs(noise()) * 0.29, 7.5, v * (part === 0 ? 0.2 : 0.68), (t) => {
        const x = t * angular + phase + 0.25 * Math.sin(4.7 * t + phase)
        const tone =
          Math.sin(x) + 0.4 * Math.sin(2 * x) + 0.21 * Math.sin(3 * x) + 0.09 * Math.sin(5 * x)
        return tone * intensity * Math.sin((t * Math.PI) / 7.5) ** 1.2
      })
    }
  })
  melody.forEach(([beat, note], i) =>
    song.felt(bar * 5 + beat * 1.25, note, i === 0 ? 0.36 : 0.235 + 0.035 * noise(), noise() * 0.34),
  )
})
song.room(0.16, 1.81)
wave('nocturne', 24000, song.finish(0.25))
