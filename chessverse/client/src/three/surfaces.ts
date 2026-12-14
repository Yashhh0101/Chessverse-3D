import * as T from 'three'

// Softboxes in HDR radiance space give the curved silhouettes bright edge reflections.
export function studio() {
  const w = 512,
    h = 256,
    data = new Float32Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w,
        v = y / h
      let a = 0.09,
        b = 0.09,
        c = 0.1
      for (const [cx, cy, sx, sy, p, r, g, bl] of boxes) {
        const dx = Math.min(Math.abs(u - cx), 1 - Math.abs(u - cx)) / sx,
          dy = (v - cy) / sy
        const val = p * Math.exp(-Math.pow(dx, 6) - Math.pow(dy, 6))
        a += val * r
        b += val * g
        c += val * bl
      }
      data.set([a, b, c, 1], (x + y * w) * 4)
    }
  const tex = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.needsUpdate = true
  return tex
}
const boxes = [
  [0.06, 0.56, 0.023, 0.18, 5, 1, 0.76, 0.49],
  [0.28, 0.65, 0.063, 0.098, 9, 1, 0.79, 0.55],
  [0.47, 0.55, 0.015, 0.17, 5, 0.87, 0.92, 1],
  [0.62, 0.78, 0.13, 0.032, 6, 1, 0.86, 0.68],
  [0.76, 0.57, 0.024, 0.14, 3, 0.8, 0.84, 0.91],
  [0.89, 0.57, 0.009, 0.14, 9, 1, 0.93, 0.85],
  [0.98, 0.38, 0.6, 0.026, 1, 0.76, 0.58, 0.4],
]
export function paint(n: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  draw(canvas.getContext('2d')!)
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
const random = (n: number) => {
  const v = Math.sin(n * 17.4 + 3.2) * 43517.422
  return v - Math.floor(v)
}
const values = Float32Array.from({ length: 65536 }, (_, i) => random(i) - 0.5)
function noise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y)
  let a = x - i,
    b = y - j
  a = a * a * (3 - 2 * a)
  b = b * b * (3 - 2 * b)
  const k = (i + j * 256) & 65535
  return (
    (values[k] * (1 - a) + values[(k + 1) & 65535] * a) * (1 - b) +
    (values[(k + 256) & 65535] * (1 - a) + values[(k + 257) & 65535] * a) * b
  )
}
export function stone(wood = false) {
  const n = 768
  return paint(n, (ctx) => {
    const img = ctx.createImageData(n, n)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (x / n) * 5,
          v = (y / n) * 5
        let d = 0
        for (let k = 1; k < 130; k *= 2) d += noise(u * k, v * k) / Math.pow(k, 0.86)
        const t = u + v * 0.64 + 1.5 * d
        const vein = Math.pow(1 - Math.abs(Math.sin(t * 2.6)), 13)
        const col = wood
          ? 208 +
            15 * d +
            10 * Math.sin(30 * u + 6 * d) +
            36 * noise(48 * u, 1.5 * v) +
            11 * noise(360 * u, 5 * v)
          : 228 + d * 23 - 49 * vein - 15 * Math.sin(4 * t) + noise(u * 23, v * 21) * 7
        const idx = (x + y * n) * 4
        img.data[idx] = img.data[idx + 1] = img.data[idx + 2] = col + values[(x + n * y) & 65535] * 9
        img.data[idx + 3] = 255
      }
    ctx.putImageData(img, 0, 0)
  })
}
export function decals() {
  return paint(2048, (ctx) => {
    ctx.translate(1024, 1024)
    ctx.scale(2048 / 9, 2048 / 9)
    ctx.fillStyle = '#f4cd82'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 32px Georgia, serif'
    ctx.scale(1 / 170, 1 / 170)
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 2; j++) {
        ctx.fillText('ABCDEFGH'[j ? 7 - i : i], 170 * (i - 3.5), 170 * 4.195)
        ctx.fillText(String(j ? 8 - i : i + 1), -170 * 4.2, 170 * (3.5 - i))
        ctx.rotate(Math.PI)
      }
    }
    for (let i = 0; i < 4; i++) {
      ctx.save()
      ctx.translate(712, 712)
      ctx.rotate(Math.PI / 4)
      ctx.fillRect(-9, -9, 18, 18)
      ctx.restore()
      ctx.rotate(Math.PI / 2)
    }
  })
}
export function occlusion() {
  return paint(128, (ctx) => {
    const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 64)
    grad.addColorStop(0, '#000')
    grad.addColorStop(0.34, '#000c')
    grad.addColorStop(0.69, '#0003')
    grad.addColorStop(1, '#0000')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 128, 128)
  })
}
export const palette = [
  ['#ffefd1', '#393738', '#201b18', '#eab666'],
  ['#f9d099', '#945333', '#55301a', '#edb469'],
  ['#dedcd5', '#25262a', '#15171d', '#aca59a'],
  ['#f2edcf', '#206452', '#11352e', '#e9bc6a'],
  ['#e5f6ff', '#66809b', '#354453', '#dae4f1'],
]
