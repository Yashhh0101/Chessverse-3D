import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as T from 'three'
import type { Chess, Color, Move, PieceSymbol, Square } from 'chess.js'
import { Camera, type Drag } from './Camera'
import { usePreferences } from '../store/preferences'
import { decals, occlusion, palette, stone, studio } from './surfaces'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'

export type SceneProps = {
  chess: Chess
  fen: string
  hero: boolean
  selected: Square | null
  legal: Square[]
  movable: Square[]
  onPick: (square: Square | null, from?: Square) => void
  onReady: () => void
  reset: number
  flip: boolean
  angle: number
  last?: Move
  ended?: boolean
}
const xy = (sq: Square) => [sq.charCodeAt(0) - 100.5, 4.5 - Number(sq[1])]
const sizeMap: Record<string, number> = { Low: 1, Medium: 1.2, High: 1.6, Ultra: 2 }
const shadowMap: Record<string, number> = { Low: 512, Medium: 1024, High: 2048, Ultra: 4096 }
function Lighting() {
  const { scene, gl, setDpr } = useThree()
  const { shadows, graphics, ambient, adaptive } = usePreferences()
  const frames = useRef({ time: 0, count: 0 })
  const level = useRef(1)
  useEffect(() => {
    frames.current = { time: -1, count: 0 }
    level.current = Math.min(devicePixelRatio * (graphics === 'Low' ? 0.8 : 1.35), sizeMap[graphics])
    setDpr(level.current)
    gl.shadowMap.enabled = shadows !== 'Off'
    gl.shadowMap.type = shadows === 'Low' ? T.PCFShadowMap : T.PCFSoftShadowMap
    scene.traverse((o) => {
      if (o instanceof T.Mesh) o.material.needsUpdate = true
    })
  }, [graphics, adaptive, shadows, gl, scene, setDpr])
  useFrame((_, dt) => {
    if (!adaptive || level.current <= 0.78 || document.hidden || dt > 1) return
    const f = frames.current
    f.time += Math.min(dt, 0.5)
    f.count++
    if (f.time > 3) {
      if (f.count / f.time < 27) {
        level.current = Math.max(0.77, level.current - 0.24)
        setDpr(level.current)
      }
      f.count = 0
      f.time = 0
    }
  })
  useEffect(() => {
    const t = studio()
    scene.environment = t
    return () => {
      scene.environment = null
      t.dispose()
    }
  }, [scene])
  return (
    <>
      <hemisphereLight args={['#fff2e2', '#cf9963', ambient * 0.007]} />
      <directionalLight
        key={shadows}
        castShadow={shadows !== 'Off'}
        color="#ffead0"
        position={[-5, 9, 3]}
        intensity={2.55}
        shadow-mapSize-width={shadowMap[shadows] || 512}
        shadow-mapSize-height={shadowMap[shadows] || 512}
        shadow-camera-left={-6.4}
        shadow-camera-right={6.4}
        shadow-camera-top={6.4}
        shadow-camera-bottom={-6.4}
        shadow-camera-far={25}
        shadow-bias={-0.00018}
        shadow-normalBias={0.015}
      />
      <directionalLight color="#ffc478" position={[4, 1, -7]} intensity={1.75} />
      <directionalLight color="#d5e5ff" position={[6, 2, 4]} intensity={0.3} />
    </>
  )
}
// Only the reflected piece pixels contribute to the thin clear coat.
function Polish({ resolution }: { resolution: number }) {
  const mirror = useMemo(() => {
    const r = new Reflector(new T.PlaneGeometry(7.99, 7.99), {
      textureWidth: resolution,
      textureHeight: resolution,
      multisample: 0,
      clipBias: 0.0004,
    })
    const m = r.material as T.ShaderMaterial
    m.transparent = true
    m.depthWrite = false
    m.fragmentShader = m.fragmentShader.replace(
      'vec4( blendOverlay( base.rgb, color ), 1.0 )',
      'vec4( base.rgb, base.a * 0.19 )',
    )
    r.renderOrder = -1
    r.rotation.x = -Math.PI / 2
    r.position.y = 0.002
    return r
  }, [resolution])
  useEffect(
    () => () => {
      mirror.geometry.dispose()
      mirror.dispose()
    },
    [mirror],
  )
  return <primitive object={mirror} />
}
function Slab({ width, y, h, m, r }: { width: number; y: number; h: number; m: T.Material; r: number }) {
  const geometry = useMemo(() => new RoundedBoxGeometry(width, h, width, 2, r), [width, h, r])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh position-y={y} receiveShadow castShadow material={m} geometry={geometry} />
}
function useTexture(factory: () => T.Texture, deps: unknown[]) {
  const tex = useMemo(factory, deps)
  useEffect(() => () => tex.dispose(), [tex])
  return tex
}
const TileSurface = memo(function TileSurface() {
  const theme = usePreferences((s) => s.theme)
  const coords = usePreferences((s) => s.coordinates)
  const tex = useTexture(() => stone(theme === 1), [theme === 1])
  const letters = useTexture(decals, [])
  const [light, dark, base, gold] = palette[theme]
  const metal = useMemo(
    () => new T.MeshStandardMaterial({ color: gold, metalness: 0.87, roughness: 0.235 }),
    [gold],
  )
  const wood = useMemo(
    () =>
      new T.MeshStandardMaterial({
        color: base,
        map: tex,
        metalness: 0.08,
        roughness: 0.61,
        envMapIntensity: 0.21,
      }),
    [base, tex],
  )
  const mats = useMemo(
    () =>
      [light, dark].map(
        (color, i) =>
          new T.MeshPhysicalMaterial({
            color,
            map: tex,
            roughness: theme === 1 ? 0.55 : i ? 0.54 : 0.58,
            metalness: 0,
            specularIntensity: i ? 0.18 : 0.52,
            envMapIntensity: 0.19,
          }),
      ),
    [light, dark, tex, theme],
  )
  const tiles = useMemo(
    () =>
      Array.from({ length: 64 }, (_, i) => {
        const col = i % 8,
          row = Math.floor(i / 8)
        const geo = new RoundedBoxGeometry(0.999, 0.084, 0.999, 1, 0.009)
        const uv = geo.getAttribute('uv')
        for (let j = 0; j < uv.count; j++) uv.setXY(j, (col + uv.getX(j)) / 8, (row + uv.getY(j)) / 8)
        return { x: col - 3.5, z: row - 3.5, geo, id: (col + row) % 2 }
      }),
    [],
  )
  useEffect(
    () => () => {
      metal.dispose()
      wood.dispose()
      mats.forEach((m) => m.dispose())
    },
    [metal, wood, mats],
  )
  useEffect(() => () => tiles.forEach((t) => t.geo.dispose()), [tiles])
  const slab = (width: number, y: number, h: number, m: T.Material, r: number) => (
    <Slab {...{ width, y, h, m, r }} />
  )
  return (
    <group>
      {slab(8.73, -0.48, 0.14, wood, 0.05)}
      {slab(8.87, -0.4, 0.055, metal, 0.02)}
      {slab(8.78, -0.282, 0.2, wood, 0.04)}
      {slab(8.79, -0.303, 0.018, metal, 0.005)}
      {slab(8.88, -0.166, 0.064, metal, 0.028)}
      {slab(8.82, -0.084, 0.127, wood, 0.034)}
      {slab(8.08, -0.047, 0.072, metal, 0.012)}
      {tiles.map(({ x, z, geo, id }, i) => (
        <mesh key={i} receiveShadow position={[x, -0.042, z]} material={mats[id]} geometry={geo} />
      ))}
      {coords && (
        <mesh rotation-x={-Math.PI / 2} position-y={-0.016}>
          <planeGeometry args={[9, 9]} />
          <meshBasicMaterial map={letters} transparent depthWrite={false} />
        </mesh>
      )}
      <mesh rotation-x={-Math.PI / 2} position-y={-0.556} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <shadowMaterial transparent opacity={0.64} />
      </mesh>
    </group>
  )
})
function Spot({
  square,
  color,
  ring = 0,
  opacity = 0.7,
}: {
  square: Square
  color: string
  ring?: number
  opacity?: number
}) {
  const [x, z] = xy(square)
  return (
    <mesh rotation-x={-Math.PI / 2} position={[x, 0.011, z]} renderOrder={2}>
      {ring ? (
        <ringGeometry args={[ring > 0.3 ? ring - 0.05 : 0, ring, 56]} />
      ) : (
        <planeGeometry args={[0.99, 0.99]} />
      )}
      <meshBasicMaterial
        color={color}
        transparent
        opacity={opacity}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  )
}

type ModelProps = {
  color: Color
  type: PieceSymbol
  square: Square
  from?: Square
  captured?: boolean
  selected?: boolean
  drag: React.RefObject<Drag | null>
  tex: T.Texture
  materials: T.MeshStandardMaterial[]
  duration: number
}
function Piece({
  color,
  type,
  square,
  from,
  captured,
  selected,
  drag,
  tex,
  materials,
  duration,
}: ModelProps) {
  const { nodes } = useGLTF('/staunton.glb', false, false)
  const model = nodes[type + '_body'] as T.Mesh,
    trim = nodes[type + '_trim'] as T.Mesh
  const root = useRef<T.Group>(null!)
  const elapsed = useRef(0)
  const [x, z] = xy(square),
    [x0, z0] = xy(from || square)
  useFrame(({ invalidate }, dt) => {
    const group = root.current
    elapsed.current += Math.min(dt, 0.06)
    const t = Math.min(1, elapsed.current / duration),
      f = t * t * (3 - 2 * t)
    if (t < 1 && (from || captured)) invalidate()
    const d = drag.current
    if (captured) {
      group.scale.setScalar(Math.max(0.001, 1 - f))
      group.position.y = 0.47 * Math.sin(t * Math.PI)
      group.visible = t < 1
    } else if (d?.square === square) {
      group.position.set(d.x, 0.27, d.z)
    } else {
      const lift = from?.length ? Math.sin(t * Math.PI) * (type === 'n' ? 0.7 : 0.28) : 0
      group.position.set(x0 + (x - x0) * f, lift + (selected ? 0.125 : 0), z0 + (z - z0) * f)
    }
  })
  const idx = color === 'w' ? 0 : 1
  return (
    <group
      ref={root}
      rotation-y={
        (color === 'b' ? Math.PI : 0) +
        (type === 'n' ? (x < 0 ? -0.57 : 0.57) * (color === 'b' ? -1 : 1) : 0)
      }
      position={[x, 0, z]}
    >
      <mesh
        geometry={model.geometry}
        castShadow
        receiveShadow
        material={materials[idx]}
        userData={{ square: captured ? null : square }}
      />
      <mesh
        geometry={trim.geometry}
        material={materials[idx + 2]}
        userData={{ square: captured ? null : square }}
      />
      <mesh rotation-x={-Math.PI / 2} position-y={0.006}>
        <planeGeometry args={type === 'p' ? [1.03, 1.03] : [1.31, 1.31]} />
        <meshBasicMaterial transparent depthWrite={false} map={tex} opacity={0.87} />
      </mesh>
    </group>
  )
}
function World(p: SceneProps) {
  const drag = useRef<Drag | null>(null)
  const group = useRef<T.Group>(null)
  const { theme, pieces, speed, hints, ambient, graphics } = usePreferences()
  const tex = useTexture(occlusion, [])
  const materials = useMemo(() => {
    const silver = theme === 4 || pieces === 'Platinum'
    const wood = pieces === 'Rosewood'
    const colors = wood
      ? ['#e8ad6b', '#551e11']
      : silver
        ? ['#e2eaf3', '#263241']
        : ['#efdbbb', '#17171b']
    return [...colors, silver ? '#f0f5ff' : '#f5bc59', silver ? '#b9c2d3' : '#d79c48'].map(
      (color, i) =>
        new T.MeshStandardMaterial({
          color,
          metalness: i > 1 ? 0.89 : wood ? 0.09 : silver ? 0.62 : i ? 0.37 : 0.12,
          roughness: i > 1 ? 0.195 : wood ? 0.31 : i ? 0.22 : 0.24,
          envMapIntensity: (0.26 + ambient / 140) * (i === 1 ? 0.8 : 1),
        }),
    )
  }, [theme, pieces, ambient])
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials])
  const board = useMemo(
    () =>
      p.chess
        .board()
        .flat()
        .filter((s) => s !== null),
    [p.fen],
  )
  const check = p.chess.inCheck()
    ? board.find((a) => a.type === 'k' && a.color === p.chess.turn())?.square
    : null
  const m = p.last
  const dur = speed === 'Fast' ? 0.18 : speed === 'Slow' ? 0.72 : 0.39
  const rook = m?.isKingsideCastle() ? ['f', 'h'] : m?.isQueensideCastle() ? ['d', 'a'] : null
  return (
    <>
      <Lighting />
      <Camera {...p} drag={drag} group={group} />
      <TileSurface />
      {(graphics === 'Ultra' || graphics === 'High') && theme !== 1 && (
        <Polish resolution={graphics === 'Ultra' ? 1024 : 512} />
      )}
      <group ref={group}>
        {board.map((s) => {
          const from =
            m?.to === s.square
              ? m.from
              : rook && rook[0] + m!.to[1] === s.square
                ? ((rook[1] + m!.to[1]) as Square)
                : undefined
          return (
            <Piece
              key={s.square + s.type + s.color + (from || '')}
              {...s}
              from={from}
              selected={p.selected === s.square}
              duration={dur}
              drag={drag}
              tex={tex}
              materials={materials}
            />
          )
        })}
        {m?.captured && (
          <Piece
            key={'out' + m.before}
            captured
            color={m.color === 'w' ? 'b' : 'w'}
            type={m.captured}
            square={m.isEnPassant() ? ((m.to[0] + m.from[1]) as Square) : m.to}
            duration={dur}
            tex={tex}
            drag={drag}
            materials={materials}
          />
        )}
      </group>
      {m && [m.from, m.to].map((s) => <Spot key={s} square={s} color="#e8ae35" opacity={0.46} />)}
      {p.selected && (
        <>
          <Spot square={p.selected} color="#ffb324" opacity={0.7} />
          <Spot square={p.selected} color="#ffef95" ring={0.44} />
        </>
      )}
      {check && <Spot square={check} color="#fa372c" opacity={0.92} />}
      {hints &&
        p.legal.map((s) => (
          <Spot
            key={s}
            square={s}
            color={
              p.chess.get(s) ? '#ed6130' : (s.charCodeAt(0) + Number(s[1])) % 2 ? '#5d3d12' : '#ffe189'
            }
            ring={p.chess.get(s) ? 0.46 : 0.149}
            opacity={0.96}
          />
        ))}
    </>
  )
}
export default function Board(p: SceneProps) {
  const [lost, setLost] = useState(false)
  return (
    <div className="stage" aria-label="3D chessboard">
      <Canvas
        camera={{ near: 0.25, far: 100 }}
        frameloop={p.hero ? 'always' : 'demand'}
        dpr={1}
        shadows
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          gl.toneMapping = T.ACESFilmicToneMapping
          gl.toneMappingExposure = 0.8
          gl.domElement.addEventListener('webglcontextlost', () => setLost(true))
          gl.domElement.addEventListener('webglcontextrestored', () => setLost(false))
        }}
      >
        <World {...p} />
      </Canvas>
      {lost && <div role="alert">Restoring 3D graphics…</div>}
    </div>
  )
}
