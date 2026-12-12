import { bounds, roomCenter, signed, dist, project, inside, valid } from './geometry.js'
import clip from './vendor/clip.js'
export function kind(n) {
  if (/客厅|起居|客餐|餐客|大厅|客饭厅|客廳|living|客 \s*厅/i.test(n)) return '客厅'
  if (/阳台|露台|洗衣房|陽台|balcony|laundry/i.test(n)) return '阳台'
  if (/厨|廚|kitchen/i.test(n)) return '厨房'
  if (/卫|浴|洗手间|厕所|卫生|衛|洗漱|wc|bath|toilet/i.test(n)) return '卫生间'
  if (
    /卧|睡房|儿童|老人|客房|房间[一二三四]|书房|書房|次房|主人房|男孩房|女孩房|多功能房|bedroom|study/i.test(
      n,
    )
  )
    return '卧室'
  if (/餐|饭厅/i.test(n)) return '餐厅'
  if (/^房间\d*$|待确认|未命名|空间\d+|未知|^房\d+$/i.test(n)) return '未命名'
  return '其他'
}
export const hasLiving = (plan) => plan.rooms.some((r) => kind(r.name) === '客厅')
export function suggestLiving(plan) {
  if (hasLiving(plan) || plan.rooms.length < 2) return -1
  const b = bounds(plan.rooms.flatMap((r) => r.points)),
    center = [b.x, b.z],
    area = b.w * b.d
  let best = -1,
    max = 0
  for (const [i, r] of plan.rooms.entries()) {
    if (kind(r.name) !== '未命名') continue
    let size = Math.abs(signed(r.points)),
      ratio = size / area,
      shape = bounds(r.points)
    if (ratio < 0.136 || Math.min(shape.w, shape.d) / Math.max(shape.w, shape.d) < 0.32) continue
    const p = roomCenter(r.points)
    const adjacent = plan.rooms.filter(
      (other) =>
        other !== r &&
        other.points.some((q) =>
          r.points.some(
            (a, j) =>
              project(q, a, r.points[(j + 1) % r.points.length]).distance < 0.035 * Math.max(b.w, b.d),
          ),
        ),
    ).length
    let score = ratio * 2 + 0.082 * adjacent - (0.28 * dist(p, center)) / Math.max(b.w, b.d)
    if (score > max) {
      best = i
      max = score
    }
  }
  return best
}
// Recover a room only when its footprint is really missing, without replacing another room.
export function mergeLiving(target, other) {
  if (hasLiving(target) || !other) return target
  const r = other.rooms.find((r) => kind(r.name) === '客厅')
  if (!r) return target
  const mid = roomCenter(r.points)
  const existing = target.rooms.find((a) => inside(mid, a.points))
  if (existing) {
    if (kind(existing.name) === '未命名') {
      existing.name = r.name
      existing.inferred = true
    }
    return target
  }
  try {
    let shapes = clip.difference([r.points], ...target.rooms.map((q) => [q.points]))
    let poly = shapes.find((v) => v.length === 1 && inside(mid, v[0]))?.[0]?.slice(0, -1)
    if (valid(poly) && Math.abs(signed(poly)) > 0.8 * Math.abs(signed(r.points))) {
      target.rooms.push({ name: r.name, points: poly, inferred: true })
      for (let o of other.openings || [])
        if (
          !target.openings.some((a) => dist(a.p, o.p) * target.scale < 0.35) &&
          poly.some((a, j) => project(o.p, a, poly[(j + 1) % poly.length]).distance * target.scale < 0.25)
        )
          target.openings.push({ ...o, w: o.raw ? o.raw * target.scale : o.w })
    }
  } catch {}
  return target
}
