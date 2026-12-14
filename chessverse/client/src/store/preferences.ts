import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export const themes = [
  'Royal Gold',
  'Classic Wooden',
  'Black Marble',
  'Emerald Luxury',
  'Frosted Silver',
] as const
export const controls = ['1+0', '2+1', '3+0', '5+0', '10+0', '15+10', '30+0', 'unlimited']
export const controlNames = [
  'Bullet',
  'Bullet',
  'Blitz',
  'Blitz',
  'Rapid',
  'Rapid',
  'Classical',
  'Unlimited',
]
export const levels = ['Beginner', 'Easy', 'Medium', 'Hard', 'Expert']
export const initial = {
  theme: 0,
  pieces: 'Imperial',
  graphics: 'High',
  shadows: 'High',
  ambient: 70,
  angle: 54,
  speed: 'Normal',
  coordinates: true,
  hints: true,
  autoFlip: false,
  adaptive: true,
  muted: false,
  master: 70,
  effects: 75,
  music: 0,
}
export type Settings = typeof initial
export const usePreferences = create<Settings & { set: (patch: Partial<Settings>) => void }>()(
  persist((set) => ({ ...initial, set: (patch) => set(patch) }), { name: 'chessverse.settings.v1' }),
)
