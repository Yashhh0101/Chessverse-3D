import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as T from 'three'
import type { Square } from 'chess.js'
import type { SceneProps } from './Board'

const clamp = T.MathUtils.clamp
const point = new T.Vector3()
const target = new T.Vector3()
const plane = new T.Plane(new T.Vector3(0, 1, 0), 0)
const ray = new T.Raycaster()
export function squareAt(x: number, z: number): Square | null {
  return Math.abs(x) < 4 && Math.abs(z) < 4
    ? (('abcdefgh'[Math.floor(x + 4)] + (8 - Math.floor(z + 4))) as Square)
    : null
}
export type Drag = { square: Square; x: number; z: number }
type Params = SceneProps & { drag: React.RefObject<Drag | null>; group: React.RefObject<T.Group | null> }
function defaults(p: Params) {
  return {
    az: p.hero ? -0.61 : p.flip ? Math.PI : 0,
    alt: p.hero ? 0.48 : (p.angle * Math.PI) / 180,
    zoom: 1,
    x: 0,
    z: 0,
  }
}
export function Camera(p: Params) {
  const { gl, size, camera, invalidate } = useThree()
  const props = useRef(p)
  props.current = p
  const destination = useRef(defaults(p))
  const current = useRef(defaults(p))
  const lastDrag = useRef(-1)
  const first = useRef(true)
  const wasOver = useRef(false)
  useEffect(() => {
    const dest = defaults(p)
    if (
      p.ended &&
      !wasOver.current &&
      p.chess.isCheckmate() &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      const king = p.chess
        .board()
        .flat()
        .find((m) => m?.type === 'k' && m.color === p.chess.turn())
      if (king) {
        dest.x = (king.square.charCodeAt(0) - 100.5) * 0.48
        dest.z = (4.5 - Number(king.square[1])) * 0.48
        dest.az += 0.23
        dest.alt = 0.66
        dest.zoom = 1.28
      }
    }
    wasOver.current = !!p.ended
    destination.current = dest
    lastDrag.current = -1
    if (p.hero) current.current = defaults(p)
    invalidate()
  }, [p.reset, p.hero, p.flip, p.angle, p.ended, invalidate])
  useEffect(() => {
    const el = gl.domElement
    const pointers = new Map<number, [number, number]>()
    let down: {
      x: number
      y: number
      source: Square | null
      mode: 'pan' | 'orbit' | 'piece'
      moved: boolean
    } | null = null
    function hit(e: PointerEvent, models = false) {
      const r = el.getBoundingClientRect()
      ray.setFromCamera(
        new T.Vector2(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          1 - ((e.clientY - r.top) / r.height) * 2,
        ),
        camera,
      )
      ray.ray.intersectPlane(plane, point)
      const square = squareAt(point.x, point.z)
      const { group, selected, legal } = props.current
      if (models && group.current) {
        if (
          square &&
          (legal.includes(square) || props.current.movable.includes(square)) &&
          Math.hypot(point.x - Math.floor(point.x) - 0.5, point.z - Math.floor(point.z) - 0.5) < 0.32
        )
          return square
        const top = ray
          .intersectObjects(group.current.children, true)
          .find((h) => h.object.userData.square)
        if (selected && square && legal.includes(square) && !top?.object.userData.square) return square
        return (top?.object.userData.square as Square) || square
      }
      return square
    }
    function start(e: PointerEvent) {
      const p = props.current
      el.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, [e.clientX, e.clientY])
      if (pointers.size > 1) {
        down = null
        p.drag.current = null
        return
      }
      const source = p.hero ? null : hit(e, true)
      const mode =
        e.button === 2 || e.shiftKey ? 'pan' : source && p.movable.includes(source) ? 'piece' : 'orbit'
      down = { x: e.clientX, y: e.clientY, source, mode, moved: false }
      if (mode === 'piece' && source && source !== p.selected) p.onPick(source)
      el.style.cursor = 'grabbing'
    }
    function move(e: PointerEvent) {
      const old = pointers.get(e.pointerId)
      const p = props.current
      if (!old) {
        if (!p.hero && e.pointerType === 'mouse') {
          const s = hit(e)
          el.style.cursor = s && (p.legal.includes(s) || p.movable.includes(s)) ? 'pointer' : 'grab'
        }
        return
      }
      const dest = destination.current
      invalidate()
      pointers.set(e.pointerId, [e.clientX, e.clientY])
      lastDrag.current = performance.now()
      if (pointers.size === 2) {
        const other = Array.from(pointers.entries()).find(([id]) => id !== e.pointerId)![1]
        const dist = (x: number, y: number) => Math.max(15, Math.hypot(x - other[0], y - other[1]))
        dest.zoom = clamp((dest.zoom * dist(e.clientX, e.clientY)) / dist(...old), 0.65, 2.3)
        return
      }
      if (!down) return
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true
      if (!down.moved) return
      const dx = e.clientX - old[0],
        dy = e.clientY - old[1]
      if (down.mode === 'piece' && down.source) {
        hit(e)
        p.drag.current = { square: down.source, x: clamp(point.x, -4, 4), z: clamp(point.z, -4, 4) }
      } else if (down.mode === 'pan') {
        const c = Math.cos(dest.az),
          s = Math.sin(dest.az)
        dest.x = clamp(dest.x - (dx * c + dy * s) * 0.012, -4, 4)
        dest.z = clamp(dest.z + (dx * s - dy * c) * 0.012, -4, 4)
      } else {
        dest.az -= dx * 0.007
        dest.alt = clamp(dest.alt + dy * 0.005, 0.23, 1.561)
      }
    }
    function end(e: PointerEvent) {
      invalidate()
      pointers.delete(e.pointerId)
      const p = props.current
      p.drag.current = null
      if (down && e.type === 'pointerup' && !p.hero && down.mode !== 'pan') {
        if (down.moved && down.mode === 'piece' && down.source) {
          const s = hit(e)
          if (s && s !== down.source) p.onPick(s, down.source)
        } else if (!down.moved && down.mode !== 'piece') {
          p.onPick(down.source)
        } else if (!down.moved && down.mode === 'piece' && down.source === downOnSelected) p.onPick(null)
      }
      down = null
      el.style.cursor = 'grab'
    }
    let downOnSelected: Square | null = null
    function begin(e: PointerEvent) {
      downOnSelected = props.current.selected
      start(e)
    }
    function wheel(e: WheelEvent) {
      e.preventDefault()
      invalidate()
      const dest = destination.current
      dest.zoom = clamp(dest.zoom * Math.exp(-e.deltaY * 0.001), 0.65, 2.3)
    }
    function menu(e: Event) {
      e.preventDefault()
    }
    el.addEventListener('pointerdown', begin)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('contextmenu', menu)
    return () => {
      el.removeEventListener('pointerdown', begin)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('pointercancel', end)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('contextmenu', menu)
    }
  }, [gl, camera, invalidate])
  useFrame(({ clock }, delta) => {
    const cam = camera as T.PerspectiveCamera
    const end = destination.current,
      cur = current.current
    const dt = Math.min(0.09, delta)
    if (p.hero && lastDrag.current < 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      end.az = -0.61 + Math.sin(clock.elapsedTime * 0.15) * 0.06
    const diff = end.az - cur.az
    if (
      Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff))) > 0.00015 ||
      Math.abs(end.alt - cur.alt) +
        Math.abs(end.zoom - cur.zoom) +
        Math.abs(end.x - cur.x) +
        Math.abs(end.z - cur.z) >
        0.00015
    )
      invalidate()
    cur.az += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-dt * 6))
    for (const k of ['alt', 'x', 'z', 'zoom'] as const) cur[k] = T.MathUtils.damp(cur[k], end[k], 8, dt)
    const { az, alt, x, z } = cur
    const ca = Math.cos(az),
      sa = Math.sin(az),
      s = Math.sin(alt),
      c = Math.cos(alt)
    const dist = p.hero ? 17.5 : 22
    const aspect = size.width / size.height
    // Fit projected base corners and back-rank crowns. Preserve a margin for the rim.
    let left = 0,
      right = 0,
      bottom = 0,
      top = 0
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        for (const [r, h] of [
          [4.43, -0.5],
          [4.43, 0],
          [3.62, 1.62],
        ]) {
          const d = (sa * i + ca * j) * r,
            k = dist - c * d - s * h
          const vx = ((ca * i - sa * j) * r) / k,
            vy = (c * h - s * d) / k
          left = Math.min(left, vx)
          right = Math.max(right, vx)
          bottom = Math.min(bottom, vy)
          top = Math.max(top, vy)
        }
      }
    const zoom =
      cur.zoom *
      Math.min(
        ((p.hero ? 1 : 0.96) * 2 * aspect) / (right - left),
        ((p.hero ? 0.98 : 0.94) * 2) / (top - bottom),
      )
    cam.fov = (2 * Math.atan(1 / zoom) * 180) / Math.PI
    cam.aspect = aspect
    cam.position.set(x + dist * c * sa, dist * s, z + dist * c * ca)
    cam.lookAt(target.set(x, 0, z))
    cam.setViewOffset(
      size.width,
      size.height,
      (left + right) * 0.25 * zoom * size.height,
      -(top + bottom) * 0.25 * zoom * size.height,
      size.width,
      size.height,
    )
    cam.updateMatrixWorld()
    if (first.current) {
      first.current = false
      p.onReady()
    }
  }, -1)
  return null
}
