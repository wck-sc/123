import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, rect, sample, fits, inside, intersects } from '../public/geometry.js'
import { tracePlan } from '../public/recognize.js'
import { kind, suggestLiving, mergeLiving, hasLiving } from '../public/rooms.js'
import { planWhole } from '../public/planner.js'
import { fresh, listen, parseGaps, putNeed, measureLine } from '../public/interview.js'

const room = (name, ...xy) => ({ name, points: rect(...xy) })
const list = (map) => [...map.values()].flatMap((s) => s.placed)
const names = (entry) => entry.placed.map((v) => v.item.category)
const world = (rooms) => compile({ rooms })
function raster(lines) {
  const w = 800,
    h = 600,
    pixels = new Uint8ClampedArray(w * h * 4).fill(255)
  for (let [x, y, u, v] of lines)
    for (let a = x; a <= u; a++)
      for (let b = y; b <= v; b++) pixels.fill(0, 4 * (b * w + a), 4 * (b * w + a) + 3)
  return tracePlan(pixels, w, h)
}
test('A wide external opening does not leak the living room into the outside region', () => {
  const p = raster([
    [25, 25, 771, 34],
    [25, 25, 34, 560],
    [760, 25, 771, 560],
    [25, 550, 423, 560],
    [638, 550, 771, 560],
    [235, 25, 245, 200],
    [235, 277, 245, 560],
  ])
  assert.equal(p.rooms.length, 2)
  const i = suggestLiving(p)
  assert(inside([482, 312], p.rooms[i].points))
  assert(p.openings.some((o) => o.type === 'window' && o.raw >= 200))
})
test('A sliding door divides the balcony from the living room but keeps an actual opening', () => {
  const p = raster([
    [25, 25, 771, 34],
    [25, 25, 34, 560],
    [760, 25, 771, 560],
    [25, 550, 771, 560],
    [25, 415, 306, 425],
    [507, 415, 771, 425],
  ])
  assert.equal(p.rooms.length, 2)
  assert(
    compile(p).walls.some(
      (w) => w.names.length === 2 && w.holes.some((h) => h.width > 2 && h.type === 'door'),
    ),
  )
})
test('Two facing corners at hallway ends must not invent a separate room', () => {
  const p = raster([
    [25, 25, 771, 34],
    [25, 25, 34, 560],
    [760, 25, 771, 560],
    [25, 550, 771, 560],
    [25, 240, 260, 250],
    [480, 240, 771, 250],
    [250, 25, 260, 250],
    [480, 25, 490, 250],
  ])
  assert.equal(p.rooms.length, 3)
  assert(p.rooms.some((r) => inside([330, 180], r.points) && inside([330, 360], r.points)))
})
test('Local fallback recovers a missing living polygon without overwriting bedrooms', () => {
  const missing = { scale: 1, rooms: [room('主卧', 0, 0, 3, 4)], openings: [] }
  const local = { rooms: [room('起居室', 3, 0, 5, 4)] }
  assert.equal(suggestLiving(missing), -1)
  assert(hasLiving(mergeLiving(missing, local)))
  assert.equal(missing.rooms.length, 2)
  assert(missing.rooms[1].inferred)
  assert.equal(missing.rooms[0].name, '主卧')
  assert.equal(kind('客餐厅'), '客厅')
  assert.equal(suggestLiving({ rooms: [room('厨房', 0, 0, 4, 3), room('主卧', 4, 0, 6, 3)] }), -1)
  assert.equal(suggestLiving({ rooms: [room('厨房', 0, 0, 4, 3), room('房间1', 4, 0, 6, 3)] }), 1)
})
test('Uploaded three-bedroom layout uses same large-appliance rules as sample, no overlapping bodies', () => {
  for (const src of [sample, { ...sample, sample: false }]) {
    const plan = planWhole(compile(src))
    assert.equal(list(plan).length, 10)
    for (let n of ['儿童房', '主卧', '次卧']) assert.deepEqual(names(plan.get(n)), ['挂式空调'])
    assert.deepEqual(names(plan.get('客厅')), ['电视', '柜式空调'])
    assert.deepEqual(names(plan.get('厨房')), ['冰箱', '油烟机', '燃气灶'])
    assert.deepEqual(names(plan.get('阳台')), ['电动晾衣架', '洗衣机'])
    assert.deepEqual(names(plan.get('卫生间')), [])
    for (const state of plan.values()) {
      assert.deepEqual(state.missing, [])
      for (let a of state.placed) {
        assert(fits(state.room, a.poly))
        for (let b of state.placed)
          if (b !== a && a.hi > b.lo && b.hi > a.lo) assert(!intersects(a.poly, b.poly))
      }
    }
    const [, hood, stove] = plan.get('厨房').placed
    assert(hood.y > stove.hi && hood.side.wall === stove.side.wall)
    assert(Math.abs((hood.x - stove.x) * hood.side.ux + (hood.z - stove.z) * hood.side.uz) < 1e-8)
  }
})
test('Washer uses the bathroom if there is no balcony or not enough space. No washer is duplicated.', () => {
  for (const tiny of [[], [room('阳台', 0, 4, 1, 0.62)]]) {
    const w = world([room('客餐厅', 0, 0, 5, 4), room('卫生间', 5, 0, 2, 2.2), ...tiny])
    const plan = planWhole(w)
    assert.deepEqual(names(plan.get('卫生间')), ['洗衣机'])
    assert.equal(list(plan).filter((v) => v.item.category === '洗衣机').length, 1)
    if (tiny.length) assert(plan.get('阳台').missing.includes('电动晾衣架'))
  }
  const p = planWhole(compile(), [], { laundry: '卫生间', excluded: ['客厅|电视'] })
  assert.deepEqual(names(p.get('阳台')), ['电动晾衣架'])
  assert.deepEqual(names(p.get('卫生间')), ['洗衣机'])
  assert.deepEqual(names(p.get('客厅')), ['柜式空调'])
})
test('Vertical balcony aligns the rack along the long axis. A specified trial replaces the duplicate', () => {
  const w = world([room('阳台', 0, 0, 1.5, 3.7), room('主卫', 1.5, 0, 2.45, 3)])
  const item = { room: '主卫', category: '洗衣机', mm: [580, 620, 865] }
  const p = planWhole(w, [item])
  const rack = p.get('阳台').placed[0]
  assert(Math.abs(Math.sin(rack.angle)) > 0.99 && rack.y > 2.3)
  assert.deepEqual(names(p.get('阳台')), ['电动晾衣架'])
  assert.equal(p.get('主卫').placed[0].item, item)
})
test('Concave living and separate kitchen respect polygon bounds and original orientation', () => {
  const p = planWhole(
    world([
      {
        name: '起居室',
        points: [
          [0, 0],
          [4, 0],
          [4, 2],
          [6, 2],
          [6, 6],
          [0, 6],
        ],
      },
      room('厨房', 4, 0, 2, 2),
    ]),
  )
  assert.deepEqual(names(p.get('起居室')), ['电视', '柜式空调'])
  for (let s of p.values()) for (let v of s.placed) assert(fits(s.room, v.poly))
})
test('Unambiguous niche sizes convert correctly and appliance specs never silently become niche sizes', () => {
  assert.deepEqual(parseGaps('宽 90 厘米，进深65公分，高1.92米'), [900, 650, 1920])
  assert.deepEqual(parseGaps('90 x 70 x 194 cm'), [900, 700, 1940])
  assert.deepEqual(parseGaps('机身宽 899 mm 高1900mm'), [null, null, null])
  assert.deepEqual(parseGaps('高 190，宽90'), [null, null, null])
  assert.deepEqual(parseGaps('宽度约880毫米'), [880, null, null])
})
test('Customer interview separates fridge and washer, asks only for missing dimensions, no products', () => {
  const s = fresh()
  let answer = listen(
    s,
    '我家三口人，一周买一次菜，冰箱想嵌入，预留宽90厘米，深65厘米，高190厘米，洗衣机放卫生间，阳台要电动晾衣架，客厅不要电视，主卧要挂机',
  )
  assert.deepEqual(s.zones.冰箱.mm, [900, 650, 1900])
  assert.equal(s.zones.洗衣机.room, '卫生间')
  assert.equal(s.needs.find((n) => n.category === '电视').status, '不需要')
  assert.equal(s.needs.find((n) => n.category === '挂式空调').room, '主卧')
  assert(s.clues.length && s.family)
  assert.doesNotMatch(answer, /SKU|型号|推荐/)
  answer = listen(s, '净宽62厘米，净深650毫米')
  assert.equal(measureLine(s.zones.洗衣机), '620 × 650 × 待测 mm')
  assert.match(answer, /净高量过吗/)
  listen(s, '高880')
  assert.deepEqual(s.zones.洗衣机.mm, [620, 650, 880])
  putNeed(s, { room: '客厅', category: '电视', status: '已有' })
  assert.equal(s.needs.filter((n) => n.category === '电视').length, 1)
})
test('Lifestyle hints, alternatives and questions are not confirmed purchases', () => {
  const s = fresh()
  listen(s, '有宝宝，一周买一次菜')
  listen(s, '想问问洗衣机放阳台还是卫生间？')
  assert.equal(s.zones.洗衣机.room, '')
  assert.equal(s.needs.length, 0)
  assert(s.clues.length === 2)
  assert(!listen(s, '想买电饭煲').includes('SKU'))
})

test('Follow-ups move on after the customer answers or skips, and uncertainties remain unconfirmed', () => {
  const s = fresh()
  assert.match(listen(s, '每周买一次菜'), /冷冻肉类/)
  assert.match(listen(s, '平时主要是冷冻肉类'), /净宽/)
  assert(s.storage)
  listen(s, '冰箱还没量')
  assert.doesNotMatch(listen(s, '我家三口人'), /净宽/)
  listen(s, '我不想买洗衣机')
  assert(!s.needs.some((n) => n.status === '需要'))
})
