import clip from './vendor/clip.js'
export const rect = (x, z, w, d) => [
  [x, z],
  [x + w, z],
  [x + w, z + d],
  [x, z + d],
]
export const sample = {
  scale: 1,
  height: 2.74,
  sample: true,
  rooms: [
    ['主卧', 0, 3.95, 3.95, 4.45],
    ['次卧', 0, 0, 3.95, 3.95],
    ['客厅', 3.95, 0, 5.25, 8.4],
    ['厨房', 9.2, 0, 3.35, 3.1],
    ['卫生间', 9.2, 3.1, 3.35, 2.05],
    ['儿童房', 9.2, 5.15, 3.35, 3.25],
    ['阳台', 3.95, 8.4, 5.25, 1.55],
  ].map(([name, ...v]) => ({ name, points: rect(...v) })),
  openings: [
    [3.95, 4.7, 0.9],
    [3.95, 3.2, 0.9],
    [9.2, 2.34, 0.92],
    [9.2, 4.1, 0.8],
    [9.2, 7.7, 0.88],
    [6.43, 8.4, 2.88],
    [7.98, 0, 1],
    [1.96, 0, 2.15],
    [1.96, 8.4, 2.52],
    [0, 5.7, 1.85],
    [11.32, 0, 1.54],
    [12.55, 4.08, 0.8],
    [11, 8.4, 2],
    [6.58, 9.95, 4.92],
  ].map(([x, z, w], i) => ({ p: [x, z], w, type: i < 7 ? 'door' : 'window' })),
}
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
export const dist = ([x, z], [a, b]) => Math.hypot(x - a, z - b)
export const signed = (p) =>
  p.reduce((s, [x, z], i) => {
    let [a, b] = p[(i + 1) % p.length]
    return s + x * b - z * a
  }, 0) / 2
export const bounds = (p) => {
  let x = p.map((a) => a[0]),
    z = p.map((a) => a[1]),
    l = Math.min(...x),
    r = Math.max(...x),
    t = Math.min(...z),
    b = Math.max(...z)
  return { l, r, t, b, w: r - l, d: b - t, x: (r + l) / 2, z: (t + b) / 2 }
}
export function inside([x, z], poly) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    let [a, b] = poly[i],
      [e, f] = poly[j]
    if (b > z != f > z && x < ((e - a) * (z - b)) / (f - b) + a) c = !c
  }
  return c
}
export function project(p, a, b) {
  const length = dist(a, b) || 1,
    ux = (b[0] - a[0]) / length,
    uz = (b[1] - a[1]) / length
  const offset = clamp((p[0] - a[0]) * ux + (p[1] - a[1]) * uz, 0, length),
    q = [a[0] + ux * offset, a[1] + uz * offset]
  return { q, offset, distance: dist(p, q), length, ux, uz }
}
const eq = (a, b) => dist(a, b) < 0.0001
export function valid(p) {
  if (
    !Array.isArray(p) ||
    p.length < 3 ||
    p.length > 128 ||
    p.some((a) => !Array.isArray(a) || a.length !== 2 || !a.every(Number.isFinite)) ||
    Math.abs(signed(p)) < 1e-6
  )
    return false
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  for (let i = 0; i < p.length; i++)
    for (let j = i + 1; j < p.length; j++) {
      let a = p[i],
        b = p[(i + 1) % p.length],
        c = p[j],
        d = p[(j + 1) % p.length]
      if (eq(a, c)) return false
      if (eq(b, c) || eq(d, a)) continue
      if (
        (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) ||
        project(c, a, b).distance < 1e-6 ||
        project(a, c, d).distance < 1e-6
      )
        return false
    }
  return true
}
export function roomCenter(p) {
  let { x, z, l, t, w, d } = bounds(p),
    best = 0,
    c = [x, z]
  for (let i = 1; i < 20; i++)
    for (let j = 1; j < 20; j++) {
      let q = [l + (i * w) / 20, t + (j * d) / 20]
      if (!inside(q, p)) continue
      let s =
        Math.min(...p.map((a, i) => project(q, a, p[(i + 1) % p.length]).distance)) - 0.24 * dist(q, [x, z])
      if (s > best) {
        best = s
        c = q
      }
    }
  return c
}
const pt = (a) => a.map((x) => Math.round(x * 10000) / 10000)
export function compile(plan = sample) {
  const rooms = [],
    warnings = [],
    s = plan.scale || 1,
    used = new Set(['全屋']),
    edges = [],
    walls = []
  let raw = plan.rooms.map((o) => o.points.map((a) => pt(a.map((v) => v * s))))
  // Snap the two faces of a narrow partition to the same centreline.
  if (!plan.sample)
    for (let k of [0, 1]) {
      const vals = Array.from(new Set(raw.flat().map((a) => a[k]))).sort((a, b) => a - b),
        groups = []
      for (const v of vals) {
        let g = groups.at(-1)
        if (!g || v - g[0] > (plan.snap ?? 0.165)) groups.push([v])
        else g.push(v)
      }
      const map = new Map()
      for (let g of groups) for (let v of g) map.set(v, g.reduce((s, a) => s + a) / g.length)
      raw.forEach((p) => p.forEach((v) => (v[k] = map.get(v[k]))))
    }
  for (let i = 0; i < raw.length; i++) {
    let p = raw[i].map(pt).filter((a, j, v) => !eq(a, v[(j + 1) % v.length]))
    let base =
        String(plan.rooms[i].name || '房间')
          .trim()
          .slice(0, 14) || '房间',
      name = base,
      j = 2
    while (used.has(name)) name = base + j++
    if (!valid(p)) throw Error(name + ' 的轮廓无效，请调整顶点或关闭墙线吸附')
    if (rooms.length) {
      let parts = clip.difference([p], ...rooms.map((r) => [r.points]))
      if (parts.length !== 1 || parts[0].length !== 1)
        throw Error(name + ' 与其他房间重叠或被切断，请调整边界')
      let clean = parts[0][0].slice(0, -1).map(pt)
      if (Math.abs(signed(clean)) < Math.abs(signed(p)) - 0.005) warnings.push(name + ' 已裁去重叠区域')
      p = clean
    }
    if (signed(p) < 0) p.reverse()
    if (Math.abs(signed(p)) < 0.18 || !valid(p)) throw Error(name + ' 太小或边界异常，请检查比例与分区')
    used.add(name)
    let r = { name, points: p, area: signed(p), center: roomCenter(p), ...bounds(p), sides: [] }
    rooms.push(r)
    p.forEach((a, k) => edges.push({ a, b: p[(k + 1) % p.length], r }))
  }
  if (!rooms.length) throw Error('请先标出至少一个房间')
  const points = rooms.flatMap((r) => r.points),
    byEdge = new Map()
  // Split both sides at every T junction before deduplicating the undirected segments.
  for (let { a, b, r } of edges) {
    const line = [
      a,
      ...points.filter((p) => !eq(a, p) && !eq(p, b) && project(p, a, b).distance < 0.0001),
      b,
    ].sort((p, q) => dist(p, a) - dist(q, a))
    for (let j = 1; j < line.length; j++) {
      const u = line[j - 1],
        v = line[j]
      if (eq(u, v)) continue
      const key = [u.join(','), v.join(',')].sort().join('|')
      let wall = byEdge.get(key)
      if (!wall) {
        wall = { a: u, b: v, len: dist(u, v), names: [], holes: [] }
        walls.push(wall)
        byEdge.set(key, wall)
      }
      wall.names.push(r.name)
      let { ux, uz } = project(u, u, v)
      r.sides.push({ wall, a: u, b: v, ux, uz, nx: -uz, nz: ux, angle: -Math.atan2(uz, ux) })
    }
  }
  for (let wall of walls) wall.thickness = wall.names.length > 1 ? 0.145 : 0.205
  for (const o of plan.openings || []) {
    const p = o.p.map((v) => v * s)
    let best = walls.map((w) => ({ w, ...project(p, w.a, w.b) })).sort((a, b) => a.distance - b.distance)[0]
    if (best.distance > 0.31 || best.length < 0.38) {
      warnings.push('有门窗未能对齐墙面')
      continue
    }
    const w = best.w,
      len = Math.min(o.w, w.len - 0.16),
      m = clamp(best.offset, len / 2 + 0.08, w.len - len / 2 - 0.08)
    if (
      !Number.isFinite(len) ||
      len < 0.2 ||
      w.holes.some((h) => Math.abs(h.mid - m) < (len + h.width) / 2 + 0.04)
    ) {
      warnings.push('已跳过重叠或过小的门窗')
      continue
    }
    w.holes.push({ type: o.type, mid: m, width: len, start: m - len / 2, end: m + len / 2 })
    w.holes.sort((a, b) => a.start - b.start)
  }
  return {
    ...bounds(points),
    rooms,
    walls,
    warnings,
    height: plan.height || 2.7,
    sample: !!plan.sample,
    calibrated: !!(plan.sample || plan.calibrated),
  }
}
export const sizes = {
  冰箱: [835, 650, 1850],
  洗衣机: [600, 610, 850],
  挂式空调: [880, 220, 300],
  柜式空调: [420, 430, 1800],
  电视: [1450, 65, 840],
  中央空调: [1200, 480, 250],
  烘干机: [600, 650, 850],
  洗烘套装: [600, 680, 1760],
  洗碗机: [600, 600, 805],
  油烟机: [895, 490, 560],
  燃气灶: [750, 440, 140],
  蒸烤箱: [600, 550, 595],
  热水器: [800, 460, 470],
  浴霸: [600, 300, 150],
  智能马桶: [400, 700, 500],
  电动晾衣架: [1500, 420, 120],
}
export function footprint(x, z, w, d, angle) {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  return rect(-w / 2, -d / 2, w, d).map(([a, b]) => [x + a * c + b * s, z - a * s + b * c])
}
export function intersects(a, b) {
  for (let p of [a, b])
    for (let i = 0; i < p.length; i++) {
      const v = p[i],
        q = p[(i + 1) % p.length],
        fn = ([x, z]) => x * (q[1] - v[1]) - z * (q[0] - v[0])
      if (
        Math.min(...a.map(fn)) >= Math.max(...b.map(fn)) - 0.00001 ||
        Math.min(...b.map(fn)) >= Math.max(...a.map(fn)) - 0.00001
      )
        return false
    }
  return true
}
export function fits(room, poly, clear = 0.02) {
  if (!poly.every((v) => inside(v, room.points))) return false
  for (let side of room.sides) {
    let { a, b, wall, angle } = side,
      t = wall.thickness + clear * 2
    if (intersects(poly, footprint((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, wall.len + t, t, angle)))
      return false
  }
  return true
}
export function place(room, item, blocked, height) {
  const [w, d, h] = (item.mm || sizes[item.category]).map((x) => x / 1000)
  if (![w, d, h].every((n) => n > 0 && Number.isFinite(n))) return null
  const y =
    {
      挂式空调: Math.min(2.06, height - h - 0.12),
      中央空调: height - h - 0.025,
      浴霸: height - h - 0.025,
      电动晾衣架: height - h - 0.1,
      电视: 0.72,
      油烟机: 1.47,
      热水器: 1.65,
      燃气灶: 0.84,
    }[item.category] ?? 0
  if (y < 0 || h + y > height) return null
  if (item.category === '电动晾衣架') return ceilingSpot(room, w, d, h, height, blocked, item)
  const access =
    item.access ?? (item.category === '冰箱' ? 0.45 : /洗衣机|洗烘套装/.test(item.category) ? 0.39 : 0)
  const pref = { back: [0, 1], left: [1, 0], right: [-1, 0], front: [0, -1] }[item.prefer]
  let dir = { back: [0, 1], left: [1, 0], right: [-1, 0], front: [0, -1] }[item.placement]
  let candidates = []
  for (let side of room.sides) {
    let { nx, nz, angle, ux, uz, a, wall } = side
    if (dir && nx * dir[0] + nz * dir[1] < 0.7) continue
    let goal = (item.offset ?? 50) / 100
    if (ux < -0.1 || uz < -0.1) goal = 1 - goal
    const n = Math.min(360, Math.ceil(wall.len / 0.04))
    for (let i = -1; i <= n; i++) {
      const t = i === -1 ? goal : i / n,
        m = t * wall.len
      if (m < w / 2 + 0.09 || wall.len - m < w / 2 + 0.09) continue
      let hd = wall.a === a ? m : wall.len - m
      if (
        wall.holes.some(
          (o) =>
            Math.abs(o.mid - hd) < (w + o.width) / 2 + 0.065 &&
            (o.type === 'door' ? y < 2.2 : y + h > 0.8 && y < 2.28),
        )
      )
        continue
      let pad = wall.thickness / 2 + (item.inset ?? d / 2) + 0.035,
        x = a[0] + ux * m + nx * pad,
        z = a[1] + uz * m + nz * pad
      const poly = footprint(x, z, w, d, angle)
      if (
        !fits(room, poly) ||
        blocked.some((v) => v.hi > y + 0.001 && v.lo < y + h - 0.001 && intersects(poly, v.poly))
      )
        continue
      if (access) {
        const ext = access,
          front = footprint(x + (nx * (d + ext)) / 2, z + (nz * (d + ext)) / 2, w * 0.86, ext, angle)
        if (
          !fits(room, front, 0.001) ||
          blocked.some((v) => !v.door && v.hi > y && v.lo < y + h && intersects(front, v.poly))
        )
          continue
      }
      candidates.push({
        x,
        z,
        w,
        d,
        h,
        y,
        angle,
        poly,
        lo: y,
        hi: y + h,
        side,
        score:
          Math.abs(t - goal) +
          (dir ? 0 : pref ? (1 - nx * pref[0] - nz * pref[1]) * 0.48 + (1 - nz) * 0.025 : (1 - nz) * 0.19) +
          (item.sideWall ? (Math.abs(nz) > 0.7 ? 1.2 : Math.max(0, 1.9 - (room.b - z)) * 1.5) : 0) +
          (item.target ? Math.hypot(x - item.target[0], z - item.target[1]) * 0.38 : 0) +
          (item.category === '挂式空调' && wall.names.length > 1 ? 0.2 : 0),
        percent: Math.round(100 * (ux < -0.1 || uz < -0.1 ? 1 - t : t)),
      })
    }
  }
  candidates.sort((a, b) => a.score - b.score)
  return item.collect ? candidates : candidates[0] || null
}

// Unlike wall-mounted equipment the clothes dryer runs along the clear ceiling span.
function ceilingSpot(r, w, d, h, height, blocked, item) {
  const y = height - h - 0.02,
    theta = r.w >= r.d ? 0 : Math.PI / 2
  for (const angle of [theta, theta + Math.PI / 2]) {
    const centers = []
    for (let i = 1; i < 12; i++)
      for (let j = 1; j < 12; j++) {
        const x = r.l + (r.w * i) / 12,
          z = r.t + (r.d * j) / 12
        const along = (Math.abs(Math.sin(angle)) > 0.5 ? j : i) / 12
        centers.push({
          x,
          z,
          score:
            Math.abs(along - (item.offset ?? 50) / 100) +
            0.25 * Math.hypot(x - r.center[0], z - r.center[1]),
        })
      }
    for (let { x, z } of centers.sort((a, b) => a.score - b.score)) {
      const poly = footprint(x, z, w, d, angle)
      if (!fits(r, poly) || blocked.some((o) => !o.door && o.hi > y - 0.48 && intersects(o.poly, poly)))
        continue
      return {
        x,
        z,
        w,
        d,
        h,
        y,
        lo: y - 0.48,
        hi: y + h,
        angle,
        poly,
        percent: item.offset ?? 50,
        side: { nx: 0, nz: 0 },
      }
    }
  }
  return null
}
