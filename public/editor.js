import { labelRooms } from './labels.js'
import { compile, dist, project, inside, roomCenter, clamp, valid } from './geometry.js'
import { tracePlan, fromVision } from './recognize.js'
const tools = {
  edit: '选择房间后可拖动顶点。点击已有门窗标记可移除。',
  draw: '按边界依次点出角点，最后再点起点闭合房间。',
  door: '先填门宽，再点墙面标记门洞。点已有标记可删除。',
  window: '先填窗宽，再点墙面标记窗户。点已有标记可删除。',
  scale: '请依次点击图中一段已知长度的两个端点，再填实际毫米数。',
}
export function setupEditor({ $, api, resizeImage, toast, applyLayout }) {
  const dlg = $('floorDialog'),
    canvas = $('planEditor'),
    ctx = canvas.getContext('2d')
  let plan,
    img,
    data,
    active = -1,
    tool = 'edit',
    drawing = [],
    undo = [],
    drag = null,
    version = 0,
    ruler = [],
    pending = false,
    original
  const toolBtns = [...document.querySelectorAll('[data-tool]')]
  function setTool(t) {
    tool = t
    drawing = []
    drag = null
    if (t === 'scale') {
      ruler = []
      plan.calibrated = false
      $('length').value = ''
    }
    if (t === 'door' || t === 'window') $('opening').value = t === 'door' ? 900 : 1500
    toolBtns.forEach((b) => b.classList.toggle('active', t === b.dataset.tool))
    $('editHint').textContent = tools[t]
    paint()
  }
  const u = () => canvas.width / (canvas.getBoundingClientRect().width || canvas.width)
  function coords(e) {
    let r = canvas.getBoundingClientRect()
    return [
      clamp((e.clientX - r.left) / r.width, 0, 1) * canvas.width,
      clamp((e.clientY - r.top) / r.height, 0, 1) * canvas.height,
    ]
  }
  function paint() {
    if (!img || !plan) return
    let m = u()
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    function line(pts, color, fill = null) {
      if (!pts.length) return
      ctx.beginPath()
      pts.forEach((p) => ctx.lineTo(...p))
      ctx.strokeStyle = color
      ctx.lineWidth = 2 * m
      if (fill) {
        ctx.closePath()
        ctx.fillStyle = fill
        ctx.fill()
      }
      ctx.stroke()
    }
    function dot(p, c, r = 4) {
      ctx.beginPath()
      ctx.arc(...p, r * m, 0, Math.PI * 2)
      ctx.fillStyle = c
      ctx.fill()
      ctx.strokeStyle = 'white'
      ctx.lineWidth = m * 1.5
      ctx.stroke()
    }
    plan.rooms.forEach((r, i) => {
      line(r.points, i === active ? '#ed483b' : '#197972', i === active ? '#fa55443b' : '#13b6aa30')
      if (i === active) r.points.forEach((p) => dot(p, '#f34540'))
      let [x, y] = roomCenter(r.points)
      ctx.font = 'bold ' + m * 12 + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      let w = ctx.measureText(r.name).width + 12 * m
      ctx.fillStyle = i === active ? '#c73b33' : '#1e4545e6'
      ctx.fillRect(x - w / 2, y - 10 * m, w, 20 * m)
      ctx.fillStyle = 'white'
      ctx.fillText(r.name, x, y)
    })
    for (let o of plan.openings) {
      const c = o.type === 'door' ? '#d98a00' : '#2366dd',
        s = nearest(o.p)
      if (s) {
        let len = o.w / plan.scale / 2
        line(
          [-1, 1].map((j) => [s.q[0] + j * len * s.ux, s.q[1] + j * len * s.uz]),
          c,
        )
      }
      dot(o.p, c, 5)
    }
    line(drawing, '#dd443e')
    drawing.forEach((p) => dot(p, '#dd443e'))
    line(ruler, '#2668ff')
    ruler.forEach((p) => dot(p, '#2668ff'))
  }
  function refresh() {
    const root = $('planRooms')
    root.replaceChildren()
    for (let [i, r] of plan.rooms.entries()) {
      let row = document.createElement('div'),
        b = document.createElement('button'),
        x = document.createElement('button')
      b.textContent = r.name
      b.classList.toggle('active', i === active)
      b.onclick = () => {
        active = i
        setTool('edit')
        refresh()
      }
      x.textContent = '×'
      x.title = '移除' + r.name
      x.onclick = () => {
        snapshot()
        plan.rooms.splice(i, 1)
        active = Math.min(i, plan.rooms.length - 1)
        refresh()
      }
      row.append(b, x)
      root.append(row)
    }
    $('roomName').value = plan.rooms[active]?.name || ''
    $('roomName').disabled = !plan.rooms[active]
    $('undo').disabled = !undo.length && !drawing.length
    $('scaleState').textContent = plan.calibrated
      ? '标尺已设置 · ' + (plan.scale * 1000).toFixed(2) + ' mm / 像素'
      : '尚未校准，暂按最长边约 11.8 米估算。'
    $('build').disabled = !plan.rooms.length || pending
    paint()
  }
  function snapshot() {
    if (undo.length > 40) undo.shift()
    undo.push({ plan: structuredClone(plan), ruler: ruler.slice(), active, length: $('length').value })
    version++
    $('floorNote').textContent = ''
  }
  function nearest(p) {
    let best = null
    for (let r of plan.rooms)
      r.points.forEach((a, i) => {
        const q = project(p, a, r.points[(i + 1) % r.points.length])
        if (!best || best.distance > q.distance) best = q
      })
    return best
  }
  canvas.onpointerdown = (e) => {
    let p = coords(e),
      tol = 11 * u()
    if (tool === 'scale') {
      if (ruler.length >= 2) ruler = []
      if (ruler.length && dist(p, ruler[0]) < 5) return
      ruler.push(p)
      if (ruler.length === 2) {
        $('editHint').textContent = '请输入蓝线两端之间的实际长度。'
        $('length').focus()
      }
      paint()
      return
    }
    if (tool !== 'draw') {
      let idx = plan.openings.findIndex((o) => dist(p, o.p) < tol)
      if (idx >= 0) {
        snapshot()
        plan.openings.splice(idx, 1)
        refresh()
        return
      }
    }
    if (tool === 'door' || tool === 'window') {
      let s = nearest(p),
        w = Number($('opening').value) / 1000
      if (!s || s.distance > tol * 2) return toast('请点击房间边界。')
      if (w < 0.3 || w > 6 || w > s.length * plan.scale) return toast('请检查门窗宽度与墙长。')
      snapshot()
      plan.openings.push({ type: tool, p: s.q, w })
      refresh()
      return
    }
    if (tool === 'draw') {
      if (drawing.length >= 3 && dist(p, drawing[0]) < tol * 1.7) {
        if (!valid(drawing)) return toast('请检查是否有边线交叉。')
        snapshot()
        active = plan.rooms.push({ points: drawing, name: '房间' + (plan.rooms.length + 1) }) - 1
        setTool('edit')
      } else {
        if (drawing.length >= 64) return toast('每个房间最多 64 个顶点。')
        let last = drawing.at(-1)
        if (last) for (let k of [0, 1]) if (Math.abs(p[k] - last[k]) < 5 * u()) p[k] = last[k]
        drawing.push(p)
      }
      refresh()
      return
    }
    let i = plan.rooms[active]?.points.findIndex((a) => dist(a, p) < tol * 1.35) ?? -1
    if (i >= 0) {
      snapshot()
      drag = i
      canvas.setPointerCapture(e.pointerId)
    } else {
      let j = plan.rooms.findIndex((r) => inside(p, r.points))
      if (j >= 0) active = j
    }
    refresh()
  }
  canvas.onpointermove = (e) => {
    if (drag === null) return
    plan.rooms[active].points[drag] = coords(e)
    paint()
  }
  canvas.onpointerup = canvas.onpointercancel = () => {
    drag = null
  }
  $('roomName').oninput = () => {
    let r = plan.rooms[active]
    if (!r) return
    r.name = $('roomName').value
    $('planRooms').children[active].firstChild.textContent = r.name
    paint()
  }
  $('roomName').onchange = () => {
    if (plan.rooms[active]) {
      plan.rooms[active].name = $('roomName').value.trim() || '房间' + (active + 1)
      refresh()
    }
  }
  $('undo').onclick = () => {
    if (drawing.length) drawing.pop()
    else if (undo.length) {
      let old = undo.pop()
      plan = old.plan
      active = old.active
      ruler = old.ruler
      $('length').value = old.length
      setTool('edit')
    }
    refresh()
  }
  $('clearShapes').onclick = () => {
    snapshot()
    plan.rooms = []
    plan.openings = []
    active = -1
    setTool('draw')
    refresh()
  }
  toolBtns.forEach((b) => (b.onclick = () => setTool(b.dataset.tool)))
  function applyScale() {
    let mm = Number($('length').value)
    if (ruler.length !== 2 || mm < 50 || mm > 100000) return false
    let scale = mm / 1000 / dist(...ruler)
    plan.scale = scale
    plan.calibrated = true
    plan.openings.forEach((o) => {
      if (o.raw) o.w = o.raw * scale
    })
    return true
  }
  $('length').onchange = () => {
    if (!applyScale()) return toast('请先用标尺选择两个端点并填写正确长度。')
    refresh()
  }
  function setPlan(a) {
    plan = a
    active = plan.rooms.length ? 0 : -1
    ruler = []
    $('length').value = ''
    setTool(plan.rooms.length ? 'edit' : 'draw')
    $('floorNote').textContent = plan.rooms.length
      ? '识别到 ' + plan.rooms.length + ' 个分区，请核对名称和门窗。橙色为门，蓝色为窗。'
      : '墙线不清晰，请手动画出各房间或使用 AI。'
    refresh()
  }
  function auto() {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const { width: w, height: h } = canvas
    const originalPixels = ctx.getImageData(0, 0, w, h).data
    setPlan(labelRooms(tracePlan(originalPixels, w, h), originalPixels, w, h))
  }
  $('auto').onclick = () => {
    snapshot()
    auto()
  }
  async function open(file) {
    if (!file) return
    const n = ++version
    try {
      let url = await resizeImage(file, 1450),
        pic = new Image()
      pic.src = url
      await pic.decode()
      if (n !== version) return
      img = pic
      data = url
      undo = []
      pending = false
      $('consent').checked = false
      $('analyze').disabled = true
      let scale = Math.min(1, 940 / Math.max(img.width, img.height))
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      canvas.style.width = 'min(100%, ' + (img.width / img.height) * 54 + 'dvh)'
      $('editor').hidden = false
      $('drop').hidden = true
      $('ceil').value = 2700
      auto()
    } catch (e) {
      toast('图纸读取失败：' + e.message)
    }
  }
  $('chooseFile').onclick = $('replace').onclick = () => $('floorInput').click()
  $('floorInput').onchange = (e) => {
    open(e.target.files[0])
    e.target.value = ''
  }
  dlg.ondragover = (e) => e.preventDefault()
  dlg.ondrop = (e) => {
    e.preventDefault()
    open(e.dataTransfer.files[0])
  }
  $('useExample').onclick = async () => open(await (await fetch('assets/example.png')).blob())
  $('consent').onchange = () => {
    $('analyze').disabled = pending || !$('consent').checked
  }
  $('analyze').onclick = async () => {
    if (pending || !$('consent').checked || !data) return
    let token = ++version
    pending = true
    $('analyze').disabled = true
    $('build').disabled = true
    $('floorNote').textContent = '视觉模型识别中…'
    try {
      let out = await api('floorplan', { image: data })
      if (token !== version || !$('consent').checked) return
      let result = fromVision(out.layout, canvas.width, canvas.height)
      snapshot()
      setPlan(result)
      $('floorNote').textContent = out.notes || '请核对识别分区。'
    } catch (e) {
      if (token === version) $('floorNote').textContent = e.message + '。可继续使用本地分区或手动描图。'
    } finally {
      pending = false
      $('analyze').disabled = !$('consent').checked
      if (plan) refresh()
    }
  }
  $('build').onclick = () => {
    try {
      if (drawing.length) throw Error('请先闭合正在绘制的房间。')
      if ((tool === 'scale' || ruler.length === 2) && !applyScale())
        throw Error('请点选两个端点并填入实际长度。')
      plan.height = Number($('ceil').value) / 1000
      if (plan.height < 1.8 || plan.height > 6) throw Error('层高需在 1800 到 6000 mm 之间。')
      plan.snap = $('snap').checked ? 0.185 : 0
      const result = compile(plan)
      if (Math.max(result.w, result.d) > 70 || Math.min(result.w, result.d) < 0.5)
        throw Error('换算后户型跨度异常，请检查标尺。')
      let copy = structuredClone(plan)
      applyLayout(copy, data)
      dlg.close()
      if (result.warnings.length) toast(result.warnings.join('，'))
      $('space').scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    } catch (e) {
      $('floorNote').textContent = e.message
    }
  }
  dlg.onclose = () => {
    version++
    $('consent').checked = false
    $('analyze').disabled = true
  }
  const show = () => {
    dlg.showModal()
    if (plan) refresh()
  }
  show.reset = () => {
    version++
    plan = null
    data = null
    img = null
    undo = []
    $('editor').hidden = true
    $('drop').hidden = false
  }
  return show
}
