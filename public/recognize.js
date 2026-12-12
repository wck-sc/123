import { rect, valid, signed, bounds, project, dist, clamp } from './geometry.js'
// Binary wall mask -> collinear spans -> close narrow gaps -> connected free space.
// All measurements stay in the original image coordinate system until calibration.
export function tracePlan(rgba, w, h, { relaxed = false, bridge = 0.31 } = {}) {
  const N = w * h,
    k = Math.max(w, h),
    dark = new Uint8Array(N),
    walls = new Uint8Array(N),
    mask = new Uint8Array(N),
    marks = []
  for (let j = 0; j < N; j++) {
    let i = j * 4
    dark[j] =
      rgba[i + 3] > 146 && rgba[i] * 0.3 + rgba[i + 1] * 0.59 + rgba[i + 2] * 0.11 < (relaxed ? 165 : 116)
        ? 1
        : 0
  }
  // Require a dark core (filter light annotations, thin swing arcs and dimension lines).
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      if (
        dark[i] &&
        dark[i - 1] + dark[i + 1] + dark[i - w] + dark[i + w] >= (relaxed ? 3 : k > 500 ? 4 : 3)
      )
        mask[i] = 1
    }
  function runs(horizontal) {
    const W = horizontal ? w : h,
      H = horizontal ? h : w,
      u = horizontal ? 1 : w,
      v = horizontal ? w : 1
    // Two perpendicular room corners facing each other are usually an open
    // passage, even when their separate walls happen to align.
    function corner(x, y, dir) {
      const depth = Math.max(8, Math.ceil(k * 0.025)),
        offset = Math.ceil(k * 0.012)
      for (let i = 0; i <= offset; i++)
        for (const dy of [-1, 1]) {
          let a = x + i * dir
          if (a < 0 || a >= W || y + dy * depth < 0 || y + dy * depth >= H) continue
          if (
            [depth, Math.round(depth * 0.8), Math.round(depth * 0.62)].every(
              (d) => mask[a * u + (y + dy * d) * v],
            )
          )
            return true
        }
      return false
    }
    for (let j = 0; j < H; j++) {
      let first = -1,
        end = -1
      for (let a = 0; a <= W; a++) {
        if (a < W && mask[a * u + j * v]) {
          if (first < 0) first = a
          continue
        }
        if (first >= 0 && a - first > Math.max(7, k * (relaxed ? 0.022 : 0.03))) {
          // Only connect an opening between two real collinear runs. Keep the gap as a
          // door or window for 3D. The seal exists solely for free-space segmentation.
          if (
            end >= 0 &&
            first - end < k * bridge &&
            (first - end < k * 0.115 ||
              (end > k * 0.04 && W - first > k * 0.04 && !(corner(end - 1, j, -1) && corner(first, j, 1))))
          ) {
            if (first - end > k * 0.035)
              marks.push({ horizontal, coord: j, along: (first + end) / 2, width: first - end })
            first = end
          }
          for (let b = first; b < a; b++) walls[b * u + j * v] = 1
          end = a
        }
        first = -1
      }
    }
  }
  runs(true)
  runs(false)
  // Reconnect a short jamb to a perpendicular wall, without spanning a whole room.
  let outline = walls.slice(),
    gap = Math.ceil(k * 0.095)
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      let i = y * w + x
      if (!walls[i]) continue
      for (let u of [1, w]) {
        if (!walls[i - u] || walls[i + u] || !walls[i - u * 3]) continue
        for (let d = 2; d < gap && (u === w ? y + d < h : x + d < w); d++)
          if (walls[i + u * d]) {
            if (d > k * 0.039)
              marks.push({
                horizontal: u === 1,
                coord: u === 1 ? y : x,
                along: (u === 1 ? x : y) + d / 2,
                width: d,
              })
            for (let b = 1; b < d; b++) outline[i + u * b] = 1
            break
          }
      }
    }
  const ids = new Int32Array(N),
    queue = new Int32Array(N),
    rooms = []
  let id = 0
  for (let pos = 0; pos < N; pos++) {
    if (outline[pos] || ids[pos]) continue
    let start = 0,
      end = 1,
      out = false
    queue[0] = pos
    ids[pos] = ++id
    while (start < end) {
      const i = queue[start++],
        x = i % w
      if (!x || x === w - 1 || i < w || i >= N - w) out = true
      for (let j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (j >= 0 && j < N && !ids[j] && !outline[j]) {
          ids[j] = id
          queue[end++] = j
        }
    }
    if (out || end < Math.max(50, N * 0.005)) continue
    const edges = new Map(),
      stride = w + 1
    for (let a = 0; a < end; a++) {
      let i = queue[a],
        v = i + Math.floor(i / w)
      if (ids[i - w] !== id) edges.set(v, v + 1)
      if (ids[i + 1] !== id) edges.set(v + 1, v + 1 + stride)
      if (ids[i + w] !== id) edges.set(v + 1 + stride, v + stride)
      if (ids[i - 1] !== id) edges.set(v + stride, v)
    }
    const startPt = pos + Math.floor(pos / w)
    let v = startPt,
      points = [],
      last,
      iter = edges.size + 1
    do {
      let next = edges.get(v)
      if (next === undefined) break
      if (next - v !== last) points.push([v % stride, Math.floor(v / stride)])
      last = next - v
      v = next
    } while (v !== startPt && --iter > 0)
    for (let epsilon of [k * 0.007, k * 0.016, k * 0.029]) {
      let reduced = true
      while (reduced && points.length > 3) {
        reduced = false
        for (let i = 0; i < points.length; i++) {
          const p = points[i],
            a = points.at(i - 1),
            b = points[(i + 1) % points.length]
          if (project(p, a, b).distance < epsilon) {
            points.splice(i, 1)
            reduced = true
            break
          }
        }
      }
      if (points.length <= 12) break
    }
    if (
      !valid(points) ||
      signed(points) < N * 0.005 ||
      Math.min(bounds(points).w, bounds(points).d) < k * 0.045
    )
      continue
    rooms.push({ points })
  }
  rooms.sort((a, b) => signed(b.points) - signed(a.points))
  rooms.splice(18)
  const b = bounds(rooms.length ? rooms.flatMap((r) => r.points) : rect(0, 0, w, h)),
    scale = 11.8 / Math.max(b.w, b.d)
  const openings = []
  for (let m of marks) {
    let p = m.horizontal ? [m.along, m.coord] : [m.coord, m.along]
    if (openings.some((o) => dist(o.p, p) < 0.04 * k)) continue
    if (
      !rooms.some((r) =>
        r.points.some((a, i) => project(p, a, r.points[(i + 1) % r.points.length]).distance < k * 0.024),
      )
    )
      continue
    const shared =
      rooms.filter((r) =>
        r.points.some((a, i) => project(p, a, r.points[(i + 1) % r.points.length]).distance < k * 0.024),
      ).length > 1
    openings.push({
      type: !shared && m.width > k * 0.114 ? 'window' : 'door',
      p,
      w: clamp(m.width * scale, 0.55, 5.4),
      raw: m.width,
    })
  }
  return {
    rooms: rooms.map((r, i) => ({ ...r, name: '房间' + (i + 1) })),
    openings: openings.slice(0, 40),
    scale,
    height: 2.7,
    calibrated: false,
  }
}
export function fromVision(result, w, h) {
  let pt = ([x, y]) => [clamp(x, 0, 1) * w, clamp(y, 0, 1) * h],
    rooms = result.rooms
      .map((r) => ({ name: r.name, points: (r.points || rect(r.x, r.y, r.w, r.h)).map(pt) }))
      .filter((r) => valid(r.points))
  if (!rooms.length) throw Error('没有可用的房间边界，请手动标注。')
  const b = bounds(rooms.flatMap((r) => r.points)),
    scale = 11.8 / Math.max(b.w, b.d)
  let openings = (result.openings || []).map((o) => {
    let a = pt(o.a),
      b = pt(o.b)
    return {
      type: o.type,
      p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      raw: dist(a, b),
      w: dist(a, b) * scale,
    }
  })
  return { rooms, scale, height: 2.7, openings, calibrated: false }
}
