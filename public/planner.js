import { kind } from './rooms.js'
import { sizes, place, footprint } from './geometry.js'
import { photos } from './photos.js'
export const roles = {
  客厅: ['电视', '柜式空调', '挂式空调', '中央空调'],
  卧室: ['挂式空调', '中央空调', '电视'],
  厨房: ['冰箱', '油烟机', '燃气灶', '洗碗机', '蒸烤箱', '热水器'],
  阳台: ['洗衣机', '电动晾衣架', '烘干机', '洗烘套装'],
  卫生间: ['洗衣机', '热水器', '浴霸', '智能马桶', '烘干机', '洗烘套装'],
  餐厅: ['冰箱', '柜式空调'],
}
export function doorSpaces(r) {
  let out = []
  for (const { wall, nx, nz, angle } of r.sides)
    for (const h of wall.holes)
      if (h.type === 'door') {
        const m = h.mid / wall.len,
          dep = Math.min(0.79, h.width * 0.8)
        out.push({
          lo: 0,
          hi: 2.14,
          door: true,
          poly: footprint(
            wall.a[0] * (1 - m) + wall.b[0] * m + (nx * dep) / 2,
            wall.a[1] * (1 - m) + wall.b[1] * m + (nz * dep) / 2,
            h.width + 0.04,
            dep,
            angle,
          ),
        })
      }
  return out
}
function preview(r, category, prefer, offset, extra = {}) {
  const known = photos[{ 冰箱: '100069084484', 挂式空调: '100035462858' }[category]]
  return {
    room: r.name,
    category,
    prefer,
    offset,
    photo: known?.url,
    crop: known?.crop,
    mm: known?.mm || sizes[category],
    ...extra,
  }
}
function add(state, item, demo = false, result) {
  const { room, world, blocked, placed } = state
  result ??= place(room, item, blocked, world.height)
  if (!result) return false
  const entry = { ...result, item, demo }
  if (/冰箱|洗衣机|洗烘套装/.test(item.category)) {
    const {
        x,
        z,
        side: { nx, nz },
        w,
        d,
        angle,
        h,
      } = entry,
      ext = item.category === '冰箱' ? 0.45 : 0.39
    blocked.push({
      poly: footprint(x + (nx * (d + ext)) / 2, z + (nz * (d + ext)) / 2, w * 0.86, ext, angle),
      lo: 0,
      hi: h,
    })
  }
  placed.push(entry)
  blocked.push(entry)
  return entry
}
function miss(s, item, demo) {
  if (demo) s.missing.push(item.category)
  else s.fail.push(item)
}
function pairedKitchen(s, explicit, show) {
  const r = s.room,
    side = r.d > 2.5 ? 'right' : 'back'
  const list = ['油烟机', '燃气灶']
    .map(
      (cat) => explicit.find((i) => i.category === cat) || (show(cat) ? preview(r, cat, side, 63) : null),
    )
    .filter(Boolean)
  if (!list.length) return
  const width = Math.max(0.91, ...list.map((i) => i.mm[0] / 1000)),
    depth = Math.max(0.615, ...list.map((i) => i.mm[1] / 1000))
  let top = 1.47 + Math.max(0, ...list.filter((i) => i.category === '油烟机').map((i) => i.mm[2] / 1000))
  // Pick one clear wall span and share the centerline of hob and hood.
  const base = list.find((i) => i.placement) || list[0]
  const envelope = { ...base, category: '灶台', mm: [width * 1000, depth * 1000, top * 1000], access: 0.36 }
  let spot = place(r, envelope, s.blocked, s.world.height)
  if (!spot || list.some((i) => i.category === '燃气灶' && i.mm[2] > 530)) {
    for (let item of list) miss(s, item, !explicit.includes(item))
    return
  }
  const { nx, nz } = spot.side
  for (let item of list) {
    let [w, d, h] = item.mm.map((n) => n / 1000),
      delta = item.category === '燃气灶' ? 0 : -(depth - d) / 2
    let x = spot.x + delta * nx,
      z = spot.z + delta * nz,
      y = item.category === '燃气灶' ? 0.84 : 1.47
    add(s, item, !explicit.includes(item), {
      ...spot,
      x,
      z,
      y,
      w,
      d,
      h,
      lo: y,
      hi: y + h,
      poly: footprint(x, z, w, d, spot.angle),
    })
  }
  s.range = spot
  s.blocked.push({ ...spot, hi: 0.84 })
}
function core(s, items, options) {
  const r = s.room,
    role = kind(r.name)
  const explicit = items.filter((i) => i.room === r.name),
    seen = (c) => explicit.some((i) => i.category === c)
  const show = (c) =>
    !seen(c) &&
    !options.excluded?.includes(r.name + '|' + c) &&
    !options.excluded?.includes('位置待确认|' + c)
  function demo(cat, dir, t, more) {
    if (!show(cat)) return
    const item = preview(r, cat, dir, t, more)
    if (!add(s, item, true)) miss(s, item, true)
  }
  for (let i of explicit) {
    if (role === '厨房' && /油烟机|燃气灶/.test(i.category)) continue
    if (!add(s, i)) miss(s, i, false)
  }
  if (role === '厨房') {
    if (!items.some((i) => i.category === '冰箱') && (!options.fridge || options.fridge === r.name))
      demo('冰箱', 'back', 19, { access: 0.45 })
    pairedKitchen(s, explicit, show)
  }
  if (role === '餐厅' && options.fridge === r.name && !items.some((i) => i.category === '冰箱'))
    demo('冰箱', 'back', 20, { access: 0.45 })
  if (role === '卧室' && !seen('中央空调')) demo('挂式空调', 'right', 32)
  if (role === '客厅') {
    const long = r.d > r.w * 1.16
    demo('电视', long ? 'right' : 'back', long ? 73 : 48, {
      sideWall: long,
      target: long ? [r.x, r.b - 2.15] : [r.x, r.t],
    })
    if (!seen('中央空调') && !seen('挂式空调')) demo('柜式空调', 'back', long ? 57 : 88, { access: 0.26 })
  }
  if (role === '阳台') demo('电动晾衣架', null, 50)
}
// Solve every room before visibility filtering. Zooming into a bathroom cannot create a second washer.
export function planWhole(world, items = [], options = {}) {
  const states = world.rooms.map((room) => ({
    room,
    world,
    placed: [],
    blocked: doorSpaces(room),
    fail: [],
    missing: [],
  }))
  for (const s of states) core(s, items, options)
  if (!items.some((i) => /洗衣机|洗烘套装/.test(i.category)) && !options.noWasher) {
    const choices = states
      .filter((s) => ['卫生间', '阳台'].includes(kind(s.room.name)))
      .filter((s) => !options.excluded?.includes(s.room.name + '|洗衣机'))
      .sort(
        (a, b) =>
          Number(kind(a.room.name) === '卫生间') - Number(kind(b.room.name) === '卫生间') ||
          b.room.area - a.room.area,
      )
    const ordered = options.laundry ? choices.filter((s) => s.room.name === options.laundry) : choices
    let hit = false
    for (const s of ordered) {
      const r = s.room,
        cat = '洗衣机'
      const item = preview(r, cat, kind(r.name) === '阳台' && r.w > r.d ? 'right' : 'back', 52, {
        access: 0.39,
      })
      if (add(s, item, true)) {
        hit = true
        break
      }
    }
    if (!hit && ordered.length) ordered[0].missing.push('洗衣机')
  }
  return new Map(states.map((s) => [s.room.name, s]))
}
export function benchCandidates(r, blocked, mm, category, prefer = 'back') {
  return place(r, { category, mm, prefer, collect: true, offset: 50 }, blocked, 3.2) || []
}
