import * as T from './vendor/three.js'
import { V, group, floor, wallGroup, shade, batch, dispose, ceiling } from './draw.js'
import { furnish, device } from './interior.js'
import { compile, clamp, inside, project, sample } from './geometry.js'
import { kind } from './rooms.js'
import { planWhole } from './planner.js'
import { paintSoftware } from './software.js'

export class Studio {
  constructor(canvas, layer, onRoom, onDevice, notify) {
    this.canvas = canvas
    this.layer = layer
    this.onRoom = onRoom
    this.onDevice = onDevice
    this.notify = notify
    this.dim = document.getElementById('dimensions')
    this.scene = new T.Scene()
    this.world = compile()
    this.active = '全屋'
    this.mode = 'home'
    this.view = 'orbit'
    this.items = []
    this.options = {}
    this.ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 350)
    this.persp = new T.PerspectiveCamera(76, 1, 0.022, 120)
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true })
    if (gl) {
      const r = (this.renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true }))
      r.shadowMap.enabled = true
      r.shadowMap.type = T.PCFSoftShadowMap
      r.shadowMap.autoUpdate = false
    } else this.ctx = canvas.getContext('2d')
    canvas.dataset.renderer = gl ? 'WebGL2' : 'Canvas'
    this.sun = new T.DirectionalLight(0xfff2df, 2.08)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.00022
    this.sun.shadow.normalBias = 0.016
    this.hemi = new T.HemisphereLight(0xfff5ee, 0xe2dbd4, 1.58)
    this.fill = new T.DirectionalLight(0xe3ecff, 0.72)
    this.fill.position.set(4, 5, -4)
    this.scene.add(this.hemi, this.sun, this.sun.target, this.fill)
    this.watch()
    this.reset()
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.resize()
  }
  get room() {
    return this.world.rooms.find((r) => r.name === this.active)
  }
  get focus() {
    return this.room || this.world
  }
  setLayout(plan) {
    this.world = compile(plan || sample)
    this.active = '全屋'
    this.reset()
    const tv = this.placed.find((v) => v.item.category === '电视' && kind(v.item.room) === '客厅')
    if (tv?.side.nx > 0.8) this.phi = 0.38
  }
  selectRoom(name, face) {
    this.active = name
    this.reset(face)
  }
  setView(v) {
    this.view = v
    this.reset()
  }
  setMode(m) {
    this.mode = m
    this.rebuild()
  }
  setItems(items) {
    this.items = items
    this.rebuild()
  }
  check(item) {
    let r = this.world.rooms.find((r) => r.name === item.room)
    if (!r) return null
    const list = this.items
      .filter((i) => i !== item && !(i.category === item.category && i.room === r.name))
      .concat(item)
    return planWhole(this.world, list, this.options)
      .get(r.name)
      .placed.find((v) => v.item === item)
  }
  resize() {
    let w = this.canvas.clientWidth,
      h = this.canvas.clientHeight
    if (!w || !h) return
    this.W = w
    this.H = h
    if (this.renderer) {
      this.renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio, 1.25), 2))
      this.renderer.setSize(w, h, false)
    } else {
      let k = Math.min(1.35, 1250 / Math.max(w, h))
      this.canvas.width = w * k
      this.canvas.height = h * k
    }
    this.dirty()
  }
  reset(face) {
    if (face == null && this.room) {
      const list = this.arranged?.get(this.room.name)?.placed || []
      const main = list.find((v) => ['冰箱', '电视', '挂式空调', '洗衣机'].includes(v.item.category))
      if (main) face = main.angle
    }
    this.phi = face != null ? face - 0.28 : this.room ? -0.24 : -0.38
    if (this.room && kind(this.active) === '阳台' && !this.items.some((i) => i.room === this.active)) {
      this.phi = (this.room.w > this.room.d ? 0 : Math.PI / 2) - 0.54
    }
    this.pitch = this.room ? 0.65 : 0.844
    this.zoom = 1
    this.tx = 0
    this.tz = 0
    this.walkPhi = face ?? 0
    this.walkPitch = -0.17
    ;[this.cx, this.cz] = (
      this.room ||
      this.world.rooms.find((r) => kind(r.name) === '客厅') ||
      this.world.rooms[0]
    ).center
    this.rebuild()
  }
  rebuild() {
    const p = this.world,
      a = this.focus
    if (this.root) dispose(this.root)
    const root = (this.root = group(this.scene))
    this.hits = []
    this.targets = []
    this.placed = []
    this.failed = []
    this.arranged = planWhole(p, this.items, this.options)
    this.missing = []
    for (const [name, s] of this.arranged)
      for (const cat of s.missing) this.missing.push(name + ' · ' + cat)

    let spread = Math.max(a.w, a.d, 3.5)
    this.sun.target.position.set(a.x, 0, a.z)
    this.sun.position.set(a.x - 12, 23, a.z + 9)
    const span = spread * 0.84 + 1
    Object.assign(this.sun.shadow.camera, {
      left: -span,
      right: span,
      top: span,
      bottom: -span,
      near: 0.1,
      far: 100,
    })
    this.sun.shadow.camera.updateProjectionMatrix()
    for (let r of p.rooms) {
      let show = !this.room || r === this.room
      if (!show) {
        if (this.items.some((i) => i.room === r.name)) this.failed.push(...this.arranged.get(r.name).fail)
        continue
      }
      const part = group(root)
      floor(part, r, this.mode)
      if (this.view === 'inside') ceiling(part, r, p.height)
      shade(part, r.x, r.z, r.w * 1.33, r.d * 1.34, 0.89, -0.321)
      let { placed, fail } = furnish(r, p, this.items, this.mode, part, this.arranged.get(r.name))
      this.failed.push(...fail)
      this.placed.push(...placed)
      if (this.mode !== 'structure')
        for (let v of placed) {
          device(part, v, (error) => {
            if (error && !v.demo) this.notify('贴图暂未载入，保留按尺寸生成的机身')
            this.dirty()
          })
          let hit = new T.Mesh(new T.BoxGeometry(v.w, v.h, v.d))
          hit.position.set(v.x, v.y + v.h / 2, v.z)
          hit.rotation.y = v.angle
          hit.updateMatrixWorld()
          hit.userData.item = v.item
          this.hits.push(hit)
          if (this.room || this.mode === 'devices')
            this.targets.push({
              title: v.item.category,
              point: V(v.x, v.y + v.h * 0.88, v.z),
              item: v.item,
              active: !v.demo,
            })
        }
      if (!this.room && this.mode !== 'devices') {
        let [x, z] = r.center
        if (p.sample && r.name === '客厅') z = 4.63
        this.targets.push({
          roomName: r.name,
          title: r.name + (this.view === 'plan' && p.calibrated ? ' · ' + r.area.toFixed(1) + '㎡' : ''),
          point: V(x, this.view === 'plan' ? 0 : 0.6, z),
          active: this.items.some((i) => i.room === r.name),
        })
      }
      batch(part)
    }
    this.partitions = p.walls.filter((w) => !this.room || w.names.includes(this.active)).map((w) => ({ w }))
    this.lastWallKey = null
    this.updateWalls()
    this.labels()
    this.measured =
      this.room && this.mode !== 'structure' && this.view !== 'inside'
        ? this.placed.filter((v) => !v.demo).at(-1)
        : null
    this.dim.replaceChildren()
    if (this.measured) this.prepareSizes()
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true
    this.dirty()
  }
  updateWalls() {
    const key = Math.round(this.phi * 10)
    if (key === this.lastWallKey) return
    this.lastWallKey = key
    const a = this.focus,
      p = this.world
    for (let part of this.partitions) {
      let { w } = part,
        ext = w.names.length === 1 || this.room
      let vx = (w.b[1] - w.a[1]) / w.len,
        vz = -(w.b[0] - w.a[0]) / w.len
      if (this.room && w.names[0] !== this.active) {
        vx = -vx
        vz = -vz
      }
      let dot = vx * Math.sin(this.phi) + vz * Math.cos(this.phi)
      let high = this.view === 'inside' || this.mode === 'structure'
      let h =
        this.view === 'plan'
          ? 0.155
          : high
            ? p.height
            : ext
              ? dot > 0.16
                ? 0.285
                : Math.min(p.height, this.room ? p.height : 2.38)
              : 1.36
      if (this.mode === 'devices' && this.view === 'orbit') h = ext && dot > 0.16 ? 0.25 : ext ? 1.65 : 0.92
      if (this.mode !== 'structure' && this.view === 'orbit' && dot < 0.04) {
        const hung = this.placed.filter((v) => v.side.wall === w && v.y > 0)
        if (hung.length) h = Math.min(p.height, Math.max(h, ...hung.map((v) => v.y + v.h + 0.095)))
      }
      if (part.height === h) continue
      if (part.group) dispose(part.group)
      part.height = h
      part.group = wallGroup(this.root, w, h, this.view === 'plan')
      batch(part.group)
      if (this.renderer) this.renderer.shadowMap.needsUpdate = true
    }
  }
  labels() {
    this.layer.replaceChildren()
    for (let t of this.targets) {
      let b = document.createElement('button')
      b.className = 'pin' + (t.active ? ' chosen' : '')
      b.textContent = t.title
      if (t.item) {
        b.dataset.appliance = t.item.category
        b.dataset.room = t.item.room
        b.classList.add('devicePin')
      }
      b.title = t.item ? '查看' + t.title : '进入' + t.title
      b.onclick = () => (t.item ? this.onDevice(t.item) : this.onRoom(t.roomName || t.title))
      this.layer.append(b)
      t.el = b
    }
  }
  dirty() {
    if (!this.tick)
      this.tick = requestAnimationFrame(() => {
        this.tick = null
        this.draw()
      })
  }
  camera() {
    const a = this.focus,
      aspect = this.W / this.H
    if (this.view === 'inside') {
      let c = this.persp
      c.aspect = aspect
      c.fov = clamp(76 / this.zoom, 37, 99)
      c.position.set(this.cx, Math.min(this.world.height * 0.62, 1.62), this.cz)
      c.rotation.order = 'YXZ'
      c.rotation.set(this.walkPitch, this.walkPhi, 0)
      c.updateProjectionMatrix()
      c.updateMatrixWorld()
      return c
    }
    const c = this.ortho,
      p = this.view === 'plan' ? 0 : this.phi,
      el = this.view === 'plan' ? Math.PI / 2 - 0.00001 : this.pitch
    let dir = V(Math.sin(p) * Math.cos(el), Math.sin(el), Math.cos(p) * Math.cos(el))
    let h =
      this.mode === 'structure' ? this.world.height : this.view === 'plan' ? 0.1 : this.room ? 2.71 : 2.26
    const center = V(a.x, h * 0.47, a.z)
    c.position.copy(center).addScaledVector(dir, 80)
    c.lookAt(center)
    c.updateMatrixWorld()
    let coords = (this.room ? [this.room] : this.world.rooms).flatMap((r) =>
      r.points.flatMap(([x, z]) => [-0.2, h].map((y) => V(x, y, z).applyMatrix4(c.matrixWorldInverse))),
    )
    let xs = coords.map((v) => v.x),
      ys = coords.map((v) => v.y)
    let l = Math.min(...xs),
      r = Math.max(...xs),
      b = Math.min(...ys),
      t = Math.max(...ys)
    let padX = this.W < 600 ? 1.105 : 1.155,
      padY = this.H < 515 ? 1.46 : this.H < 740 ? 1.42 : 1.37
    let size = Math.max(((r - l) * padX) / aspect, (t - b) * padY) / this.zoom
    let dx = (r + l) / 2 + this.tx + (this.W > 640 ? 0.016 : 0) * size * aspect,
      dy = (t + b) / 2 + this.tz - 0.008 * size
    Object.assign(c, {
      left: dx - (size * aspect) / 2,
      right: dx + (size * aspect) / 2,
      top: dy + size / 2,
      bottom: dy - size / 2,
    })
    c.updateProjectionMatrix()
    this.pixel = size / this.H
    return c
  }
  draw() {
    if (!this.W) return
    this.updateWalls()
    const c = (this.cam = this.camera())
    this.scene.updateMatrixWorld()
    if (this.renderer) this.renderer.render(this.scene, c)
    else paintSoftware(this.root, c, this.ctx)
    if (this.measured) this.projectSizes(c)
    const occupied = []
    for (let t of this.targets) {
      let p = t.point.clone().project(c),
        x = ((p.x + 1) * this.W) / 2,
        y = ((1 - p.y) * this.H) / 2
      let b = t.el
      b.hidden =
        this.hiddenLabels ||
        this.view === 'inside' ||
        p.z > 1 ||
        p.z < -1 ||
        x < 18 ||
        x > this.W - 18 ||
        y < 50 ||
        y > this.H - 50
      if (b.hidden) continue
      const width = b.offsetWidth,
        anchorX = x,
        anchorY = y
      x = clamp(x, width / 2 + 4, this.W - width / 2 - 4)
      const start = y - (t.item ? 19 : 0),
        floor = t.item && this.W <= 800 ? 119 : 68
      const candidates = [0, -32, 39, -64, 71, -96, 103, -128, 135].map((dy) => start + dy)
      y =
        candidates.find(
          (v) =>
            v > floor &&
            v < this.H - 54 &&
            !occupied.some((q) => Math.abs(q.y - v) < 31 && Math.abs(q.x - x) < (q.w + width) / 2 + 3),
        ) ?? clamp(start, floor, this.H - 54)
      if (t.item) {
        const dx = anchorX - x,
          dy = anchorY - y + b.offsetHeight * 0.2
        b.style.setProperty('--ax', dx + 'px')
        b.style.setProperty('--ay', dy + 'px')
        b.style.setProperty('--distance', Math.hypot(dx, dy) + 'px')
        b.style.setProperty('--angle', Math.atan2(dy, dx) + 'rad')
      }
      occupied.push({ x, y, w: width })
      b.style.left = x + 'px'
      b.style.top = y + 'px'
    }
    document.getElementById('needle').style.transform =
      'rotate(' +
      -1 * (this.view === 'plan' ? 0 : this.view === 'inside' ? this.walkPhi : this.phi) +
      'rad)'
  }

  prepareSizes() {
    const v = this.measured,
      ns = 'http://www.w3.org/2000/svg'
    const add = (tag, cls) => {
      let n = document.createElementNS(ns, tag)
      n.setAttribute('class', cls)
      this.dim.append(n)
      return n
    }
    this.lines = ['宽', '深', '高'].map((name, i) => {
      const line = add('path', 'measure'),
        a = add('circle', 'measure-dot'),
        b = add('circle', 'measure-dot')
      const bg = add('rect', 'measure-bg'),
        label = add('text', 'measure-text')
      label.textContent = name + (v.item.axes?.[i] === false ? '约' : ' ') + v.item.mm[i] + ' mm'
      return { line, a, b, bg, label }
    })
  }
  projectSizes(c) {
    let v = this.measured
    this.dim.style.display = this.hiddenLabels ? 'none' : 'block'
    let pt = (x, y, z) => {
      const p = V(x, y, z)
        .applyAxisAngle(V(0, 1, 0), v.angle)
        .add(V(v.x, v.y, v.z))
        .project(c)
      return [((p.x + 1) * this.W) / 2, ((1 - p.y) * this.H) / 2]
    }
    const dx = v.w / 2,
      dz = v.d / 2,
      top = v.h
    const back = Math.cos(this.phi - v.angle) < 0 && this.view !== 'plan' ? -1 : 1
    const side = Math.sin(this.phi - v.angle) > 0 ? 1 : -1
    const edges = [
      [pt(-dx, 0, dz * back), pt(dx, 0, dz * back)],
      [pt(dx * side, 0, -dz), pt(dx * side, 0, dz)],
      [pt(-dx * side, 0, dz * back), pt(-dx * side, top, dz * back)],
    ]
    const middle = pt(0, v.h / 2, 0),
      boxes = []
    const attrs = (el, props) => {
      for (let k in props) el.setAttribute(k, props[k])
    }
    this.lines.forEach(({ line, a, b, bg, label }, i) => {
      let [p, q] = edges[i],
        x = (p[0] + q[0]) / 2,
        y = (p[1] + q[1]) / 2,
        dx = x - middle[0],
        dy = y - middle[1],
        len = Math.hypot(dx, dy) || 1
      let tiny = this.W < 580,
        off = tiny ? 13 : 17,
        ww = tiny ? 72 : 83
      const hide = (i === 2 && this.view === 'plan') || x < 0 || x > this.W || y < 0 || y > this.H
      for (let e of [line, a, b, bg, label]) e.style.display = hide ? 'none' : ''
      if (hide) return
      dx /= len
      dy /= len
      let px = p[0] + dx * off,
        py = p[1] + dy * off,
        qx = q[0] + dx * off,
        qy = q[1] + dy * off
      attrs(line, { d: 'M' + p.join(' ') + 'L' + px + ' ' + py + 'L' + qx + ' ' + qy + 'L' + q.join(' ') })
      attrs(a, { cx: px, cy: py, r: 2.4 })
      attrs(b, { cx: qx, cy: qy, r: 2.4 })
      x += dx * (off + ww * 0.36)
      y += dy * (off + 11)
      x = clamp(x, ww / 2 + 2, this.W - ww / 2 - 2)
      for (let j = 0; j < 3 && boxes.some((b) => Math.abs(b.x - x) < ww && Math.abs(b.y - y) < 23); j++)
        y += 23
      boxes.push({ x, y })
      attrs(bg, { x: x - ww / 2, y: y - 10, width: ww, height: 20, rx: 5 })
      attrs(label, { x, y: y + 3.5, 'font-size': tiny ? 10 : 11 })
    })
  }
  pick(e) {
    if (!this.cam) return
    let b = this.canvas.getBoundingClientRect(),
      u = ((e.clientX - b.left) / b.width) * 2 - 1,
      v = 1 - ((e.clientY - b.top) / b.height) * 2
    const ray = new T.Raycaster()
    ray.setFromCamera({ x: u, y: v }, this.cam)
    const target = ray.intersectObjects(this.hits, false)[0]
    if (target) {
      this.onDevice(target.object.userData.item)
      return
    }
    if (this.room || this.view === 'inside') return
    let a = ray.ray.direction,
      o = ray.ray.origin
    let f = this.world.rooms.find((r) =>
      inside([o.x - (o.y * a.x) / a.y, o.z - (o.y * a.z) / a.y], r.points),
    )
    if (f) this.onRoom(f.name)
  }
  move(right, forward) {
    let s = Math.sin(this.walkPhi),
      c = Math.cos(this.walkPhi),
      x = this.cx + c * right - s * forward,
      z = this.cz - s * right - c * forward
    const rooms = this.room ? [this.room] : this.world.rooms
    if (!rooms.some((r) => inside([x, z], r.points))) return
    if (
      this.partitions.some(({ w }) => {
        let p = project([x, z], w.a, w.b)
        return (
          p.distance < 0.195 &&
          !w.holes.some((o) => o.type === 'door' && Math.abs(o.mid - p.offset) < o.width / 2 - 0.1)
        )
      })
    )
      return
    this.cx = x
    this.cz = z
    this.dirty()
  }
  magnify(ratio) {
    this.zoom = clamp(this.zoom * ratio, 0.64, 3.5)
    this.dirty()
  }
  watch() {
    const c = this.canvas,
      points = new Map()
    let drag = false,
      last = 0
    c.onpointerdown = (e) => {
      c.focus({ preventScroll: true })
      c.setPointerCapture(e.pointerId)
      points.set(e.pointerId, [e.clientX, e.clientY])
      drag = points.size > 1
      last = 0
    }
    c.onpointermove = (e) => {
      let before = points.get(e.pointerId)
      if (!before) return
      let dx = e.clientX - before[0],
        dy = e.clientY - before[1]
      if (!drag && Math.abs(dx) + Math.abs(dy) < 4) return
      points.set(e.pointerId, [e.clientX, e.clientY])
      drag = true
      if (points.size >= 2) {
        let [a, b] = points.values(),
          len = Math.hypot(a[0] - b[0], a[1] - b[1])
        if (last > 0) this.magnify(len / last)
        last = len
      } else if (this.view === 'inside') {
        this.walkPhi += dx * 0.006
        this.walkPitch = clamp(this.walkPitch + dy * 0.006, -1.44, 1.28)
      } else if (this.view === 'plan' || e.shiftKey || e.buttons === 2) {
        this.tx -= dx * this.pixel
        this.tz += dy * this.pixel
      } else {
        this.phi -= dx * 0.008
        this.pitch = clamp(this.pitch + dy * 0.006, 0.17, 1.5)
      }
      this.dirty()
    }
    c.onpointerup = (e) => {
      if (!drag && points.has(e.pointerId)) this.pick(e)
      points.delete(e.pointerId)
    }
    c.onpointercancel = (e) => points.delete(e.pointerId)
    c.oncontextmenu = (e) => e.preventDefault()
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.magnify(Math.exp(-e.deltaY * 0.0012))
      },
      { passive: false },
    )
    c.onkeydown = (e) => {
      if (this.view !== 'inside') return
      const v = {
        w: [0, 0.13],
        a: [-0.13, 0],
        s: [0, -0.13],
        d: [0.13, 0],
        arrowup: [0, 0.13],
        arrowdown: [0, -0.13],
        arrowleft: [-0.13, 0],
        arrowright: [0.13, 0],
      }[e.key.toLowerCase()]
      if (v) {
        e.preventDefault()
        this.move(...v)
      }
    }
  }
}
