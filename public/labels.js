// Optional on-device hints for short, horizontally printed Chinese room names.
// Only accept close matches. Full OCR is left to the optional vision service.
import { bounds, inside } from './geometry.js'
const vocab =
  '主卧 次卧 卧室 主卧室 次卧室 书房 儿童房 老人房 客房 阳台 生活阳台 洗衣房 客厅 餐厅 客餐厅 起居室 卫生间 主卫 次卫 客卫 洗手间 厨房 厨卫 玄关 过道 走廊 储藏室 衣帽间 门厅'.split(
    ' ',
  )
const templates = []
function ink(bytes) {
  const mask = new Uint8Array(bytes.length / 4)
  for (let i = 0; i < mask.length; i++)
    mask[i] = bytes[i * 4 + 3] > 155 && bytes[i * 4] + bytes[i * 4 + 1] + bytes[i * 4 + 2] < 500 ? 1 : 0
  return mask
}
function vector(idx, w) {
  let l = w,
    r = 0,
    t = Infinity,
    b = 0
  for (let i of idx) {
    const x = i % w,
      y = (i / w) | 0
    l = Math.min(l, x)
    r = Math.max(r, x)
    t = Math.min(t, y)
    b = Math.max(b, y)
  }
  const ar = (r - l + 1) / (b - t + 1),
    v = new Float32Array(512)
  for (let i of idx) {
    const x = Math.floor((((i % w) - l) * 32) / (r - l + 1)),
      y = Math.floor(((((i / w) | 0) - t) * 16) / (b - t + 1))
    v[y * 32 + x] += 1
  }
  let res = v.map(
      (val, j) => val * 4 + (v[j + 1] || 0) + (v[j - 1] || 0) + (v[j - 32] || 0) + (v[j + 32] || 0),
    ),
    len = Math.sqrt(res.reduce((s, a) => s + a * a, 0)) || 1
  return { ar, data: res.map((n) => n / len) }
}
function init() {
  let c = document.createElement('canvas')
  c.width = 160
  c.height = 52
  const g = c.getContext('2d', { willReadFrequently: true })
  for (let name of vocab)
    for (let px of [15, 20, 25, 32]) {
      g.fillStyle = '#fff'
      g.fillRect(0, 0, c.width, c.height)
      g.font = px + 'px "Noto Sans CJK SC","PingFang SC","Microsoft Yahei",sans-serif'
      g.fillStyle = '#333'
      g.fillText(name, 4, 38)
      const mask = ink(g.getImageData(0, 0, c.width, c.height).data),
        a = []
      mask.forEach((v, j) => {
        if (v) a.push(j)
      })
      templates.push({ name, ...vector(a, c.width) })
    }
}
export function labelRooms(plan, rgba, w, h) {
  if (!templates.length) init()
  const mask = ink(rgba)
  for (let room of plan.rooms) {
    const b = bounds(room.points),
      rows = []
    let prev = -10,
      row
    for (let y = Math.ceil(b.t + 4); y < b.b - 4; y++) {
      for (let x = Math.ceil(b.l + 4); x < b.r - 4; x++) {
        let j = y * w + x
        if (!mask[j] || !inside([x, y], room.points)) continue
        if (y - prev > 2) {
          row = { lo: y, hi: y, a: [] }
          rows.push(row)
        }
        row.hi = y
        row.a.push(j)
        prev = y
      }
    }
    let best = 0.884,
      choice
    for (let { lo, hi, a } of rows) {
      if (hi - lo < 8 || hi - lo > 50 || a.length > 3500) continue
      a.sort((i, j) => (i % w) - (j % w))
      let runs = [],
        last = -100
      for (let j of a) {
        if ((j % w) - last > Math.max(4, (hi - lo) * 0.45)) runs.push([])
        runs.at(-1).push(j)
        last = j % w
      }
      for (let pts of runs) {
        if (pts.length < 50) continue
        let v = vector(pts, w)
        if (v.ar < 1.5 || v.ar > 4.7) continue
        for (let t of templates) {
          if (Math.abs(v.ar / t.ar - 1) > 0.18) continue
          let score = 0
          for (let i = 0; i < 512; i++) score += v.data[i] * t.data[i]
          if (score > best) {
            best = score
            choice = t.name
          }
        }
      }
    }
    if (choice) room.name = choice
  }
  return plan
}
