import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Shape, SphereGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type Piece = 'k' | 'q' | 'b' | 'n' | 'r' | 'p'
type Parts = { body: BufferGeometry[]; trim: BufferGeometry[] }
type Model = { body: BufferGeometry; trim: BufferGeometry }
type Profile = [radius: number, y: number][]
type Point = [number, number, number]
const { PI, sin, cos, sqrt, exp } = Math
const TAU = 2 * PI
const models = new Map<Piece, Model>()

// Generate indexed surfaces. Periodic curves share vertices across the seam.
function grid(cols: number, rows: number, point: (u: number, j: number) => Point, loop = true) {
  const p: number[] = [],
    indices: number[] = []
  const stride = loop ? cols : cols + 1
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < stride; i++) {
      p.push(...point(i / cols, j))
      if (i >= cols || j === rows - 1) continue
      const a = j * stride + i,
        b = j * stride + ((i + 1) % stride)
      indices.push(a, b, a + stride, b, b + stride, a + stride)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(p, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function turned(profile: Profile, sides = 48) {
  const g = grid(sides, profile.length, (u, j) => {
    const [r, y] = profile[j]
    return [r * sin(TAU * u), y, r * cos(TAU * u)]
  })
  // Average *unit* profile tangents so long straight sections don't swallow fine bevels.
  const normal = g.getAttribute('normal')
  const slopes = profile.slice(1).map(([r, y], i) => Math.atan2(profile[i][0] - r, y - profile[i][1]))
  profile.forEach((_, j) => {
    const a = slopes[j] ?? slopes[j - 1],
      b = slopes[j - 1] ?? a
    const theta = Math.atan2(sin(a) + sin(b), cos(a) + cos(b))
    for (let i = 0; i < sides; i++) {
      const u = (TAU * i) / sides
      normal.setXYZ(j * sides + i, sin(u) * cos(theta), sin(theta), cos(u) * cos(theta))
    }
  })
  return g
}

function stud(r: number, y: number, x = 0, z = 0, sides = 16) {
  return new SphereGeometry(r, sides, sides / 2).translate(x, y, z)
}

function inlay(r: number, y: number, width: number, sides = 48) {
  const half = width / 2
  return turned(
    [
      [r - 0.012, y - half],
      [r - 0.002, y - half],
      [r, y - half * 0.66],
      [r, y + half * 0.66],
      [r - 0.002, y + half],
      [r - 0.012, y + half],
    ],
    sides,
  )
}

function foot({ body, trim }: Parts, radius: number, sides: number) {
  // A recessed plinth, a pair of narrow brass fillets, and the ogee of the foot.
  const scale = radius / 0.4
  body.push(
    turned(
      [
        [0, 0],
        [0.344, 0],
        [0.362, 0.003],
        [0.373, 0.012],
        [0.375, 0.025],
        [0.375, 0.053],
        [0.392, 0.062],
        [0.4, 0.076],
        [0.4, 0.099],
        [0.395, 0.11],
        [0.38, 0.121],
        [0.364, 0.123],
        [0.357, 0.13],
        [0.357, 0.148],
        [0.363, 0.159],
        [0.363, 0.178],
        [0.356, 0.198],
        [0.344, 0.217],
        [0.325, 0.235],
        [0.298, 0.25],
        [0.259, 0.267],
        [0.232, 0.284],
        [0.228, 0.295],
        [0.226, 0.303],
        [0.218, 0.309],
        [0, 0.309],
      ],
      sides,
    ).scale(scale, scale, scale),
  )
  trim.push(
    inlay(0.381, 0.041, 0.025, sides).scale(scale, scale, scale),
    inlay(0.363, 0.139, 0.012, sides).scale(scale, scale, scale),
  )
}

function pawn({ body, trim }: Parts) {
  body.push(
    turned(
      [
        [0.171, 0.215],
        [0.162, 0.233],
        [0.138, 0.264],
        [0.12, 0.299],
        [0.102, 0.35],
        [0.09, 0.41],
        [0.084, 0.471],
        [0.085, 0.498],
        [0.093, 0.52],
        [0.113, 0.537],
        [0.163, 0.555],
        [0.176, 0.568],
        [0.177, 0.579],
        [0.172, 0.589],
        [0.159, 0.594],
        [0.111, 0.596],
        [0.09, 0.61],
        [0.09, 0.635],
        [0.101, 0.65],
        [0, 0.659],
      ],
      36,
    ),
    stud(0.188, 0.812, 0, 0, 40),
  )
  trim.push(inlay(0.111, 0.614, 0.023, 36))
}

function spindle({ body, trim }: Parts, h: number, w: number) {
  // King, queen and bishop are turned from the same pattern with varying heights.
  const shaft = turned([
    [0.218, 0.292],
    [0.212, 0.312],
    [0.187, 0.34],
    [0.166, 0.383],
    [0.145, 0.451],
    [0.124, 0.559],
    [0.11, 0.694],
    [0.104, 0.827],
    [0.106, 0.892],
    [0.111, 0.917],
    [0.131, 0.937],
    [0.149, 0.942],
    [0.157, 0.951],
    [0.157, 0.965],
    [0.15, 0.975],
    [0.123, 0.982],
    [0.121, 1.009],
    [0.13, 1.023],
    [0.164, 1.036],
    [0.226, 1.048],
    [0.241, 1.058],
    [0.243, 1.076],
    [0.234, 1.088],
    [0.216, 1.092],
    [0.15, 1.094],
    [0.126, 1.109],
    [0.126, 1.155],
    [0, 1.155],
  ])
  const height = (y: number) => 0.3 * w + ((y - 0.3) * (h - 0.3 * w)) / 0.855
  shaft.scale(w, (h - 0.3 * w) / 0.855, w).translate(0, height(0), 0)
  body.push(shaft)
  trim.push(inlay(0.144 * w, height(0.996), 0.022 * w), inlay(0.153 * w, height(1.131), 0.036 * w))
}

function king(parts: Parts) {
  const { body, trim } = parts
  spindle(parts, 1.155, 1)
  body.push(
    turned(
      [
        [0.125, 1.136],
        [0.132, 1.171],
        [0.15, 1.204],
        [0.185, 1.249],
        [0.222, 1.293],
        [0.241, 1.327],
        [0.246, 1.354],
        [0.242, 1.369],
        [0.227, 1.381],
        [0.208, 1.387],
        [0.208, 1.416],
        [0.198, 1.435],
        [0.169, 1.456],
        [0.126, 1.472],
        [0.082, 1.482],
        [0.065, 1.493],
        [0.065, 1.514],
        [0, 1.521],
      ],
      56,
    ),
  )
  trim.push(inlay(0.221, 1.401, 0.026), inlay(0.083, 1.513, 0.029))
  // The flared cross has a solid, softly bevelled edge visible from either side.
  const outline = [
    [-0.035, 0],
    [0.035, 0],
    [0.025, 0.144],
    [0.123, 0.134],
    [0.123, 0.209],
    [0.025, 0.199],
    [0.037, 0.303],
    [-0.037, 0.303],
    [-0.025, 0.199],
    [-0.123, 0.209],
    [-0.123, 0.134],
    [-0.025, 0.144],
  ]
  const shape = new Shape()
  for (const [i, [x, y]] of outline.entries()) {
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()
  trim.push(
    new ExtrudeGeometry(shape, {
      depth: 0.05,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 3,
    }).translate(0, 1.532, -0.025),
  )
}

function queen(parts: Parts) {
  const { body, trim } = parts
  spindle(parts, 1.103, 0.96)
  body.push(
    turned([
      [0.117, 1.08],
      [0.124, 1.115],
      [0.146, 1.161],
      [0.191, 1.234],
      [0.207, 1.273],
      [0.207, 1.297],
      [0.198, 1.322],
      [0.182, 1.334],
      [0.156, 1.335],
      [0.145, 1.343],
      [0.146, 1.395],
      [0.139, 1.438],
      [0.118, 1.477],
      [0.08, 1.509],
      [0.052, 1.522],
      [0.052, 1.555],
      [0, 1.555],
    ]),
    stud(0.083, 1.604, 0, 0, 32),
  )
  trim.push(inlay(0.212, 1.293, 0.033), inlay(0.067, 1.545, 0.026))
  // Ten scalloped petals are formed from a continuous flared wall, with a gilt lip.
  const count = 10
  const rim = (u: number, t: number, inset: number, lift: number): Point => {
    const v = TAU * u
    const tip = ((1 + cos(count * v)) * 0.5) ** 2.6
    const r = 0.197 + (0.037 + 0.042 * tip) * t * t - inset
    return [sin(v) * r, 1.301 + (0.098 + 0.13 * tip) * t + lift, cos(v) * r]
  }
  const wall = [
    [0, 0.001],
    [0.45, 0.001],
    [0.75, 0.001],
    [1, 0.001],
    [1, 0.024],
    [0.75, 0.024],
    [0.45, 0.024],
    [0, 0.024],
  ]
  body.push(grid(count * 12, wall.length, (u, j) => rim(u, wall[j][0], wall[j][1], 0)))
  const edge = [
    [-0.002, -0.018],
    [-0.003, -0.002],
    [0, 0.004],
    [0.024, 0.004],
    [0.027, 0],
    [0.027, -0.013],
  ]
  trim.push(grid(count * 12, edge.length, (u, j) => rim(u, 1, edge[j][0], edge[j][1])))
  for (let i = 0; i < count; i++) {
    const [x, y, z] = rim(i / count, 1, 0.012, 0.003)
    trim.push(stud(0.027, y, x, z, 12))
  }
}

function rook({ body, trim }: Parts) {
  body.push(
    turned([
      [0.207, 0.267],
      [0.214, 0.293],
      [0.235, 0.306],
      [0.238, 0.318],
      [0.232, 0.337],
      [0.219, 0.349],
      [0.203, 0.353],
      [0.194, 0.399],
      [0.18, 0.532],
      [0.174, 0.665],
      [0.174, 0.792],
      [0.182, 0.816],
      [0.202, 0.828],
      [0.205, 0.845],
      [0.203, 0.875],
      [0.216, 0.89],
      [0.263, 0.923],
      [0.274, 0.938],
      [0.28, 0.958],
      [0.28, 1.034],
      [0.273, 1.042],
      [0.187, 1.042],
      [0.177, 1.029],
      [0.177, 0.995],
      [0.169, 0.987],
      [0, 0.987],
    ]),
  )
  trim.push(inlay(0.215, 0.362, 0.024), inlay(0.215, 0.857, 0.029), inlay(0.285, 0.972, 0.022))
  // Bend each beveled merlon around the parapet so both radii follow the turret.
  for (let i = 0; i < 6; i++) {
    const block = new RoundedBoxGeometry(0.151, 0.178, 0.104, 2, 0.012)
    const pos = block.getAttribute('position'),
      norm = block.getAttribute('normal')
    for (let j = 0; j < pos.count; j++) {
      const a = pos.getX(j) / 0.228 + (TAU * i) / 6,
        r = 0.228 + pos.getZ(j)
      pos.setXYZ(j, sin(a) * r, 1.112 + pos.getY(j), cos(a) * r)
      const x = norm.getX(j),
        z = norm.getZ(j)
      norm.setXYZ(j, cos(a) * x + sin(a) * z, norm.getY(j), cos(a) * z - sin(a) * x)
    }
    body.push(block)
  }
}

function bishop(parts: Parts) {
  const { body, trim } = parts
  spindle(parts, 0.957, 0.875)
  body.push(
    turned([
      [0.106, 0.939],
      [0.105, 0.97],
      [0.118, 0.999],
      [0.147, 1.024],
      [0.176, 1.054],
      [0.191, 1.084],
      [0.199, 1.115],
      [0.201, 1.141],
    ]),
    stud(0.066, 1.481, 0, 0, 24),
  )
  trim.push(inlay(0.062, 1.416, 0.019))

  // Split the mitre into two arcs on each horizontal section. The missing
  // interval is a real through-cut between two parallel oblique planes.
  const bottom = 1.141,
    rows = 30,
    half = 0.027
  const radius = (v: number) => 0.201 - (0.169 * (1 - cos(v * 2.24))) / (1 - cos(2.24))
  const plane = (v: number, side: number) => v * 0.31 + side * half - 0.031
  const angle = (v: number, side: number) => Math.acos(Math.min(1, plane(v, side) / radius(v)))
  for (const side of [-1, 1]) {
    let lo = 0,
      hi = 1
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      if (plane(mid, side) < radius(mid)) lo = mid
      else hi = mid
    }
    const edgeRows = Math.ceil(hi * rows)
    const level = (j: number) =>
      j <= edgeRows ? (hi * j) / edgeRows : hi + ((1 - hi) * (j - edgeRows)) / (rows - edgeRows)
    const wall = grid(
      36,
      side > 0 ? edgeRows + 1 : rows + 1,
      (u, j) => {
        const v = level(j),
          a = angle(v, side)
        const t = side > 0 ? (2 * u - 1) * a : a + 2 * u * (PI - a)
        return [radius(v) * cos(t), bottom + v * 0.285, -radius(v) * sin(t)]
      },
      false,
    )
    // The edges of a cut follow a plane, but the smooth outer surface
    // retains the same normal as the original uncut turning.
    const pos = wall.getAttribute('position'),
      n = wall.getAttribute('normal')
    for (let i = 0; i < n.count; i++) {
      const v = (pos.getY(i) - bottom) / 0.285
      const dy = (radius(v - 0.001) - radius(v + 0.001)) / 0.00057
      const l = Math.hypot(1, dy)
      n.setXYZ(i, pos.getX(i) / radius(v) / l, dy / l, pos.getZ(i) / radius(v) / l)
    }
    const cut = grid(
      1,
      edgeRows + 1,
      (u, j) => {
        const v = level(j)
        const x = plane(v, side)
        return [x, bottom + 0.285 * v, side * (2 * u - 1) * sqrt(Math.max(0, radius(v) ** 2 - x * x))]
      },
      false,
    )
    const face = cut.getAttribute('normal'),
      len = Math.hypot(0.285, 0.31)
    for (let i = 0; i < face.count; i++) face.setXYZ(i, (-side * 0.285) / len, (side * 0.31) / len, 0)
    body.push(wall, cut)
  }
  body.push(
    grid(
      1,
      3,
      (u, j) => {
        const x = plane(0, j - 1)
        return [x, bottom, (2 * u - 1) * sqrt(radius(0) ** 2 - x * x)]
      },
      false,
    ),
  )
}

// Each section describes the position along a carving, its lateral radius,
// and its two silhouette edges. Cubic interpolation rounds the transitions.
type Section = [number, number, number, number]
function loft(
  sections: Section[],
  sides: number,
  carve: (axis: number, x: number, edge: number, t: number) => Point,
  subdivisions = 3,
) {
  const rings: number[][] = []
  for (let i = 0; i < sections.length - 1; i++) {
    const b = sections[i],
      c = sections[i + 1]
    const a = sections[i - 1] ?? b,
      d = sections[i + 2] ?? c
    for (let k = 0; k < subdivisions; k++) {
      const u = k / subdivisions,
        v = 1 - u
      rings.push(
        b.map(
          (x, j) =>
            x * v * v * (1 + 2 * u) +
            c[j] * u * u * (1 + 2 * v) +
            0.5 * u * v * (v * (c[j] - a[j]) - u * (d[j] - x)),
        ),
      )
    }
  }
  rings.push(sections[sections.length - 1])
  return grid(sides, rings.length, (u, j) => {
    const [axis, r, low, high] = rings[j]
    const t = TAU * u,
      edge = (high + low + cos(t) * (high - low)) * 0.5
    return carve(axis, r * sin(t), edge, t)
  })
}

const swell = (s: number) => exp(-s * s)
function knight({ body, trim }: Parts) {
  body.push(
    turned([
      [0.181, 0.265],
      [0.202, 0.292],
      [0.258, 0.31],
      [0.278, 0.327],
      [0.285, 0.344],
      [0.282, 0.367],
      [0.276, 0.376],
      [0.25, 0.385],
      [0, 0.385],
    ]),
  )
  trim.push(inlay(0.287, 0.348, 0.024))
  // A broad chest narrows into a swept throat and expands again at the poll.
  body.push(
    loft(
      [
        [0.361, 0.222, -0.227, 0.22],
        [0.403, 0.219, -0.218, 0.223],
        [0.508, 0.198, -0.193, 0.233],
        [0.643, 0.17, -0.127, 0.242],
        [0.782, 0.142, -0.06, 0.238],
        [0.867, 0.129, -0.033, 0.228],
        [0.98, 0.122, -0.073, 0.207],
        [1.088, 0.128, -0.115, 0.174],
        [1.197, 0.121, -0.11, 0.132],
        [1.284, 0.085, -0.069, 0.063],
        [1.32, 0.001, -0.012, -0.011],
      ],
      36,
      (y, x, z, t) => {
        const tendon = z - 0.073 + (y - 0.7) * 0.38
        x *=
          1 +
          swell((y - 0.655) / 0.235) *
            (0.11 * swell(tendon / 0.08) -
              0.092 * swell((tendon - 0.087) / 0.025) -
              0.06 * swell((tendon + 0.1) / 0.025))
        return [x * (1 - 0.11 * cos(t)), y, z]
      },
    ),
  )
  // The cheeks, brow and muzzle follow a single forward loft. Concave
  // regions around the eyes and nostrils are carved into both sides.
  body.push(
    loft(
      [
        [0.105, 0.008, 1.118, 1.136],
        [0.054, 0.112, 1.001, 1.283],
        [-0.026, 0.15, 0.926, 1.336],
        [-0.099, 0.151, 0.917, 1.327],
        [-0.17, 0.127, 0.949, 1.255],
        [-0.213, 0.109, 0.962, 1.201],
        [-0.284, 0.085, 0.919, 1.107],
        [-0.326, 0.087, 0.89, 1.069],
        [-0.363, 0.097, 0.876, 1.035],
        [-0.404, 0.074, 0.882, 0.99],
        [-0.426, 0.038, 0.904, 0.958],
        [-0.433, 0.001, 0.924, 0.925],
      ],
      52,
      (z, x, y, t) => {
        const eye = y - 1.171 - (z + 0.172) * 0.45
        const socket = swell((z + 0.172) / 0.047)
        const nostril = swell((z + 0.372) / 0.019) * swell((y - 0.974) / 0.021)
        x *=
          1 +
          socket * (0.23 * swell((eye - 0.036) / 0.025) - 0.19 * swell(eye / 0.024)) -
          0.38 * nostril -
          0.12 * cos(t)
        return [x, y, z]
      },
    ),
    loft(
      [
        [-0.121, 0.03, 0.957, 0.977],
        [-0.203, 0.081, 0.931, 1.004],
        [-0.29, 0.074, 0.862, 0.954],
        [-0.333, 0.074, 0.831, 0.888],
        [-0.362, 0.07, 0.818, 0.872],
        [-0.383, 0.053, 0.821, 0.866],
        [-0.396, 0.001, 0.848, 0.849],
      ],
      24,
      (z, x, y) => [x, y, z],
    ),
  )

  for (const side of [-1, 1]) {
    body.push(
      loft(
        [
          [1.247, 0.047, -0.086, 0.063],
          [1.311, 0.055, -0.069, 0.065],
          [1.38, 0.043, -0.038, 0.063],
          [1.438, 0.026, 0.002, 0.063],
          [1.479, 0.001, 0.051, 0.052],
        ],
        20,
        (y, x, z, t) => {
          const hollow = swell(x / 0.022) * Math.max(0, -cos(t)) * swell((y - 1.383) / 0.057)
          return [x + side * (0.074 + (y - 1.3) * 0.21), y, z + 0.034 * hollow]
        },
      ),
    )
    const eye = new SphereGeometry(1, 16, 10).scale(0.016, 0.017, 0.027)
    eye
      .rotateX(-0.35)
      .rotateY(-side * 0.6)
      .translate(side * 0.098, 1.17, -0.171)
    trim.push(eye)
  }
  // A scalloped mane with swept, chiseled grooves along the crest.
  body.push(
    loft(
      [
        [0.411, 0.001, 0.21, 0.214],
        [0.542, 0.06, 0.184, 0.293],
        [0.681, 0.079, 0.187, 0.334],
        [0.813, 0.077, 0.166, 0.331],
        [0.967, 0.074, 0.142, 0.307],
        [1.118, 0.064, 0.108, 0.252],
        [1.24, 0.058, 0.048, 0.182],
        [1.32, 0.046, -0.031, 0.094],
        [1.367, 0.011, -0.026, -0.02],
      ],
      24,
      (y, x, z) => {
        const groove = (0.5 + 0.5 * cos(y * 62 + z * 37)) ** 3
        return [x * (1 - 0.33 * groove), y, z - 0.028 * groove]
      },
      9,
    ),
    loft(
      [
        [0.034, 0.029, 1.281, 1.329],
        [-0.032, 0.058, 1.3, 1.369],
        [-0.09, 0.059, 1.282, 1.359],
        [-0.143, 0.049, 1.26, 1.32],
        [-0.191, 0.024, 1.211, 1.26],
        [-0.214, 0.001, 1.187, 1.188],
      ],
      20,
      (z, x, y) => [x - 0.036 * swell((z + 0.185) / 0.057), y, z],
    ),
  )
}

function collect(items: BufferGeometry[]) {
  for (const item of items) {
    item.deleteAttribute('uv')
    if (!item.index)
      item.setIndex(Array.from({ length: item.getAttribute('position').count }, (_, i) => i))
  }
  const combined = mergeGeometries(items)
  combined.computeBoundingBox()
  combined.computeBoundingSphere()
  return combined
}

const radii = { k: 0.4, q: 0.384, r: 0.372, b: 0.35, n: 0.363, p: 0.3 }
const carvers = { k: king, q: queen, r: rook, b: bishop, n: knight, p: pawn }

/** Shared, material-independent meshes in board units. Knights face negative Z. */
export function getModel(type: Piece): Model {
  const existing = models.get(type)
  if (existing) return existing
  const parts: Parts = { body: [], trim: [] }
  foot(parts, radii[type], type === 'p' ? 36 : 48)
  carvers[type](parts)
  const model = { body: collect(parts.body), trim: collect(parts.trim) }
  models.set(type, model)
  return model
}
