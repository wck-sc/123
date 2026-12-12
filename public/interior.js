import { box, cyl, ball, plane, group, shade, glow, light, material, glass } from './draw.js'
import { footprint, fits, intersects, place, sizes, clamp } from './geometry.js'
import { photos } from './photos.js'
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
export function decorate(parent, r, sample, blocked, mode) {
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
  if (/卧|儿童|书房|老人|客房/.test(r.name)) {
    const bw = w > 3.5 ? 1.79 : 1.24
    let bx = x + (w > 3.4 ? -0.18 : 0.31)
    at(bx, t + 1.21, bw + 1.01, 2.12, 1.13, (g) =>
      bed(g, bw, 2.1, /儿童/.test(r.name) ? '#c2d3cf' : r.name === '次卧' ? '#d5dfd8' : '#ebddce'),
    )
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
    if (mode === 'home' && w > 3.22 && d > 3.32)
      plane(parent, bx, 0.006, t + 1.98, 2.45, 1.953, material('#e2ccb0', 'rug'))
    if (mode === 'home' && r.name !== '次卧' && sample) {
      for (let i of [-1, 1]) {
        box(parent, bx + i * 0.367, 1.46, t + 0.11, 0.571, 0.721, 0.036, walnut)
        plane(parent, bx + i * 0.367, 1.46, t + 0.135, 0.515, 0.665, material(milk, 'art'), 0)
      }
    }
  } else if (/厨/.test(r.name)) {
    let width = Math.min(2.1, w - 1.32)
    if (width > 1)
      at(right - 0.15 - width / 2, t + 0.482, width, 0.67, 0.98, (g) => counter(g, width, true))
    if (d > 2.57)
      at(
        right - 0.49,
        b - 1,
        1.47,
        0.665,
        0.97,
        (g) => {
          cabinet(g, 0, 0, 1.47, 0.63, 0.88, oak)
          box(g, 0, 0.926, 0, 1.48, 0.064, 0.662, milk)
          box(g, 0, 0.967, 0, 0.797, 0.031, 0.452, black)
          for (let s of [-1, 1]) {
            cyl(g, s * 0.19, 0.99, 0, 0.135, 0.031, silver)
            cyl(g, s * 0.19, 1.009, 0, 0.111, 0.02, black)
          }
        },
        -half,
      )
  } else if (/卫|浴/.test(r.name)) {
    at(right - 0.664, z, 1, 1.31, 2, shower)
    at(l + 1.338, t + 0.399, 0.91, 0.518, 1.91, vanity)
  } else if (/阳台/.test(r.name)) {
    for (let i = 0; i < 3; i++)
      plants(right - 0.49 - i * 0.59, z + (i % 2 ? 0.3 : -0.145), [1.27, 0.811, 1.02][i])
  } else if (/客厅|餐|起居|客餐/.test(r.name)) {
    const cz = b - 2.12
    if (mode === 'home' && w > 4 && d > 3.95 && fits(r, footprint(x, cz, 3.57, 3.34, 0)))
      plane(parent, x, 0.006, cz, 3.57, 3.34, material('#faf3ea', 'rug'))
    at(l + 1.326, cz - 0.21, 2.87, 1.04, 1.01, sofa, half)
    at(x + 0.18, cz, 1.11, 1.54, 0.65, (g) => {
      shade(g, 0, 0, 1.22, 1.51, 0.62)
      cyl(g, 0, 0.209, -0.15, 0.356, 0.398, walnut)
      cyl(g, 0, 0.431, -0.15, 0.516, 0.067, beech)
      stack(g, 0, 0.47, -0.14)
      cyl(g, 0.191, 0.157, 0.53, 0.238, 0.302, iron)
      cyl(g, 0.191, 0.331, 0.53, 0.326, 0.047, ivory)
      plant(g, 0.191, 0.362, 0.53, 0.39)
    })
    at(
      right - 0.417,
      cz - 0.09,
      1.81,
      0.456,
      0.52,
      (g) => {
        cabinet(g, 0, 0, 1.81, 0.456, 0.432, oak)
        stack(g, -0.66, 0.461, 0)
        plant(g, 0.664, 0.461, 0, 0.4)
      },
      -half,
    )
    if (d > 6.25) at(x, t + 2.11, 2.02, 2.14, 1.09, dining)
    if (d > 6)
      at(l + 1.362, t + 0.445, 2.185, 0.558, 0.956, (g) => {
        cabinet(g, 0, 0, 2.185, 0.558, 0.942, beech)
        plant(g, -0.692, 0.98, 0, 0.59)
        stack(g, 0.401, 0.974, 0)
        plane(g, 0, 1.674, -0.31, 1.421, 0.902, material(milk, 'art'), 0)
      })
    plants(right - 0.58, b - 0.57, 1.62)
    plants(l + 0.482, b - 0.462, 1.13)
  }
}
export function doorSpaces(r) {
  let v = []
  for (let { wall, nx, nz, angle } of r.sides)
    for (let h of wall.holes)
      if (h.type === 'door') {
        let m = h.mid / wall.len,
          dep = Math.min(0.79, h.width * 0.8)
        v.push({
          lo: 0,
          hi: 2.14,
          poly: footprint(
            wall.a[0] * (1 - m) + wall.b[0] * m + (nx * dep) / 2,
            wall.a[1] * (1 - m) + wall.b[1] * m + (nz * dep) / 2,
            h.width + 0.04,
            dep,
            angle,
          ),
        })
      }
  return v
}
export function furnish(r, world, items, mode, g) {
  const obstacles = doorSpaces(r),
    placed = [],
    fail = []
  function add(item, demo = false) {
    let result = place(r, item, obstacles, world.height)
    if (!result) {
      if (!demo) fail.push(item)
      return
    }
    obstacles.push(result)
    placed.push({ ...result, item, demo })
  }
  // Explicit choices take priority over illustrative furniture.
  for (let i of items.filter((i) => i.room === r.name)) add(i)
  decorate(g, r, world.sample, obstacles, mode)
  if (world.sample) {
    const defaults = {
      客厅: [
        ['电视', 'right', 75],
        ['柜式空调', 'back', 57],
      ],
      厨房: [
        ['冰箱', 'back', 19],
        ['油烟机', 'right', 64],
      ],
      卫生间: [['智能马桶', 'front', 52]],
      阳台: [['洗衣机', 'left', 51]],
    }
    for (let [category, placement, offset] of defaults[r.name] || [['挂式空调', 'right', 36]]) {
      if (items.some((i) => i.room === r.name && i.category === category)) continue
      const source =
        photos[{ 冰箱: '100069084484', 挂式空调: '100035462858', 洗衣机: '100025974420' }[category]]
      add(
        {
          category,
          room: r.name,
          placement,
          offset,
          photo: source?.url,
          crop: source?.crop,
          mm: source?.mm || sizes[category],
        },
        true,
      )
    }
  }
  return { placed, fail }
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
  if (cat === '智能马桶' && !photo) {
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
    if (cat === '电视') face(0, 0.5, 0.978, 0.957, material('#fff', 'screen'))
    else if (cat === '冰箱') {
      for (let s of [-1, 1]) face(s * 0.249, 0.504, 0.486, 0.982, '#545960')
      face(-0.062, 0.671, 0.052, 0.16, black, 0.511)
    } else if (/洗衣|洗烘|烘干/.test(cat)) {
      for (let i = 0; i < (cat === '洗烘套装' ? 2 : 1); i++) {
        let sy = cat === '洗烘套装' ? 0.5 : 1
        face(0, (0.907 + i) * sy, 0.932, 0.114 * sy, iron)
        for (let [r, c, a] of [
          [0.402, silver, 0.501],
          [0.373, black, 0.514],
          [0.283, '#343842', 0.527],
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
      face(0, 0.5, 0.934, 0.834, /烤|微波/.test(cat) ? black : body)
      face(0, 0.832, 0.747, 0.064, silver, 0.516)
    }
  }
  if (photo) {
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
  for (let o of g.children) {
    if (o.material.transparent && !o.userData.dynamic) continue
    o.updateMatrix()
    const verts = o.geometry.attributes.position,
      p = new T.Vector3()
    for (let i = 0; i < verts.count; i++) {
      p.fromBufferAttribute(verts, i).applyMatrix4(o.matrix)
      for (let k = 0; k < 3; k++) {
        let n = p.getComponent(k)
        lo[k] = Math.min(lo[k], n)
        hi[k] = Math.max(hi[k], n)
      }
    }
  }
  const sc = [w, h, d].map((size, i) => size / (hi[i] - lo[i]))
  g.scale.set(...sc)
  g.position.set(-w / 2 - lo[0] * sc[0], -lo[1] * sc[1], -d / 2 - lo[2] * sc[2])
  return holder
}
