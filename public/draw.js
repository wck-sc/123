import * as T from './vendor/three.js'
import { clamp } from './geometry.js'
export const V = (x, y, z) => new T.Vector3(x, y, z)
export const group = (parent, x = 0, y = 0, z = 0, angle = 0) => {
  let g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  g.rotation.y = angle
  return g
}
const paints = new Map(),
  cache = new Map()
let seed = 543672
export const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
export function canvasMap(name) {
  if (cache.has(name)) return cache.get(name)
  let c = document.createElement('canvas'),
    N = name === 'wood' ? 1024 : 512
  c.width = c.height = N
  let g = c.getContext('2d'),
    bg = (color) => {
      g.fillStyle = color
      g.fillRect(0, 0, N, N)
    }
  if (name === 'ao' || name === 'glow' || name === 'side') {
    let a =
      name === 'side'
        ? g.createLinearGradient(0, 0, 0, N)
        : g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2)
    let cc = name === 'glow' ? '255,183,86' : '36,19,9'
    for (let [j, v] of [
      [0, 1],
      [0.25, 0.68],
      [0.52, 0.3],
      [0.8, 0.07],
      [1, 0],
    ])
      a.addColorStop(j, 'rgba(' + cc + ',' + v + ')')
    bg(a)
  } else if (name === 'wood') {
    bg('#926944')
    for (let i = 0; i < 24; i++) {
      let y = (i * N) / 24
      for (let x = -rand() * 396; x < N; x += 384) {
        let l = rand() * 17
        g.fillStyle = 'rgb(' + (198 + l) + ',' + (161 + l) + ',' + (126 + l) + ')'
        g.fillRect(x, y, 383.2, N / 24 - 0.89)
        for (let k = 0; k < 140; k++) {
          g.fillStyle = rand() > 0.45 ? 'rgba(90,52,8,.045)' : 'rgba(255,232,221,.16)'
          g.fillRect(x + rand() * 135, y + (rand() * N) / 24, rand() * 245, rand() * 1.5)
        }
      }
    }
  } else if (name === 'tile') {
    bg('#938e88')
    for (let y = 0; y < N; y += 128)
      for (let x = 0; x < N; x += 128) {
        let a = 192 + rand() * 14
        g.fillStyle = 'rgb(' + (a + 6) + ',' + (a + 3) + ',' + (a - 3) + ')'
        g.fillRect(x + 0.8, y + 0.8, 126.4, 126.4)
      }
  } else if (name === 'rug' || name === 'fabric') {
    bg('#eee6d7')
    for (let k = 0; k < 60000; k++) {
      g.fillStyle = rand() > 0.5 ? '#93795630' : '#ffffff80'
      g.fillRect(rand() * 512, rand() * 512, 2, 2)
    }
    if (name === 'rug') {
      g.strokeStyle = '#a9886170'
      g.lineWidth = 3
      for (let i of [12, 18, 32]) g.strokeRect(i, i, 512 - i * 2, 512 - i * 2)
      for (let i = 0; i < 5; i++) {
        g.beginPath()
        g.arc(52, 400, i * 19 + 128, 0, Math.PI * 2)
        g.stroke()
      }
      g.fillStyle = '#b6694030'
      g.beginPath()
      g.arc(402, 145, 82, 0, Math.PI * 2)
      g.fill()
    }
  } else if (name === 'art') {
    bg('#efe2cc')
    for (let [x, y, r, col] of [
      [150, 350, 150, '#bf6339'],
      [360, 148, 112, '#d39a53'],
      [420, 483, 240, '#575344'],
      [146, 243, 77, '#394838'],
    ]) {
      g.fillStyle = col
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fill()
    }
  } else if (name === 'frost') {
    let a = g.createLinearGradient(0, 0, 0, N)
    a.addColorStop(0, '#c0d4e0')
    a.addColorStop(0.72, '#eeece2')
    a.addColorStop(1, '#a8b3b4')
    bg(a)
    for (let i = 0; i < 8; i++) {
      g.fillStyle = '#aab9bd66'
      g.fillRect(72 * i, 445 - (i % 3) * 28, 52, 160)
    }
  } else if (name === 'screen') {
    let a = g.createLinearGradient(0, 0, N, N)
    a.addColorStop(0, '#101318')
    a.addColorStop(0.45, '#393638')
    a.addColorStop(0.46, '#21232b')
    a.addColorStop(1, '#0b0c0e')
    bg(a)
  }
  let tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  if (['tile', 'wood'].includes(name)) tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
  cache.set(name, tex)
  return tex
}
export function material(col, tex = null, alpha = 1, basic = false) {
  if (typeof col === 'object') return col
  const key = [col, tex, alpha, basic].join('|')
  if (paints.has(key)) return paints.get(key)
  const params = {
    color: col,
    side: T.DoubleSide,
    transparent: alpha < 1,
    opacity: alpha,
    depthWrite: alpha === 1,
  }
  if (tex) params.map = canvasMap(tex)
  const m = basic ? new T.MeshBasicMaterial(params) : new T.MeshLambertMaterial(params)
  paints.set(key, m)
  return m
}
const unit = new T.BoxGeometry(),
  disk = new T.SphereGeometry(1, 12, 8),
  flat = new T.PlaneGeometry()
function mesh(g, geo, x, y, z, w, h, d, color) {
  let m = material(color)
  const obj = new T.Mesh(geo, m)
  obj.position.set(x, y, z)
  obj.scale.set(w, h, d)
  obj.castShadow = !m.transparent && !m.isMeshBasicMaterial
  obj.receiveShadow = !m.transparent
  g.add(obj)
  return obj
}
export function box(g, x, y, z, w, h, d, c, rad = 0) {
  if (Math.min(w, h, d) <= 0) return
  if (rad)
    return mesh(
      g,
      new T.RoundedBoxGeometry(w, h, d, 2, Math.min(rad, w / 2, h / 2, d / 2)),
      x,
      y,
      z,
      1,
      1,
      1,
      c,
    )
  return mesh(g, unit, x, y, z, w, h, d, c)
}
export function cyl(g, x, y, z, r, h, c, top = r) {
  let shape = new T.CylinderGeometry(top / r, 1, 1, r > 0.18 ? 32 : 16)
  return mesh(g, shape, x, y, z, r, h, r, c)
}
export function ball(g, x, y, z, w, h, d, col) {
  return mesh(g, disk, x, y, z, w / 2, h / 2, d / 2, col)
}
export function plane(g, x, y, z, w, h, col, angle = -Math.PI / 2) {
  const p = mesh(g, flat, x, y, z, w, h, 1, col)
  p.rotation.x = angle
  p.castShadow = false
  return p
}
export function shade(g, x, z, w, d, op = 0.48, y = 0.009) {
  return plane(g, x, y, z, w * 1.55, d * 1.55, material('#ffffff', 'ao', op, true))
}
export const glow = (g, x, y, z, w, h, vert = false) =>
  plane(g, x, y, z, w, h, material('#ffffff', 'glow', 0.7, true), vert ? 0 : -Math.PI / 2)
export const light = material('#fff1b6', null, 1, true),
  glass = material('#a0bdc3', null, 0.32)
export function floor(g, r, mode) {
  const shape = new T.Shape(r.points.map(([x, z]) => new T.Vector2(x, -z)))
  let geo = new T.ExtrudeGeometry(shape, { depth: 0.245, bevelEnabled: false })
  geo.translate(0, 0, -0.252)
  let base = mesh(g, geo, 0, 0, 0, 1, 1, 1, '#6c6258')
  base.rotation.x = -Math.PI / 2
  let surface = new T.ShapeGeometry(shape),
    map = /厨|卫|阳台|浴|洗衣/.test(r.name) ? 'tile' : 'wood',
    uv = surface.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    let x = uv.getX(i),
      y = uv.getY(i)
    uv.setXY(i, x / (map === 'tile' ? 2.4 : 4.5), y / (map === 'tile' ? 2.4 : 4.5))
  }
  let paint =
    mode === 'home'
      ? material(/卫|浴/.test(r.name) ? '#b3c4c6' : '#fff9ef', map)
      : mode === 'devices'
        ? material(map === 'tile' ? '#b4bfbe' : '#dad4c9', map)
        : '#ddd9d2'
  let m = mesh(g, surface, 0, 0, 0, 1, 1, 1, paint)
  m.rotation.x = -Math.PI / 2
  m.castShadow = false
}
const dark = '#413935',
  oak = '#91613e',
  pale = '#f7efe2'
export function wallGroup(parent, w, height, plan) {
  let [x, z] = w.a,
    ang = -Math.atan2(w.b[1] - z, w.b[0] - x)
  let g = group(parent, x, 0, z, ang),
    t = w.thickness,
    ext = w.names.length === 1
  let rail = ext && /阳台|露台|陽台|balcony/i.test(w.names[0])
  const wallColor = ext ? '#f0e8dc' : '#fff6e9'
  function fill(a, b, lo = 0, hi = height) {
    let wid = b - a,
      mid = (a + b) / 2
    if (wid <= 0 || lo >= hi) return
    box(g, mid, (hi + lo) / 2, 0, wid, hi - lo, t, wallColor)
    if (hi >= height - 0.02)
      box(g, mid, hi + 0.009, 0, wid + 0.002, 0.024, t + 0.008, plan ? '#575553' : '#fffaf1')
    if (lo === 0) {
      box(g, mid, 0.053, 0, wid, 0.106, t + 0.023, oak)
      for (let side of [-1, 1]) {
        if (ext && side === -1) continue
        plane(
          g,
          mid,
          0.004,
          side * (t / 2 + (plan ? 0.085 : 0.27)),
          wid,
          plan ? 0.17 : 0.54,
          material('#ffffff', 'side', plan ? 0.18 : 0.46, true),
          (-side * Math.PI) / 2,
        )
      }
    }
  }
  box(g, w.len / 2, -0.145, 0, w.len + t, 0.27, t, '#716b64')
  box(g, w.len / 2, -0.04, 0, w.len + t, 0.065, t + 0.014, '#d6cbbc')
  if (rail) {
    let h = Math.min(1.04, Math.max(0.4, height))
    box(g, w.len / 2, h / 2, 0, w.len, h, 0.032, glass)
    box(g, w.len / 2, h, 0, w.len, 0.048, 0.05, dark)
    let posts = Math.ceil(w.len / 1.1)
    for (let j = 0; j <= posts; j++) box(g, (w.len * j) / posts, h / 2, 0, 0.04, h, 0.04, dark)
    return g
  }
  let prev = -t / 2
  for (let o of w.holes) {
    fill(prev, o.start)
    prev = o.end
    const door = o.type === 'door',
      sliding = door && o.width > 1.7
    let bot = door ? 0 : Math.min(height, 0.76),
      top = Math.min(height, door ? 2.12 : 2.27)
    if (plan && !door) {
      box(g, o.mid, height, 0, o.width, 0.033, t, '#b0d1dc')
      for (let v of [-1, 1]) box(g, o.mid, height + 0.023, v * t * 0.38, o.width, 0.021, 0.02, dark)
      for (let u of [o.start, o.mid, o.end]) box(g, u, height + 0.025, 0, 0.025, 0.018, t, dark)
      continue
    }
    if (plan && door && !sliding) {
      let a = group(g, o.start, 0, 0)
      box(a, 0, 0.084, o.width / 2, 0.045, 0.074, o.width, oak)
      const steps = 19,
        delta = Math.PI / 2 / steps
      for (let i = 0; i < steps; i++) {
        const angle = (i + 0.5) * delta
        box(
          a,
          Math.cos(angle) * o.width,
          0.065,
          Math.sin(angle) * o.width,
          0.013,
          0.026,
          delta * o.width,
          dark,
        ).rotation.y = -angle
      }
    }
    if (bot) fill(o.start, o.end, 0, bot)
    if (top >= height - 0.01 && top <= bot) continue
    fill(o.start, o.end, top)
    let frame = door && !sliding ? '#704a33' : '#34383a',
      w0 = o.width
    for (let a of [o.start, o.end]) box(g, a, (top + bot) / 2, 0, 0.066, top - bot, t + 0.033, frame)
    if (height > top + 0.01 || !door) box(g, o.mid, top - 0.025, 0, w0, 0.05, t + 0.03, frame)
    box(g, o.mid, bot + 0.021, 0, w0, 0.042, t + 0.085, door ? oak : pale)
    if (!door || sliding) {
      const n = Math.ceil(w0 / 0.87)
      box(
        g,
        o.mid,
        (top + bot) / 2,
        0,
        w0,
        top - bot,
        0.024,
        ext && !door ? material('#ebf3fa', 'frost', 0.87, true) : glass,
      )
      for (let j = 1; j < n; j++)
        box(g, o.start + (w0 * j) / n, (top + bot) / 2, 0, 0.041, top - bot, 0.046, frame)
      box(g, o.mid, bot + 0.045, 0, w0, 0.068, 0.06, frame)
      if (!door && height > 1.8 && /卧|儿童|客/.test(w.names[0])) {
        for (let a of [o.start, o.end])
          for (let i = -2; i <= 2; i++)
            cyl(
              g,
              a + i * 0.067,
              top / 2 + 0.08,
              t / 2 + 0.09,
              0.05,
              top + 0.05,
              i % 2 ? '#dccbbb' : '#c6b5a3',
              0.035,
            )
      }
    } else if (height > 0.5) {
      let p = group(g, o.start + 0.025, 0, 0, ext ? 0 : -0.65)
      let width = (w0 - 0.06) * (ext ? 1 : 0.9)
      box(p, width / 2, top / 2, 0, width, top - 0.046, 0.042, '#b58258')
      box(p, width / 2, top / 2, 0.023, width - 0.09, top - 0.19, 0.015, '#bd9069')
      box(p, width - 0.1, Math.min(0.94, top * 0.8), 0.06, 0.14, 0.036, 0.06, dark)
    }
  }
  fill(prev, w.len + t / 2)
  return g
}
// Merge static surfaces to keep the number of WebGL draws low on phones.
export function batch(root) {
  const sets = new Map(),
    remove = []
  root.updateWorldMatrix(true, true)
  const inv = root.matrixWorld.clone().invert()
  root.traverse((o) => {
    if (!o.isMesh || o.material.transparent || o.userData.dynamic) return
    let m = o.material,
      key = [m.map?.uuid || '', m.isMeshBasicMaterial, o.castShadow].join('/')
    if (!sets.has(key)) sets.set(key, { list: [], mat: m })
    const a = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    a.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld))
    a.clearGroups()
    let co = new Float32Array(a.attributes.position.count * 3)
    for (let i = 0; i < co.length; i += 3) m.color.toArray(co, i)
    a.setAttribute('color', new T.Float32BufferAttribute(co, 3))
    sets.get(key).list.push(a)
    remove.push(o)
  })
  remove.forEach((o) => o.removeFromParent())
  for (let { list, mat } of sets.values()) {
    const geom = T.mergeGeometries(list, false),
      m = mat.clone()
    if (!geom) continue
    m.color.set(0xffffff)
    m.vertexColors = true
    m.userData.owned = true
    let o = mesh(root, geom, 0, 0, 0, 1, 1, 1, m)
    o.castShadow = !mat.isMeshBasicMaterial
  }
}
export function dispose(root) {
  root.traverse((o) => {
    if (!o.isMesh) return
    if (![flat, unit, disk].includes(o.geometry)) o.geometry.dispose()
    if (o.material.userData.owned) {
      if (o.userData.dynamic) o.material.map?.dispose()
      o.material.dispose()
    }
  })
  root.removeFromParent()
}

export function ceiling(g, r, h) {
  const shape = new T.Shape(r.points.map(([x, z]) => new T.Vector2(x, -z)))
  let geometry = new T.ShapeGeometry(shape)
  // The interior face points down. A non-shadow-casting surface keeps the daylight pass intact.
  let meshTop = mesh(g, geometry, 0, h, 0, 1, 1, 1, material('#ece7df', null, 1, true))
  meshTop.rotation.x = -Math.PI / 2
  meshTop.castShadow = false
  let [x, z] = r.center
  if (Math.min(r.w, r.d) > 1.2) {
    cyl(g, x, h - 0.056, z, 0.31, 0.107, material('#faf9f5', null, 1, true))
    cyl(g, x, h - 0.112, z, 0.288, 0.015, light)
  }
}
