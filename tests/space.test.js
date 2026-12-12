import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, rect, valid, place, inside, intersects, footprint, dist } from '../public/geometry.js'
import { tracePlan, fromVision } from '../public/recognize.js'
import { parseGallery, onRequestGet } from '../functions/api/product.js'
import { onRequestPost as analyze } from '../functions/api/floorplan.js'
import { onRequestPost as chat } from '../functions/api/chat.js'
import { photos } from '../public/photos.js'
import { CATALOG } from '../functions/_lib/catalog.js'
import { readFileSync } from 'node:fs'
import { furnish, doorSpaces } from '../public/interior.js'
test('Sample walls form a continuous partition with one opening per doorway', () => {
  const world = compile()
  assert.equal(world.rooms.length, 7)
  assert.deepEqual(world.warnings, [])
  assert.equal(world.walls.filter((w) => w.names.length === 2).length, 9)
  assert.equal(world.walls.flatMap((w) => w.holes).filter((h) => h.type === 'door').length, 7)
  for (const r of world.rooms) assert(inside(r.center, r.points))
})
test('T junction and duplicate names use split, shared walls', () => {
  const world = compile({
    rooms: [rect(0, 0, 6, 3), rect(0, 3, 3, 3), rect(3, 3, 3, 3)].map((points) => ({
      name: '卧室',
      points,
    })),
  })
  assert.deepEqual(
    world.rooms.map((r) => r.name),
    ['卧室', '卧室2', '卧室3'],
  )
  assert.equal(world.walls.filter((w) => w.names.length === 2).length, 3)
  assert.equal(
    world.walls.reduce((a, w) => a + w.len, 0),
    33,
  )
})
test('Overlapping rectangles are clipped. Contained and self-crossing shapes are rejected', () => {
  const plan = {
    rooms: [
      { name: 'A', points: rect(0, 0, 3, 3) },
      { name: 'B', points: rect(2, 1, 3, 3) },
    ],
  }
  const world = compile(plan)
  assert.equal(world.rooms[1].area, 7)
  assert.equal(world.warnings.length, 1)
  plan.rooms[1].points = rect(0, 0, 1, 1)
  assert.throws(() => compile(plan))
  assert.equal(
    valid([
      [0, 0],
      [4, 3],
      [0, 5],
      [3, 0],
    ]),
    false,
  )
})
test('L-shaped rooms, independent axes and calibration are preserved', () => {
  const data = fromVision(
    {
      rooms: [
        {
          name: 'L',
          points: [
            [0, 0],
            [1, 0],
            [1, 0.5],
            [0.4, 0.5],
            [0.4, 1],
            [0, 1],
          ],
        },
      ],
    },
    1000,
    500,
  )
  data.scale = 0.01
  data.calibrated = true
  const w = compile(data)
  assert.equal(w.w, 10)
  assert.equal(w.d, 5)
  assert.equal(w.rooms[0].area, 35)
  assert(!inside([7, 4], w.rooms[0].points))
})
test('Automatic local division closes a door gap without merging adjacent rooms', () => {
  const w = 600,
    h = 320,
    pix = new Uint8ClampedArray(w * h * 4).fill(255)
  function line(x, y, W, H) {
    for (let a = x; a < x + W; a++)
      for (let b = y; b < y + H; b++) pix.fill(0, (b * w + a) * 4, (b * w + a) * 4 + 3)
  }
  line(20, 20, 560, 8)
  line(20, 294, 560, 8)
  line(20, 20, 8, 280)
  line(572, 20, 8, 280)
  line(296, 20, 8, 100)
  line(296, 172, 8, 130)
  let plan = tracePlan(pix, w, h)
  assert.equal(plan.rooms.length, 2)
  let result = compile(plan)
  assert(result.walls.some((w) => w.names.length === 2 && w.holes.length === 1))
  assert.equal(tracePlan(pix.fill(255), w, h).rooms.length, 0)
})
test('Exact appliance dimensions, left/right rotation and door clearance', () => {
  let w = compile({
    rooms: [{ name: '厨房', points: rect(0, 0, 4, 4) }],
    openings: [{ p: [0, 2], type: 'door', w: 1 }],
  })
  const r = w.rooms[0],
    item = { room: '厨房', category: '冰箱', mm: [905, 716, 1900], placement: 'left' }
  let pos = place(r, item, doorSpaces(r), w.height)
  assert.equal(pos.w, 0.905)
  assert.equal(pos.d, 0.716)
  assert.equal(pos.h, 1.9)
  assert.equal(Math.abs(pos.angle), Math.PI / 2)
  assert(Math.abs(pos.z - 2) > 0.95)
  assert(Math.abs(dist(pos.poly[0], pos.poly[1]) - 0.905) < 1e-6)
  assert(!intersects(pos.poly, doorSpaces(r)[0].poly))
  assert(!place(r, { ...item, mm: [4010, 650, 1960] }, [], w.height))
  assert(!place(r, { ...item, mm: [601, 700, 2800] }, [], w.height))
  assert(!place(r, item, [{ lo: 0, hi: 2.5, poly: footprint(2, 2, 4, 4, 0) }], w.height))
})
test('SKU media and sizes belong to exact entries from original 626 product catalog', () => {
  assert.equal(CATALOG.length, 626)
  for (let [sku, meta] of Object.entries(photos)) {
    assert(CATALOG.find((p) => p.sku === sku).name.includes(meta.model))
    assert.equal(readFileSync(new URL('../public/' + meta.url, import.meta.url))[0], 137)
  }
  const w = compile()
  const kitchen = w.rooms.find((r) => r.name === '厨房')
  assert.equal(
    furnish(kitchen, w, [], 'check').placed.find((v) => v.item.category === '冰箱').item.photo,
    photos['100069084484'].url,
  )
})
test('Gallery only accepts verified JD product id and fixed media path', async () => {
  const html =
    '"item": {"image":["jfs/abc/1.jpg","https://example.org/no.png"]},"product":{"skuId":"555","imageurl":"jfs/abc/1.jpg"}'
  assert.deepEqual(parseGallery(html, '555'), ['jfs/abc/1.jpg'])
  assert.deepEqual(parseGallery(html, '556'), [])
  const res = await onRequestGet({ request: new Request('https://example.org/api/product?sku=9999') })
  assert.equal(res.status, 400)
})
test('Cloud handlers validate unconfigured services and parse provider responses offline', async (t) => {
  const req = (data) =>
    new Request('https://example.org/api', { method: 'POST', body: JSON.stringify(data) })
  const data = { image: 'data:image/png;base64,abcd' }
  assert.equal((await analyze({ request: req(data), env: {} })).status, 503)
  assert.equal((await chat({ request: req({ message: '你好' }), env: {} })).status, 503)
  const env = {
    DEEPSEEK_API_KEY: 'fixture',
    VISION_API_KEY: 'fixture',
    VISION_API_URL: 'https://example.org/v1/chat/completions',
    VISION_MODEL: 'fixture-vision',
  }
  t.mock.method(globalThis, 'fetch', async (_url, opts) => {
    const cfg = JSON.parse(opts.body)
    const content =
      cfg.model === env.VISION_MODEL
        ? {
            rooms: [
              {
                name: '客厅',
                points: [
                  [0, 0],
                  [0.8, 0],
                  [0.8, 0.5],
                  [0, 0.5],
                ],
              },
            ],
            openings: [{ type: 'door', a: [0, 0.2], b: [0, 0.3] }],
          }
        : { answer: '已记录。', record: { facts: ['需要冰箱'] } }
    return Response.json({
      choices: [{ message: { content: JSON.stringify(content) } }],
      usage: { total_tokens: 300 },
    })
  })
  let res = await (await analyze({ request: req(data), env })).json()
  assert.equal(res.layout.rooms[0].points.length, 4)
  assert.equal(res.layout.openings[0].type, 'door')
  const reply = await (await chat({ request: req({ message: '需要冰箱' }), env })).json()
  assert.equal(reply.record.facts[0], '需要冰箱')
})

test('3D case bounds include front panels and handles without adding to specified size', async () => {
  // The TV material uses a CanvasTexture. The fixture only needs its geometry.
  const old = globalThis.document
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ createLinearGradient: () => ({ addColorStop() {} }), fillRect() {} }),
    }),
  }
  try {
    const { device } = await import('../public/interior.js')
    const T = await import('../public/vendor/three.js')
    for (const category of ['冰箱', '洗衣机', '柜式空调', '电视', '燃气灶']) {
      let root = new T.Group()
      device(
        root,
        { x: 0, y: 0.01, z: 0, w: 0.905, h: 1.9, d: 0.716, angle: 0, item: { category } },
        () => {},
      )
      root.updateMatrixWorld()
      let min = new T.Vector3(1e6, 1e6, 1e6),
        max = new T.Vector3(-1e6, -1e6, -1e6)
      root.traverse((o) => {
        if (!o.isMesh) return
        let p = o.geometry.attributes.position,
          v = new T.Vector3()
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)
          min.min(v)
          max.max(v)
        }
      })
      assert.deepEqual(
        max
          .sub(min)
          .toArray()
          .map((n) => Math.round(n * 1000)),
        [905, 1900, 716],
      )
    }
  } finally {
    if (old === undefined) delete globalThis.document
    else globalThis.document = old
  }
})
