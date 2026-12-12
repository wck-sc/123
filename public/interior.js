import { box, cyl, ball, plane, group, shade, glow, light, material, glass } from './draw.js'
import { footprint, fits, intersects } from './geometry.js'
import { kind } from './rooms.js'
import { planWhole, benchCandidates } from './planner.js'
export { doorSpaces } from './planner.js'
import * as T from './vendor/three.js'
const walnut = '#835336',
  oak = '#b78358',
  beech = '#d1a679',
  milk = '#fff8ee',
  ivory = '#eee3d4',
  black = '#25282b',
  iron = '#404140',
  gold = '#cd9e60',
  leaf = '#607d40',
  silver = '#abaeae',
  spice = '#bc6037',
  half = Math.PI / 2
const fabric = (c) => material(c, 'fabric')
function plant(p, x, y, z, h = 1) {
  let g = group(p, x, y, z)
  g.scale.setScalar(h)
  cyl(g, 0, 0.158, 0, 0.134, 0.31, ivory, 0.183)
  cyl(g, 0, 0.315, 0, 0.168, 0.014, walnut)
  for (let i = 0; i < 12; i++) {
    let a = group(g, 0, 0.31, 0, i * 2.399)
    let l = 0.26 + (0.27 * (i % 4)) / 3
    cyl(a, 0.05, l / 2, 0, 0.008, l, leaf).rotation.z = -0.2
    ball(a, 0.14, l, 0, 0.132, 0.47, 0.09, [leaf, '#8c9e50', '#436046', '#334e34'][i % 4]).rotation.z =
      -0.38 - (i % 3) * 0.38
  }
  shade(g, 0, 0, 0.62, 0.62)
}
function stack(g, x, y, z) {
  for (let i = 0; i < 3; i++)
    box(g, x, y + 0.024 + i * 0.048, z, 0.29, 0.047, 0.22, [black, milk, '#aa7047'][i]).rotation.y =
      i * 0.23
}
function lamp(g, x, y, z) {
  cyl(g, x, y + 0.023, z, 0.098, 0.046, gold)
  cyl(g, x, y + 0.17, z, 0.018, 0.31, gold)
  cyl(g, x, y + 0.31, z, 0.144, 0.206, light, 0.1)
  glow(g, x, y + 0.01, z, 0.7, 0.65)
}
function legs(g, w, d, h, c = black) {
  for (let a of [-1, 1]) for (let b of [-1, 1]) box(g, (a * w) / 2, h / 2, (b * d) / 2, 0.051, h, 0.051, c)
}
function cabinet(g, x, z, width, depth, height, color = oak) {
  box(g, x, height / 2, z, width - 0.046, height, depth - 0.04, walnut)
  box(g, x, height, z, width, 0.044, depth, color)
  let n = Math.max(2, Math.round(width / 0.52))
  for (let i = 0; i < n; i++) {
    let a = x - width / 2 + (width / n) * (i + 0.5)
    box(g, a, height / 2 + 0.03, z + depth / 2 - 0.017, width / n - 0.014, height - 0.074, 0.035, color)
    box(g, a, height * 0.79, z + depth / 2 + 0.015, 0.125, 0.018, 0.033, iron)
  }
  shade(g, x, z, width * 1.14, depth * 1.46)
}
function bed(g, w, d, col) {
  const broad = w > 1.5,
    side = w / 2
  shade(g, 0, 0, w * 1.52, d * 1.42, 0.88)
  box(g, 0, 0.205, 0, w, 0.32, d, walnut, 0.05)
  box(g, 0, 0.56, -d / 2 + 0.045, w + 0.09, 1.1, 0.14, oak, 0.035)
  for (let s of [-1, 1])
    box(g, s * w * 0.25, 0.74, -d / 2 + 0.11, side - 0.01, 0.64, 0.092, fabric('#c4a887'), 0.046)
  box(g, 0, 0.421, 0, w - 0.01, 0.289, d - 0.035, fabric(milk), 0.09)
  box(g, 0, 0.565, 0.255, w + 0.022, 0.168, d - 0.52, fabric(col), 0.074)
  box(g, 0, 0.66, -0.43, w + 0.015, 0.135, 0.25, fabric(milk), 0.056)
  box(
    g,
    0,
    0.649,
    0.66,
    w + 0.042,
    0.088,
    0.52,
    fabric(col === '#c2d3cf' ? '#568886' : col === '#d5dfd8' ? '#687983' : '#b46a44'),
    0.037,
  )
  for (let i = -2; i <= 2; i++) box(g, 0, 0.695, 0.69 + i * 0.054, w + 0.012, 0.009, 0.009, ivory)
  for (let s of [-1, 1]) {
    box(g, s * w * 0.241, 0.672, -0.71, side * 0.87, 0.215, 0.44, fabric(milk), 0.102).rotation.x = 0.15
    box(
      g,
      s * w * 0.188,
      0.791,
      -0.59,
      side * 0.55,
      0.18,
      0.343,
      fabric(s === 1 ? col : '#bb8b61'),
      0.08,
    ).rotation.y = s * 0.14
    let x = s * (side + 0.28)
    cabinet(g, x, -0.74, 0.414, 0.434, 0.485, beech)
    if (s < 0) lamp(g, x, 0.515, -0.74)
    else stack(g, x, 0.508, -0.74)
  }
}
function sofa(g) {
  shade(g, 0, 0, 3.64, 1.52, 0.6)
  box(g, 0, 0.25, 0, 2.84, 0.34, 0.98, fabric('#cec0ab'), 0.11)
  for (let i = -1; i <= 1; i++) {
    let x = i * 0.827
    box(g, x, 0.43, 0.081, 0.822, 0.255, 0.735, fabric(ivory), 0.09)
    box(g, x, 0.663, -0.321, 0.841, 0.625, 0.309, fabric(ivory), 0.103).rotation.x = -0.13
  }
  for (let s of [-1, 1]) {
    box(g, s * 1.323, 0.5, 0.01, 0.233, 0.545, 1, fabric('#decebb'), 0.098)
    let p = box(
      g,
      s * 0.994,
      0.724,
      -0.012,
      0.452,
      0.455,
      0.188,
      fabric(s === 1 ? '#a85733' : '#849084'),
      0.085,
    )
    p.rotation.set(-0.34, -s * 0.35, s * 0.14)
  }
}
function dining(g) {
  shade(g, 0, 0, 2.8, 2.3, 0.46)
  for (let s of [-1, 1])
    for (let k of [-1, 1]) {
      let chair = group(g, s * 0.45, 0, k * 0.72, k < 0 ? Math.PI : 0)
      legs(chair, 0.38, 0.36, 0.43, walnut)
      box(chair, 0, 0.45, 0, 0.46, 0.105, 0.48, fabric('#d7bd96'), 0.048)
      box(chair, 0, 0.65, 0.21, 0.48, 0.49, 0.084, oak, 0.042)
    }
  legs(g, 1.44, 0.68, 0.755, walnut)
  box(g, 0, 0.763, 0, 1.85, 0.101, 0.896, beech, 0.046)
  for (let s of [-1, 1])
    for (let k of [-1, 1]) {
      cyl(g, s * 0.45, 0.825, k * 0.225, 0.157, 0.023, milk)
      cyl(g, s * 0.45, 0.841, k * 0.225, 0.112, 0.017, ivory)
      cyl(g, s * 0.671, 0.881, k * 0.108, 0.042, 0.135, glass)
    }
  plant(g, 0, 0.82, 0, 0.45)
}
function counter(g, w, sink) {
  cabinet(g, 0, 0, w, 0.61, 0.875, '#bd956d')
  box(g, 0, 0.919, 0, w + 0.026, 0.064, 0.655, '#fbf5e9', 0.014)
  if (sink) {
    box(g, 0.095, 0.957, 0, 0.635, 0.026, 0.412, silver, 0.012)
    box(g, 0.095, 0.974, 0, 0.574, 0.014, 0.343, '#686e70')
    cyl(g, 0.082, 1.078, -0.243, 0.019, 0.273, iron)
    box(g, 0.082, 1.198, -0.143, 0.038, 0.035, 0.205, iron)
    plant(g, -w * 0.39, 0.952, 0, 0.41)
  } else {
    box(g, 0, 0.957, 0, 0.795, 0.038, 0.44, black)
    for (let s of [-1, 1]) {
      cyl(g, s * 0.189, 0.989, 0, 0.134, 0.03, silver)
      cyl(g, s * 0.189, 1.007, 0, 0.114, 0.025, black)
    }
    cabinet(g, 0, -0.124, w, 0.324, 2.08, ivory)
  }
}
function shower(g) {
  box(g, 0, 0.05, 0, 0.94, 0.1, 1.28, '#939694')
  box(g, 0.44, 1.01, 0, 0.029, 2, 1.28, glass)
  for (let z of [-0.63, 0.63]) box(g, 0.44, 1, z, 0.031, 2, 0.039, black)
  box(g, 0.44, 2, 0, 0.032, 0.034, 1.28, black)
  cyl(g, -0.15, 1.32, -0.57, 0.014, 1.385, iron)
  box(g, -0.15, 1.97, -0.398, 0.028, 0.025, 0.328, iron)
  cyl(g, -0.15, 1.95, -0.248, 0.124, 0.034, black)
}
function vanity(g) {
  cabinet(g, 0, 0, 0.88, 0.48, 0.79, oak)
  box(g, 0, 0.826, 0, 0.9, 0.075, 0.511, milk)
  cyl(g, 0.055, 0.922, 0.05, 0.164, 0.135, milk, 0.203)
  cyl(g, 0.055, 0.993, 0.05, 0.177, 0.01, '#c1bcb5')
  cyl(g, 0.055, 1.009, -0.161, 0.016, 0.289, iron)
  let a = cyl(g, 0, 1.51, -0.23, 0.379, 0.04, gold)
  a.rotation.x = half
  cyl(g, 0, 1.51, -0.2, 0.355, 0.021, '#9badb2').rotation.x = half
}
function decorate(parent, r, state, mode) {
  const { placed, range } = state,
    blocked = state.blocked.slice(),
    role = kind(r.name)

  let { x, z, l, t, w, d, b, r: right } = r
  function at(x, z, w, d, h, fn, angle = 0, solid = true) {
    const shape = footprint(x, z, w, d, angle)
    if (!fits(r, shape, 0.001) || blocked.some((a) => a.lo < h && a.hi > 0 && intersects(a.poly, shape)))
      return false
    if (solid) blocked.push({ poly: shape, lo: 0, hi: h })
    if (mode === 'home') fn(group(parent, x, 0, z, angle))
    return true
  }
  const plants = (x, z, h = 1.24) => at(x, z, 0.53, 0.53, h, (g) => plant(g, 0, 0, 0, h))
  if (role === '卧室') {
    let chosen = null
    for (let bw of w > 3.46 ? [1.79, 1.45, 1.24, 1.03] : [1.25, 1.06, 0.94]) {
      const spots = benchCandidates(r, blocked, [(bw + 1.02) * 1000, 2120, 1130], '床')
      if (!spots.length) continue
      const spot = spots[0]
      const { angle, x, z } = spot
      if (
        at(
          x,
          z,
          bw + 1.01,
          2.12,
          1.13,
          (g) =>
            bed(g, bw, 2.1, /儿童/.test(r.name) ? '#c2d3cf' : r.name === '次卧' ? '#d5dfd8' : '#ebddce'),
          angle,
        )
      ) {
        chosen = spot
        break
      }
    }
    if (!chosen) {
      const spot = benchCandidates(r, blocked, [1100, 1950, 900], '床')[0]
      if (spot)
        at(
          spot.x,
          spot.z,
          1.1,
          1.95,
          0.9,
          (g) => {
            box(g, 0, 0.21, 0, 1.088, 0.408, 1.93, oak, 0.045)
            box(g, 0, 0.475, 0, 1.09, 0.214, 1.93, ivory, 0.067)
            box(g, 0, 0.606, 0.236, 1.09, 0.134, 1.46, fabric('#94aba8'), 0.055)
            box(g, 0, 0.647, -0.68, 0.78, 0.158, 0.36, milk, 0.075)
          },
          spot.angle,
        )
    }
    if (w > 3.35)
      at(
        right - 0.418,
        t + 1.33,
        2.07,
        0.52,
        1.83,
        (g) => cabinet(g, 0, 0, 2.07, 0.52, 1.83, '#d4ba9b'),
        -half,
      )
    at(
      x - 0.11,
      b - 0.446,
      1.61,
      0.55,
      0.805,
      (g) => {
        legs(g, 1.46, 0.45, 0.728)
        box(g, 0, 0.748, 0, 1.61, 0.074, 0.56, beech)
        stack(g, -0.54, 0.79, 0)
        plant(g, 0.61, 0.793, 0, 0.394)
        cyl(g, 0, 0.284, 0.33, 0.194, 0.48, walnut)
        cyl(g, 0, 0.524, 0.33, 0.228, 0.092, ivory)
      },
      Math.PI,
    )
    plants(l + 0.48, b - 0.5, 1.4)

    if (chosen) {
      const {
        x,
        z,
        angle,
        side: { wall, nx, nz },
      } = chosen
      let rug = footprint(x + 0.52 * nx, z + 0.52 * nz, 2.32, 1.75, angle)
      if (fits(r, rug))
        plane(
          group(parent, x + 0.52 * nx, 0, z + 0.52 * nz, angle),
          0,
          0.006,
          0,
          2.32,
          1.75,
          material('#e2ccb0', 'rug'),
        )
      if (!wall.holes.length && wall.names.length === 1 && wall.len > 2.5 && nz > 0.6) {
        const g = group(parent, x, 0, z, angle)
        for (let i of [-1, 1]) {
          box(g, 0.363 * i, 1.537, -1.067, 0.61, 0.752, 0.029, walnut)
          plane(g, 0.363 * i, 1.537, -1.047, 0.551, 0.696, material(milk, 'art'), 0)
        }
      }
    }
  } else if (role === '厨房') {
    if (range) {
      const u = group(parent, range.x, 0, range.z, range.angle)
      cabinet(u, 0, 0, range.w, range.d, 0.768, oak)
      box(u, 0, 0.815, 0, range.w, 0.049, range.d, '#f6f0e6', 0.009)
    }
    for (let wide of [2.12, 1.78, 1.45, 1.16, 0.91]) {
      let spots = benchCandidates(r, blocked, [(wide + 0.035) * 1000, 668, 970], '水槽')
      if (!spots.length) continue
      const s = spots[0]
      if (at(s.x, s.z, wide + 0.035, 0.668, 0.97, (g) => counter(g, wide, true), s.angle)) break
    }
  } else if (role === '卫生间') {
    at(right - 0.664, z, 1, 1.31, 2, shower)
    at(l + 1.338, t + 0.399, 0.91, 0.518, 1.91, vanity)
    if (!placed.some((v) => v.item.category === '智能马桶')) {
      const pos = benchCandidates(r, blocked, [465, 748, 790], '坐便器', 'right')[0]
      if (pos)
        at(
          pos.x,
          pos.z,
          0.465,
          0.748,
          0.79,
          (g) => {
            box(g, 0, 0.463, -0.239, 0.396, 0.557, 0.192, milk, 0.064)
            box(g, 0, 0.765, -0.235, 0.381, 0.039, 0.173, ivory, 0.012)
            box(g, 0, 0.786, -0.235, 0.073, 0.006, 0.033, silver)
            ball(g, 0, 0.199, 0.026, 0.362, 0.39, 0.541, milk)
            ball(g, 0, 0.389, 0.056, 0.405, 0.131, 0.571, ivory)
          },
          pos.angle,
        )
    }
  } else if (role === '阳台') {
    for (let i = 0; i < 3; i++)
      plants(right - 0.49 - i * 0.59, z + (i % 2 ? 0.3 : -0.145), [1.27, 0.811, 1.02][i])
  } else if (role === '客厅') lounge(parent, r, at, placed, plants)
  else if (role === '餐厅') at(x, z, 2.02, 2.14, 1.09, dining)
}
export function furnish(r, world, items, mode, g, solved) {
  const state = solved || planWhole(world, items).get(r.name)
  if (mode === 'home') decorate(g, r, state, mode)
  return state
}
function lounge(parent, r, at, placed, plants) {
  const tv =
    placed.find((i) => i.item.category === '电视') ||
    benchCandidates(r, [], [1300, 80, 800], '电视', r.d > r.w * 1.16 ? 'right' : 'back')[0]
  if (!tv) return
  const {
    x,
    z,
    angle,
    side: { nx, nz, ux, uz },
  } = tv
  const local = (a, b) => [x + ux * a + nx * b, z + uz * a + nz * b]
  const free = (a, b, w, d) => fits(r, footprint(...local(a, b), w, d, angle), 0.001)
  for (let wide of [2.06, 1.65, 1.35]) {
    if (
      at(
        ...local(0, 0.265),
        wide,
        0.428,
        0.55,
        (g) => {
          cabinet(g, 0, 0, wide, 0.414, 0.418, oak)
          box(g, 0, 0.461, 0, wide, 0.038, 0.428, beech)
          stack(g, -wide * 0.34, 0.484, 0)
          plant(g, wide * 0.36, 0.48, 0, 0.375)
          box(g, 0, 0.525, 0, wide * 0.39, 0.068, 0.155, iron, 0.022)
          glow(g, 0, 0.016, 0.27, wide, 0.49)
        },
        angle,
      )
    )
      break
  }
  let span = 0,
    seatOffset = 0
  search: for (let w of [2.84, 2.24, 1.82, 1.54])
    for (let b of [3.63, 3.24, 2.88, 2.61, 2.29, 2.02, 1.76, 1.58])
      for (let a of [0, 0.24, -0.24, 0.48, -0.48, 0.72, -0.72, 0.96, -0.96, 1.2, -1.2]) {
        if (!free(a, b, w, 1)) continue
        if (
          at(
            ...local(a, b),
            w + 0.03,
            1,
            1.03,
            (g) => {
              g.scale.x = w / 2.88
              sofa(g)
            },
            angle + Math.PI,
          )
        ) {
          span = b
          seatOffset = a
          const length = Math.min(b + 0.32, 3.34),
            width = Math.min(w + 0.6, 3.52)
          if (free(a, b * 0.58, width, length))
            plane(
              group(parent, local(a, b * 0.58)[0], 0, local(a, b * 0.58)[1], angle),
              0,
              0.006,
              0,
              width,
              length,
              material('#f2e5d0', 'rug'),
            )
          break search
        }
      }
  if (span > 2.1) {
    at(
      ...local(seatOffset * 0.81, span * 0.49),
      1.41,
      0.88,
      0.65,
      (g) => {
        shade(g, 0, 0, 1.62, 1.11, 0.66)
        cyl(g, -0.16, 0.194, 0, 0.304, 0.358, walnut)
        cyl(g, -0.16, 0.388, 0, 0.431, 0.052, beech)
        stack(g, -0.16, 0.42, 0)
        cyl(g, 0.454, 0.135, 0.132, 0.189, 0.26, iron)
        cyl(g, 0.454, 0.294, 0.132, 0.252, 0.052, ivory)
        plant(g, 0.454, 0.323, 0.132, 0.385)
      },
      angle,
    )
  }
  if (r.d > 5.3 || r.w > 5.8) {
    const axisCenter = local(seatOffset * 0.5, span * 0.51),
      viewing = footprint(...axisCenter, 2.8, span + 0.62, angle)
    let spots = [
      [r.x, r.t + 2.09],
      [r.x, r.b - 1.6],
      [r.l + 1.54, r.z],
      [r.r - 1.54, r.z],
    ]
    for (let [xx, zz] of spots)
      if (!intersects(viewing, footprint(xx, zz, 2.02, 2.14, 0)) && at(xx, zz, 2.02, 2.14, 1.09, dining))
        break
  }
  if (r.d > 6 && Math.abs(nx) > 0.7)
    at(r.l + 1.362, r.t + 0.445, 2.185, 0.558, 0.956, (g) => {
      cabinet(g, 0, 0, 2.185, 0.558, 0.942, beech)
      plant(g, -0.69, 0.98, 0, 0.58)
      stack(g, 0.4, 0.974, 0)
      plane(g, 0, 1.674, -0.31, 1.421, 0.902, material(milk, 'art'), 0)
    })
  plants(r.r - 0.58, r.b - 0.57, 1.57)
  plants(r.l + 0.48, r.b - 0.46, 1.19)
}
function hangingRack(g) {
  // Two ceiling fixings, motor, folding crossed arms, twin bars and clothes hangers.
  box(g, 0, 0.854, 0, 0.816, 0.269, 0.57, '#b5b6b3', 0.05)
  box(g, 0, 0.877, 0, 0.779, 0.237, 0.56, milk, 0.036)
  box(g, 0, 0.704, 0, 0.59, 0.035, 0.389, light)
  box(g, 0, 0.845, 0.293, 0.162, 0.112, 0.02, iron, 0.01)
  for (const s of [-1, 1]) {
    box(g, 0.415 * s, 0.911, 0, 0.084, 0.09, 0.78, iron)
    for (const k of [-1, 1]) {
      box(g, 0.418 * s, 0.46, 0, 0.018, 0.884, 0.047, silver).rotation.x = k * 0.94
      box(g, 0, 0.126, k * 0.419, 0.991, 0.08, 0.061, '#666762', 0.022)
      box(g, 0, 0.158, k * 0.419, 0.998, 0.04, 0.059, '#e6dcce')
    }
    box(g, 0.418 * s, 0.134, 0, 0.036, 0.088, 0.973, iron, 0.01)
    for (let j = 0; j < 7; j++) box(g, (0.078 + j * 0.047) * s, 0.06, 0.42, 0.008, 0.09, 0.043, '#626666')
  }
}
function burner(g) {
  box(g, 0, 0.365, 0, 0.999, 0.69, 0.998, black, 0.038)
  for (let k of [-1, 1]) {
    let ring = group(g, k * 0.247, 0, 0)
    ring.scale.z = 1.57
    cyl(ring, 0, 0.749, 0, 0.178, 0.08, silver)
    cyl(ring, 0, 0.822, 0, 0.148, 0.085, '#111215')
    cyl(ring, 0, 0.897, 0, 0.087, 0.079, '#35363b')
    for (let i = 0; i < 4; i++)
      box(group(ring, 0, 0, 0, i * half), 0, 0.949, 0.138, 0.031, 0.097, 0.098, iron)
    cyl(g, 0.052 * k, 0.829, 0.384, 0.027, 0.24, silver)
  }
}

export function device(parent, v, refresh) {
  let {
    x,
    y,
    z,
    w,
    d,
    h,
    angle,
    item: { category: cat, photo, crop },
  } = v
  let holder = group(parent, x, y, z, angle)
  if (!y) shade(holder, 0, 0, w * 1.23, d * 1.32, 0.7)
  let g = group(holder)
  const face = (x, y, w, h, c, z = 0.495) => box(g, x, y, z, w, h, 0.019, c)
  let body = cat === '冰箱' ? '#797d81' : /电视|油烟|燃气|蒸烤/.test(cat) ? iron : '#e8e6e0'
  if (cat === '电动晾衣架') {
    hangingRack(g)
    for (let a of [-1, 1]) {
      const arm = group(holder, a * w * 0.39, 0, 0)
      for (let k of [-1, 1]) {
        box(arm, 0, -0.18, 0, 0.026, 0.566, 0.021, silver).rotation.x = k * 0.78
      }
    }
    for (let k of [-1, 1]) {
      cyl(holder, 0, -0.39, k * 0.19, 0.018, w * 0.99, '#404244').rotation.z = half
      box(holder, k * w * 0.39, -0.39, 0, 0.037, 0.046, 0.45, '#535454', 0.009)
    }
    for (let i = 0; i < 3; i++) {
      const p = group(holder, w * (-0.25 + i * 0.124), -0.445, 0.19, 0.6)
      for (let k of [-1, 1])
        box(p, 0.066 * k, -0.064, 0, 0.158, 0.012, 0.015, walnut).rotation.z = -0.48 * k
      box(p, 0, -0.103, 0, 0.275, 0.013, 0.019, walnut)
      box(p, 0, 0.012, 0, 0.014, 0.096, 0.011, iron)
    }
  } else if (cat === '燃气灶') {
    burner(g)
  } else if (cat === '智能马桶' && !photo) {
    box(g, 0, 0.455, -0.33, 0.9, 0.91, 0.281, milk, 0.115)
    ball(g, 0, 0.39, 0.09, 0.96, 0.78, 0.81, milk)
    box(g, 0, 0.727, 0.094, 0.931, 0.133, 0.795, ivory, 0.066)
  } else if (cat === '油烟机' && !photo) {
    box(g, 0, 0.22, 0, 0.996, 0.433, 0.98, black, 0.026)
    box(g, 0, 0.68, -0.18, 0.5, 0.641, 0.572, silver)
    face(0, 0.246, 0.994, 0.264, iron)
    for (let i = 0; i < 5; i++) face(0.256 + i * 0.034, 0.27, 0.012, 0.019, light, 0.51)
    box(g, 0, 0.015, 0, 0.785, 0.027, 0.605, iron)
    glow(g, 0, -0.86, 0, 1.45, 1.54)
  } else if (cat === '柜式空调' && !photo) {
    cyl(g, 0, 0.5, 0, 0.477, 1, ivory, 0.49)
    box(g, 0, 0.61, 0.459, 0.44, 0.67, 0.083, black, 0.037)
    for (let i = -2; i <= 2; i++) box(g, i * 0.082, 0.596, 0.512, 0.017, 0.601, 0.023, iron)
    cyl(g, 0, 0.124, 0, 0.488, 0.015, gold)
  } else {
    box(g, 0, 0.5, 0, 0.997, 0.994, 0.985, body, cat === '挂式空调' ? 0.125 : 0.025)
    if (cat === '电视') {
      face(0, 0.5, 0.978, 0.957, material('#fff', 'screen'))
      face(0.41, 0.018, 0.025, 0.008, light, 0.511)
    } else if (cat === '冰箱') {
      for (let s of [-1, 1]) face(s * 0.249, 0.504, 0.486, 0.982, '#545960')
      face(-0.062, 0.671, 0.052, 0.16, black, 0.511)
    } else if (/洗衣|洗烘|烘干/.test(cat)) {
      for (let i = 0; i < (cat === '洗烘套装' ? 2 : 1); i++) {
        let sy = cat === '洗烘套装' ? 0.5 : 1
        face(0, (0.907 + i) * sy, 0.932, 0.114 * sy, '#d3d2ce')
        face(-0.298, (0.91 + i) * sy, 0.273, 0.083 * sy, '#eeeae5', 0.512)
        face(0.27, (0.91 + i) * sy, 0.338, 0.086 * sy, black, 0.512)
        face(-0.298, (0.917 + i) * sy, 0.12, 0.009 * sy, silver, 0.525)
        for (let j = 0; j < 4; j++)
          face(
            0.202 + 0.055 * j,
            (0.911 + i) * sy,
            0.031,
            0.02 * sy,
            j === 2 ? '#94cada' : '#777d81',
            0.524,
          )
        const dial = cyl(g, -0.027, (0.907 + i) * sy, 0.525, 0.063, 0.032, silver)
        dial.rotation.x = half
        dial.scale.z *= 0.704 * sy
        face(-0.027, (0.93 + i) * sy, 0.007, 0.019 * sy, iron, 0.542)
        face(0, (0.067 + i) * sy, 0.883, 0.012 * sy, silver)
        face(0.326, (0.131 + i) * sy, 0.134, 0.082 * sy, '#d6d4d0')
        for (let [r, c, a] of [
          [0.402, silver, 0.501],
          [0.373, black, 0.514],
          [0.329, '#56595e', 0.521],
          [0.298, '#202b35', 0.527],
          [0.241, '#35404d', 0.53],
        ]) {
          let u = cyl(g, 0, (0.449 + i) * sy, a, r, 0.016, c)
          u.rotation.x = half
          u.scale.z *= 0.704 * sy
        }
      }
    } else if (cat === '挂式空调') {
      face(0, 0.204, 0.857, 0.096, iron)
      face(0, 0.14, 0.846, 0.04, milk, 0.51)
    } else {
      face(0, 0.5, 0.934, 0.834, /烤/.test(cat) ? black : body)
      face(0, 0.832, 0.747, 0.064, silver, 0.516)
    }
  }
  if (photo && !['燃气灶', '电动晾衣架'].includes(cat)) {
    const m = new T.MeshBasicMaterial({
      color: 0xffffff,
      side: T.FrontSide,
      transparent: true,
      alphaTest: 0.08,
    })
    m.userData.owned = true
    let p = plane(g, 0, 0.5, 0.541, 1, 1, m, 0)
    p.userData.dynamic = true
    p.visible = false
    new T.TextureLoader().load(
      photo,
      (tex) => {
        if (!p.parent || !parent.parent) {
          tex.dispose()
          return
        }
        tex.colorSpace = T.SRGBColorSpace
        const [l, t, r, b] = crop || [0, 0, 1, 1]
        tex.offset.set(l, 1 - b)
        tex.repeat.set(r - l, b - t)
        m.map = tex
        m.needsUpdate = true
        p.visible = true
        refresh()
      },
      undefined,
      () => {
        p.visible = false
        refresh(true)
      },
    )
  }
  // Normalize the whole case including handles and the photo plane, not just the chassis.
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  g.updateMatrixWorld(true)
  g.traverse((o) => {
    if (!o.isMesh || (o.material.transparent && !o.userData.dynamic)) return
    const verts = o.geometry.attributes.position,
      p = new T.Vector3()
    for (let i = 0; i < verts.count; i++) {
      p.fromBufferAttribute(verts, i).applyMatrix4(o.matrixWorld)
      for (let k = 0; k < 3; k++) {
        let n = p.getComponent(k)
        lo[k] = Math.min(lo[k], n)
        hi[k] = Math.max(hi[k], n)
      }
    }
  })
  const sc = [w, h, d].map((size, i) => size / (hi[i] - lo[i]))
  g.scale.set(...sc)
  g.position.set(-w / 2 - lo[0] * sc[0], -lo[1] * sc[1], -d / 2 - lo[2] * sc[2])
  return holder
}
