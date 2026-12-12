import { Studio } from './scene.js'
import { sizes, clamp } from './geometry.js'
import { photos } from './photos.js'
import { setupEditor } from './editor.js'
const $ = (id) => document.getElementById(id),
  BUDGETS = [80000, 100000, 120000, 140000, 168000]
const categoriesByRoom = {
  客厅: ['柜式空调', '挂式空调', '中央空调', '电视'],
  厨房: ['冰箱', '微波炉', '油烟机', '燃气灶', '洗碗机', '蒸烤箱'],
  卧室: ['挂式空调', '中央空调'],
  卫生间: ['热水器', '浴霸', '智能马桶', '洗衣机', '烘干机'],
  阳台: ['洗衣机', '烘干机', '洗烘套装', '电动晾衣架'],
  玄关: [],
}
let budget = null,
  activeRoom = '全屋',
  layout = null,
  floorImage = null,
  record = null,
  catalog = [],
  intents = [],
  pending = null,
  category = null,
  product = null,
  photo = null,
  photoCrop = null,
  busy = false,
  totalTokens = 0,
  requests = 0,
  photoEpoch = 0
const history = [],
  statements = []
const MAX_REQUESTS = 20
function budgetSet(n) {
  budget = BUDGETS.includes(Number(n)) ? Number(n) : null
  $('budgetValue').textContent = budget ? budget / 10000 + ' 万元' : '待确认'
  document
    .querySelectorAll('[data-budget]')
    .forEach((b) => b.classList.toggle('active', Number(b.dataset.budget) === budget))
}
function categoryRoom(n) {
  return /卧|书房|儿童|客房|老人/.test(n)
    ? '卧室'
    : /厨/.test(n)
      ? '厨房'
      : /卫|浴/.test(n)
        ? '卫生间'
        : /阳台/.test(n)
          ? '阳台'
          : /玄关|走廊|门厅/.test(n)
            ? '玄关'
            : '客厅'
}
function categoriesFor(n) {
  return [...new Set([...categoriesByRoom[categoryRoom(n)], ...Object.keys(sizes)])]
}
function matchType(name, type) {
  if (type === '其他家电') return true
  const patterns = {
    微波炉: /微波炉/,
    柜式空调: /空调.*(?:柜机|立式|立柜)|柜式.*空调|KFR-\d+LW/i,
    挂式空调: /空调.*(?:挂机|壁挂)|壁挂.*空调|KFR-\d+GW/i,
    中央空调: /中央空调|多联机|风管机/,
    冰箱: /冰箱/,
    洗衣机: /洗衣机/,
    烘干机: /烘干机|干衣机/,
    洗烘套装: /洗烘套装|洗烘组合|洗干套装|洗烘叠/,
    电视: /电视/,
    油烟机: /油烟机|烟机/,
    燃气灶: /燃气灶|煤气灶/,
    洗碗机: /洗碗机/,
    蒸烤箱: /蒸烤|嵌入式烤箱/,
    热水器: /热水器/,
    浴霸: /浴霸/,
    智能马桶: /智能马桶|智能坐便器/,
    电动晾衣架: /晾衣架|晾衣机/,
  }
  return Boolean(patterns[type]?.test(name))
}
async function loadCatalog() {
  try {
    const r = await fetch('catalog.json')
    if (!r.ok) throw Error()
    const a = await r.json()
    catalog = Array.isArray(a.items) ? a.items : []
  } catch {
    catalog = []
  }
}
function resizeImage(file, limit = 1350) {
  return new Promise((resolve, reject) => {
    if (
      !file ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 8 * 1024 * 1024
    ) {
      reject(Error('请选择8MB以内的 JPG/PNG/WebP 图片'))
      return
    }
    const img = new Image(),
      url = URL.createObjectURL(file)
    img.onload = () => {
      try {
        const scale = Math.min(1, limit / Math.max(img.width, img.height)),
          c = document.createElement('canvas')
        c.width = Math.max(1, Math.round(img.width * scale))
        c.height = Math.max(1, Math.round(img.height * scale))
        const ctx = c.getContext('2d')
        ctx.drawImage(img, 0, 0, c.width, c.height)
        resolve(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.82))
      } catch (e) {
        reject(e)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(Error('图片无法打开'))
    }
    img.src = url
  })
}
async function api(path, payload) {
  if (requests >= MAX_REQUESTS) throw Error('本次页面的试点 AI 请求次数已达上限，可导出已收集的需求。')
  requests++
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 52000)
  try {
    const r = await fetch('/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    let b
    try {
      b = await r.json()
    } catch {
      throw Error('服务返回格式异常，请检查部署')
    }
    if (!r.ok) throw Error(b.error || '接口错误 ' + r.status)
    totalTokens += Number(b.usage?.total || 0)
    if (new URLSearchParams(location.search).has('admin')) {
      $('usage').hidden = false
      $('usage').textContent = totalTokens.toLocaleString() + ' Token / ' + requests + '次'
    }
    return b
  } finally {
    clearTimeout(timer)
  }
}
function message(s, role = 'assistant') {
  const row = document.createElement('div')
  row.className = 'msg ' + (role === 'system' ? 'assistant' : role)
  if (role !== 'user') {
    const av = document.createElement('div')
    av.className = 'avatar'
    av.textContent = role === 'system' ? '✓' : '✦'
    row.append(av)
  }
  const b = document.createElement('div')
  b.className = 'bubble'
  b.textContent = s
  row.append(b)
  $('messages').append(row)
  $('messages').scrollTop = $('messages').scrollHeight
  return { row, b }
}
function form() {
  return {
    city: $('city').value,
    house: $('house').value,
    phase: $('phase').value,
    install: $('install').value,
    budget,
    layout: layout ? { rooms: layout.rooms.map((x) => ({ name: x.name })) } : null,
    devices: intents.map(({ room, category, sku, name, positionName, install, mm, source, niche }) => ({
      room,
      category,
      sku,
      name,
      position: positionName,
      install,
      size: mm.join('×') + ' mm · ' + source,
      niche: niche?.join('×'),
    })),
  }
}
function detectFields(q) {
  const b = q.match(
    /(?<![\d.])(?:预算|预算大概|大概|预算在)?\s*(16\.8|14|12|10|8|十六点八|十四|十二|十|八)\s*万/,
  )
  if (b) {
    const m = { 十六点八: 16.8, 十四: 14, 十二: 12, 十: 10, 八: 8 }
    const x = Number(m[b[1]] || b[1]) * 1e4
    if (BUDGETS.includes(x)) budgetSet(x)
  }
  const h = q
    .replace(/[1234]/g, (x) => ['', '一', '二', '三', '四'][+x])
    .replace(/两/g, '二')
    .match(/[一二三四]室[一二]厅[一二]卫/)
  if (h) {
    const value = [...$('house').options].find((o) => o.value.replace(/两/g, '二') === h[0])
    if (value) $('house').value = value.value
  }
}
function textRecord() {
  const f = form(),
    val = (x) => String(x || '待确认'),
    r = record || {},
    rows = Array.isArray(r.rooms) ? r.rooms : []
  const missing = Array.isArray(r.pending) ? r.pending : []
  const facts = Array.isArray(r.facts) ? r.facts : []
  const lines = [
    '全屋家电客户需求诊断文档',
    '供导购核验 · 非成交方案 / 非报价',
    '整理时间：' + new Date().toLocaleString('zh-CN'),
    '',
    '一、基础房屋信息',
    '所在城市：' + val(f.city || r.city),
    '房屋户型：' + val(f.house || r.house),
    '装修阶段：' + val(f.phase || r.phase),
    '预算：' + (budget ? budget / 10000 + '万元' : val(r.budget)),
    '安装偏好：' + val(f.install || r.install),
    '家庭成员与使用习惯：' + val(r.family),
    '品牌、功能及偏好：' + val(r.preference),
    '户型图：' +
      (layout
        ? '图纸分区（待核验）：' +
          layout.rooms.map((x) => x.name).join('、') +
          (layout.calibrated ? ' · 已按标尺换算' : ' · 比例待校准')
        : floorImage
          ? '已上传、未完成识别'
          : '未上传'),
    '',
    '二、分空间大家电需求',
  ]
  for (let n of [
    ...new Set([
      ...(layout ? roomNames().slice(1) : []),
      ...rows.map((x) => x.room),
      ...intents.map((x) => x.room),
      ...(!layout && !rows.length && !intents.length ? ['空间待确认'] : []),
    ]),
  ]) {
    const roomRows = rows.filter((x) => x.room === n),
      chosen = intents.filter((x) => x.room === n)
    lines.push(n + '：')
    if (!roomRows.length && !chosen.length) lines.push('  待确认（不代表客户不需要）')
    for (let x of roomRows)
      lines.push(
        '  ' +
          val(x.category) +
          '｜需求：' +
          val(x.need) +
          '｜数量：' +
          val(x.quantity) +
          '｜位置：' +
          val(x.position) +
          '｜安装：' +
          val(x.install) +
          '｜尺寸：' +
          val(x.size) +
          '｜偏好：' +
          val(x.preference),
      )
    for (let x of chosen)
      lines.push(
        '  客户已点选：' +
          x.category +
          (x.sku ? ' / SKU ' + x.sku + ' / ' + x.name : ' / 型号待确认') +
          '｜摆放意向：' +
          val(x.positionName) +
          '｜安装意向：' +
          val(x.install) +
          '｜宽×深×高：' +
          x.mm.join(' × ') +
          ' mm（' +
          x.source +
          '）' +
          (x.niche ? '｜预留：' + x.niche.join(' × ') + ' mm' : '') +
          '｜' +
          (x.only
            ? '仅记录，未摆放'
            : scene.failed.includes(x) || !roomNames().includes(x.room)
              ? '当前图纸无法放置'
              : '已试放，需现场复核'),
      )
  }
  lines.push(
    '',
    '三、其他已陈述信息',
    ...(facts.length ? facts.map((x) => '  • ' + x) : ['  待整理']),
    '',
    '四、导购待核验事项',
    ...(missing.length
      ? missing.map((x) => '  • ' + x)
      : ['  • 各空间是否确需对应品类、数量、摆放位置及安装方式']),
    '  • 复核橱柜开孔、进深、散热、门洞、上下水、电源、排烟、空调外机及晾衣架承重。',
    '  • 对照客户确认的真实需求核验型号、价格、库存、配送及安装，不直接以概念图成交。',
    '',
    '五、客户原始需求记录（便于复核）',
    ...(statements.length ? statements.map((s, i) => i + 1 + '. ' + s) : ['尚未输入对话需求。']),
    '',
    '备注：样板房中的默认家电不代表客户选择；AI提取信息以客户和导购核验为准。' +
      (!record ? ' 当前仅导出表单、选择记录和原始陈述，尚未完成AI整理。' : ''),
  )
  return lines.join('\n')
}
function openRecord() {
  $('recordContent').textContent = textRecord()
  if (!$('recordDialog').open) $('recordDialog').showModal()
}
async function copyText() {
  try {
    await navigator.clipboard.writeText(textRecord())
    toast('已复制需求文档')
  } catch {
    const t = document.createElement('textarea')
    t.value = textRecord()
    $('recordDialog').append(t)
    t.select()
    const ok = document.execCommand('copy')
    t.remove()
    toast(ok ? '已复制' : '复制失败，请使用导出文档')
  }
}
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x],
  )
function documentHTML() {
  return (
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>全屋家电客户需求诊断文档</title><style>body{font-family:"Microsoft YaHei",sans-serif;max-width:850px;margin:36px auto;color:#222;padding:20px}h1{font-size:26px;color:#34302b}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.85 "Microsoft YaHei",sans-serif}@media print{body{margin:0;padding:0}}</style><h1>京东 · 全屋家电需求诊断</h1><pre>' +
    esc(textRecord()) +
    '</pre></html>'
  )
}
function exportDoc() {
  const blob = new Blob([documentHTML()], { type: 'text/html;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = '全屋家电客户需求诊断_' + new Date().toISOString().slice(0, 10) + '.html'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  toast('已生成需求文档（可在浏览器或 Word 中打开）')
}
function printDoc() {
  const w = window.open('', '_blank')
  if (!w) {
    toast('浏览器阻止了打印窗口，请先导出文档再打印')
    return
  }
  w.document.open()
  w.document.write(documentHTML())
  w.document.close()
  w.focus()
  setTimeout(() => w.print(), 200)
}
let toastTimer2,
  online = false,
  specSource = '品类估算',
  axes = [false, false, false]
function toast(s) {
  let t = $('toast')
  ;(Array.from(document.querySelectorAll('dialog[open]')).pop() || document.body).append(t)
  t.textContent = s
  t.hidden = false
  clearTimeout(toastTimer2)
  toastTimer2 = setTimeout(() => (t.hidden = true), 3600)
}
function el(tag, txt, cls) {
  let a = document.createElement(tag)
  a.textContent = txt || ''
  if (cls) a.className = cls
  return a
}
function button(txt, func, cls) {
  let a = el('button', txt, cls)
  a.onclick = func
  return a
}
const all = (s) => [...document.querySelectorAll(s)]
const scene = new Studio(
  $('scene'),
  $('pins'),
  setRoom,
  (item) => openAppliance(item.room, item.category),
  toast,
)
function roomNames() {
  return ['全屋', ...scene.world.rooms.map((r) => r.name)]
}
function setRoom(n, face) {
  activeRoom = n
  scene.selectRoom(n, face)
  sync()
}
function sync() {
  const r = scene.room,
    space = scene.world,
    area = r?.area || space.rooms.reduce((s, a) => s + a.area, 0)
  $('roomTitle').textContent = r?.name || '全屋视图'
  $('meta').textContent =
    (space.sample ? '样板间 · ' + (!r ? '三室一厅 · ' : '') : '我的户型 · ') +
    (space.calibrated ? area.toFixed(1) + ' m²' : space.rooms.length + ' 个空间 · 比例待校准')
  $('backHome').hidden = !r
  $('addHere').hidden = !r && scene.mode !== 'devices'
  $('rooms').replaceChildren()
  $('current').setAttribute('aria-expanded', 'false')
  $('rooms').hidden = true
  for (let n of roomNames()) {
    let b = button(n, () => setRoom(n), n === activeRoom ? 'active' : '')
    if (space.calibrated && n !== '全屋')
      b.append(el('small', space.rooms.find((a) => a.name === n).area.toFixed(1) + ' m²'))
    $('rooms').append(b)
  }
  $('context').hidden = !r
  $('context').replaceChildren()
  if (r) {
    $('context').append(el('div', r.name + ' · 可选家电'))
    for (let item of intents.filter((i) => i.room === r.name && !i.only))
      $('context').append(
        el('small', item.category + ' · ' + item.mm.join(' × ') + ' mm · ' + item.source, 'dims'),
      )
    for (let c of categoriesFor(r.name).slice(0, 4))
      $('context').append(button(c, () => openAppliance(r.name, c)))
  }
  $('count').textContent = intents.length
  $('count').classList.toggle('nonzero', intents.length > 0)
  $('arrows').hidden = scene.view !== 'inside'
  const touch = matchMedia('(pointer:coarse)').matches
  $('viewHint').textContent =
    scene.view === 'inside'
      ? '拖动环视 · 方向键或 WASD 移动'
      : (scene.view === 'plan' ? '拖动平移' : '拖动旋转') +
        ' · ' +
        (touch ? '双指缩放' : '滚轮缩放') +
        ' · ' +
        (r ? '点击家电查看' : '点击房间进入')
  for (let k of ['view', 'mode'])
    all('[data-' + k + ']').forEach((b) => b.classList.toggle('active', b.dataset[k] === scene[k]))
}
function updateItems() {
  scene.setItems(intents.filter((i) => !i.only))
  sync()
  record = null
}
function applyLayout(plan, img) {
  layout = plan
  floorImage = img
  activeRoom = '全屋'
  scene.view = 'orbit'
  scene.mode = 'home'
  scene.setLayout(plan)
  if (plan)
    layout.rooms = scene.world.rooms.map((r) => ({
      name: r.name,
      points: r.points.map((a) => a.map((x) => x / plan.scale)),
    }))
  $('floorTitle').textContent = plan ? '我的户型 · ' + plan.rooms.length + ' 个空间' : '尚未上传户型图'
  $('editFloor').textContent = plan ? '编辑户型' : '上传户型图'
  $('remove').hidden = !plan
  record = null
  sync()
  const missing = intents.filter(
    (x) => !x.only && (!roomNames().includes(x.room) || scene.failed.includes(x)),
  )
  message(
    (plan
      ? '已生成' +
        plan.rooms.map((x) => x.name).join('、') +
        '。' +
        (plan.calibrated ? '已按标尺换算，请复核现场尺寸。' : '比例尚未校准，试放仅供参考。')
      : '已恢复样板间。') +
      (missing.length
        ? ' 以下需求保留在清单中，需重新核对位置：' + missing.map((i) => i.room + i.category).join('、')
        : ''),
    'system',
  )
}
function expand() {
  let state = $('space').classList.toggle('expanded')
  $('expand').title = state ? '退出全屏' : '全屏查看'
  $('expand').classList.toggle('off', state)
}
function inputs(id) {
  return all('#' + id + ' input')
}
function values(id) {
  return inputs(id).map((a) => Number(a.value))
}
function dimInputs(id) {
  for (let a of ['宽', '深', '高']) {
    let l = el('label', a),
      n = el('input')
    n.type = 'number'
    n.min = 1
    n.max = 12000
    n.placeholder = 'mm'
    n.step = 1
    n.inputMode = 'numeric'
    n.oninput = () => {
      if (id === 'sizeFields') {
        axes['宽深高'.indexOf(a)] = true
        specSource = axes.every(Boolean) ? '手动填写' : '部分估算'
      }
      checkSize()
    }
    l.append(n)
    $(id).append(l)
  }
}
dimInputs('sizeFields')
dimInputs('nicheFields')
function setSize(mm, source, niche, knownAxes) {
  axes = knownAxes?.slice() || mm.map(() => !source.includes('估算'))
  specSource = source
  inputs('sizeFields').forEach((a, i) => (a.value = mm[i]))
  if (niche !== undefined) {
    inputs('nicheFields').forEach((a, i) => (a.value = niche?.[i] || ''))
    $('niche').open = !!niche
  }
  checkSize()
}
function currentItem() {
  const placement = $('placement').value,
    positionName =
      { left: '左侧靠墙', right: '右侧靠墙', back: '后侧靠墙', front: '前侧靠墙' }[placement] || '自动'
  return {
    room: $('productRoom').value,
    category,
    sku: product?.sku || '',
    name: product?.name || '',
    photo,
    crop: photoCrop,
    mm: values('sizeFields'),
    axes: axes.slice(),
    niche: values('nicheFields').some(Boolean) ? values('nicheFields') : null,
    placement,
    positionName,
    offset: Number($('offset').value),
    install: $('deviceInstall').value,
    source: specSource,
  }
}
function checkSize() {
  if (!category) return
  let item = currentItem(),
    errors = [],
    warn = [],
    mm = item.mm
  $('percent').textContent = item.offset + '%'
  $('sizeSource').textContent = specSource
  const good = mm.concat(item.niche || []).every((n) => Number.isInteger(n) && n > 0 && n <= 12000)
  if (!good) errors.push('请填完整的宽、深、高，单位为毫米（1–12000）。')
  const result = good ? scene.check(item) : null
  if (item.niche && good) {
    let left = item.niche.map((v, i) => v - mm[i])
    if (left.some((v) => v < 0))
      errors.push(
        '预留空间不足：' +
          left
            .map((v, i) => (v < 0 ? '宽深高'[i] + '差 ' + -v + ' mm' : ''))
            .filter(Boolean)
            .join('，'),
      )
    else warn.push('预留余量（宽 / 深 / 高） ' + left.join(' / ') + ' mm。')
  }
  if (good && !result) errors.push('这面墙没有足够净空，请换个位置或仅记需求。')
  if (specSource.includes('估算'))
    warn.push(axes.map((a, i) => (a ? '' : '宽深高'[i])).join('') + '为品类参考值，请核实后填写。')
  if (!scene.world.calibrated) warn.push('户型比例尚未校准。')
  if (!item.photo) warn.push('未选商品图，显示示意机身。')
  if (scene.world.sample) warn.push('当前为样板间。')
  $('fit').textContent = [
    ...errors,
    ...warn,
    ...(!errors.length
      ? ['试放位置在墙面 ' + result.percent + '% 处。需核对开门、散热、管线及安装余量。']
      : []),
  ].join(' ')
  $('fit').classList.toggle('warn', !!errors.length)
  $('saveIntent').disabled = !!errors.length
  $('recordOnly').disabled = !good
  return { valid: !errors.length, result, good }
}
function renderPhoto() {
  const e = $('productPhoto'),
    info = $('photoSource'),
    known = photos[product?.sku]
  e.hidden = !photo
  info.replaceChildren()
  e.onerror = () => {
    e.hidden = true
    info.textContent = '图片未能加载，可上传商品正面图。'
  }
  if (photo) e.src = photo
  else e.removeAttribute('src')
  $('productChosen').textContent = product?.name || '仅选择品类，未指定型号'
  info.textContent = !photo
    ? '可上传正面图，图片仅用于本次试放。'
    : known?.url === photo
      ? '同型号品牌图 · 正面贴图'
      : '自选商品图 · 正面贴图'
  if (known) {
    let a = el('a', ' 官网参数 ↗')
    a.href = known.page
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    info.append(a)
  }
  $('removePhoto').hidden = !photo
}
function renderProductResults() {
  let root = $('productResults')
  root.replaceChildren()
  if (!category) return
  let q = $('productSearch').value.trim().toLowerCase().split(/\s+/)
  const list = catalog
    .filter(
      (p) =>
        matchType(p.name, category) && q.every((s) => (p.sku + ' ' + p.name).toLowerCase().includes(s)),
    )
    .sort((a, b) => Number(!!photos[b.sku]) - Number(!!photos[a.sku]))
  if (!list.length)
    root.append(el('p', '该品类暂无匹配结果，可切换“其他家电”搜索全部商品，或直接填写尺寸并上传照片。'))
  for (let p of list.slice(0, 80)) {
    let active = product?.sku === p.sku,
      row = el('div', '', 'product-item' + (active ? ' active' : '')),
      info = el('div'),
      link = el('a', '京东商品页 ↗'),
      ph = photos[p.sku]
    if (ph) {
      let img = el('img')
      img.src = ph.url
      img.alt = ph.model
      row.append(img)
    }
    link.href = p.url
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    info.append(el('div', p.name), el('small', 'SKU ' + p.sku + (ph ? ' · 官网图及尺寸' : ' · 尺寸待核')))
    if (/^https:\/\/item\.jd\.com\/\d+\.html$/.test(p.url)) info.append(link)
    row.append(
      info,
      button(active ? '已选' : '选择', () => chooseProduct(p)),
    )
    root.append(row)
  }
}
async function chooseProduct(p) {
  const token = ++photoEpoch
  product = p
  let known = photos[p.sku]
  photo = known?.url || null
  photoCrop = known?.crop || null
  const root = $('jdImages')
  root.hidden = true
  renderPhoto()
  renderProductResults()
  setSize(known?.mm || sizes[category], known ? '品牌官网' : '品类估算')
  $('productChosen').scrollIntoView({ block: 'nearest' })
  if (known) return
  const label = $('photoSource')
  label.textContent = '正在按 SKU 查找商品图…'
  try {
    let res = await fetch('/api/product?sku=' + p.sku),
      data = await res.json()
    if (token !== photoEpoch) return
    if (!res.ok || !data.count) throw Error()
    label.textContent = '已匹配京东商品页。点击下方图片，框选机身正面用于试放。'
    root.replaceChildren()
    root.hidden = false
    for (let i = 0; i < data.count; i++) {
      let img = el('img'),
        b = button('', () => cropPhoto(img.src))
      img.src = '/api/product?sku=' + p.sku + '&image=' + i
      img.alt = '商品图 ' + (i + 1)
      img.onerror = () => {
        b.remove()
        if (!root.childElementCount && token === photoEpoch)
          label.textContent = '京东图片暂不可用，请从商品页选择照片上传。'
      }
      b.append(img)
      root.append(b)
    }
  } catch {
    if (token === photoEpoch) label.textContent = '暂未取得可用的商品图，可打开京东商品页或上传本地图片。'
  }
}
function selectCategory(c) {
  category = c
  const room = $('productRoom').value
  pending = intents.find((i) => i.room === room && i.category === c)
  product = pending?.sku ? catalog.find((p) => p.sku === pending.sku) || pending : null
  photo = pending?.photo || null
  photoCrop = pending?.crop || null
  photoEpoch++
  $('productDetail').hidden = !c
  $('jdImages').hidden = true
  $('productSearch').value = ''
  $('deleteIntent').hidden = !pending
  $('placement').value = pending?.placement || ''
  $('offset').value = pending?.offset ?? (scene.world.sample && c === '冰箱' && room === '厨房' ? 19 : 50)
  $('deviceInstall').value = pending?.install || ''
  const types = $('productTypes')
  types.replaceChildren()
  for (let cat of categoriesFor(room)) {
    types.append(
      button(
        cat + (intents.some((i) => i.room === room && i.category === cat) ? ' ✓' : ''),
        () => selectCategory(cat),
        cat === c ? 'active' : '',
      ),
    )
  }
  if (!c) return
  $('productResults').scrollTop = 0
  setSize(pending?.mm || sizes[c], pending?.source || '品类估算', pending?.niche || null, pending?.axes)
  renderProductResults()
  renderPhoto()
}
function openAppliance(r = activeRoom, c = null, q = '') {
  const sel = $('productRoom')
  sel.replaceChildren()
  for (let n of roomNames().slice(1)) sel.add(new Option(n, n))
  sel.value =
    roomNames().includes(r) && r !== '全屋' ? r : roomNames().includes('客厅') ? '客厅' : roomNames()[1]
  $('applianceTitle').textContent = '家电库 · 选型试放'
  selectCategory(c)
  if (q) {
    $('productSearch').value = q
    renderProductResults()
  }
  $('applianceDialog').showModal()
  $('applianceDialog').scrollTop = 0
}
function save(only = false) {
  let { valid, good, result } = checkSize()
  if (!category || !good || (!valid && !only)) return
  const item = { ...currentItem(), only }
  if (!only) {
    let { nx, nz } = result.side
    item.positionName =
      (Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? '左侧' : '右侧') : nz > 0 ? '后侧' : '前侧') +
      '靠墙 ' +
      result.percent +
      '%'
  }
  let i = intents.indexOf(pending)
  if (i >= 0) {
    intents.splice(i, 1)
    intents.push(item)
  } else if (intents.length < 24) intents.push(item)
  else return toast('最多记录 24 项家电需求')
  $('applianceDialog').close()
  if (!only) {
    scene.mode = 'home'
    scene.view = 'orbit'
    scene.active = activeRoom = item.room
    scene.items = intents.filter((a) => !a.only)
    scene.reset(result.angle)
    record = null
    sync()
    if (innerWidth <= 800) $('space').scrollIntoView({ behavior: 'smooth' })
  } else updateItems()
  message(
    item.room +
      ' · ' +
      item.category +
      (only ? ' 已记入清单，未放入模型。' : ' 已放入模型。') +
      '\n' +
      item.mm.join(' × ') +
      ' mm · ' +
      item.source +
      (item.sku ? '\nSKU ' + item.sku : ''),
    'system',
  )
  if (scene.failed.length) toast('有设备位置冲突，已标在需求清单中。')
}
function cropPhoto(src) {
  const img = new Image(),
    c = $('cropCanvas'),
    g = c.getContext('2d'),
    dlg = $('cropDialog'),
    epoch = ++photoEpoch
  let a, b
  function render() {
    g.clearRect(0, 0, c.width, c.height)
    g.drawImage(img, 0, 0, c.width, c.height)
    if (!a || !b) return
    g.strokeStyle = '#ff4540'
    g.lineWidth = c.width / 175
    g.strokeRect(...a, b[0] - a[0], b[1] - a[1])
  }
  function xy(e) {
    let r = c.getBoundingClientRect()
    return [
      clamp((e.clientX - r.left) / r.width, 0, 1) * c.width,
      clamp((e.clientY - r.top) / r.height, 0, 1) * c.height,
    ]
  }
  img.onload = () => {
    if (epoch !== photoEpoch) return
    let k = Math.min(1, 960 / Math.max(img.width, img.height))
    c.width = img.width * k
    c.height = img.height * k
    c.style.width = 'min(100%, ' + (img.width / img.height) * 54 + 'dvh)'
    render()
    dlg.showModal()
  }
  img.onerror = () => toast('无法打开商品图，请换图。')
  c.onpointerdown = (e) => {
    a = xy(e)
    b = null
    c.setPointerCapture(e.pointerId)
    render()
  }
  c.onpointermove = (e) => {
    if (c.hasPointerCapture(e.pointerId)) {
      b = xy(e)
      render()
    }
  }
  $('cropReset').onclick = () => {
    a = b = null
    render()
  }
  $('cropApply').onclick = () => {
    let x = 0,
      y = 0,
      w = c.width,
      h = c.height
    if (a && b) {
      x = Math.min(a[0], b[0])
      y = Math.min(a[1], b[1])
      w = Math.abs(b[0] - a[0])
      h = Math.abs(b[1] - a[1])
      if (Math.min(w, h) < 6) return toast('请拖动框选完整商品。')
    }
    const dst = document.createElement('canvas')
    dst.width = w
    dst.height = h
    dst
      .getContext('2d')
      .drawImage(
        img,
        (x / c.width) * img.width,
        (y / c.height) * img.height,
        (w / c.width) * img.width,
        (h / c.height) * img.height,
        0,
        0,
        w,
        h,
      )
    photo = dst.toDataURL('image/webp', 0.91)
    photoCrop = null
    renderPhoto()
    dlg.close()
  }
  img.src = src
}
function detect(q) {
  let matched = catalog.find(
    (p) => q.includes(p.sku) || (photos[p.sku] && q.toUpperCase().includes(photos[p.sku].model)),
  )
  if (!matched) {
    const code = q.match(/[a-z][a-z0-9/_.-]{5,}/i)?.[0]
    if (code && /\d/.test(code))
      matched = catalog.find((p) => p.name.toLowerCase().includes(code.toLowerCase()))
  }
  const name = matched?.name || q
  let category =
    Object.keys(sizes).find((k) => k !== '其他家电' && matchType(name, k)) ||
    (/空调/.test(name) ? '挂式空调' : /洗烘/.test(name) ? '洗烘套装' : matched ? '其他家电' : '')
  let room =
    roomNames()
      .slice(1)
      .find((n) => q.includes(n)) ||
    (activeRoom !== '全屋'
      ? activeRoom
      : roomNames()
          .slice(1)
          .find((n) => categoriesByRoom[categoryRoom(n)].includes(category))) ||
    roomNames()[1]
  return { room, category, matched }
}
function localReply(q) {
  const { category, room, matched } = detect(q)
  if (matched)
    return (
      '目录里找到了 ' +
      matched.name +
      '。' +
      (photos[matched.sku]
        ? '有同型号的官网图和机身尺寸，可以直接试放。'
        : '可以按 SKU 查找商品图，请先核实机身尺寸。')
    )
  if (category === '冰箱')
    return '冰箱除了宽、深、高，还要给散热、插座和开门留空间。你准备做嵌入式，还是独立摆放？有预留位的尺寸吗？'
  if (/洗衣|洗烘|烘干/.test(q))
    return '可以先确定并排还是叠放，再核对上下水、电源和开门方向。你家洗烘区有多宽、多深？'
  if (/空调/.test(q))
    return '可以按房间分别看挂机、柜机和中央空调的位置。你家现在处于哪个装修阶段？有没有预留外机位？'
  if (category)
    return '已记下你的描述。可以打开' + room + '的' + category + '目录，选择型号，输入预留位尺寸后试放。'
  return (
    '已记入需求清单。' +
    (budget ? '预算为 ' + budget / 1e4 + ' 万元。' : '') +
    '你最想先看哪个房间、哪件家电？也可以输入具体型号或 SKU。'
  )
}
async function send(text, finish = false) {
  if (busy) return
  const q = String(text || $('input').value).trim()
  if (!q && !finish) return
  if (!finish) {
    detectFields(q)
    statements.push(q)
    if (statements.length > 30) statements.shift()
    $('input').value = ''
    message(q, 'user')
    document.querySelector('.suggest').hidden = true
  }
  if (finish && !online) return openRecord()
  busy = true
  $('send').disabled = $('finish').disabled = true
  let { b } = message('正在整理…')
  try {
    if (!online) b.textContent = localReply(q)
    else {
      let out = await api('chat', {
        ...form(),
        action: finish ? 'finalize' : 'interview',
        message: finish ? '整理客户需求文档' : q,
        history: history.slice(-8),
        record,
        statements: statements.slice(-20),
      })
      if (!out.answer) throw Error('模型未返回内容')
      b.textContent = out.answer
      record = out.record
      if (!finish) history.push({ role: 'user', content: q }, { role: 'assistant', content: out.answer })
    }
  } catch (e) {
    b.textContent = '云端暂未完成请求，已保留原始需求。' + (finish ? '' : '\n' + localReply(q))
  } finally {
    busy = false
    $('send').disabled = $('finish').disabled = false
  }
  let { category, room, matched } = detect(q)
  if (category && !finish)
    b.append(
      el('br'),
      button('查看' + room + ' · ' + (matched ? '匹配型号' : category) + ' ↗', () => {
        openAppliance(room, category, matched?.sku)
        if (matched) chooseProduct(matched)
      }),
    )
  $('messages').scrollTop = $('messages').scrollHeight
  if (finish) openRecord()
}
function init() {
  sync()
  loadCatalog()
  fetch('/api/status', { cache: 'no-store' })
    .then((r) => r.json())
    .then((d) => {
      online = !!d.ready
      if (d.visionReady === false) {
        $('consent').disabled = true
        $('consent').parentElement.lastChild.textContent = '当前使用本地识别，未配置云端视觉模型。'
      }
      $('status').textContent = online ? '在线' : '本地模式'
      $('status').classList.toggle('ready', online)
    })
    .catch(() => ($('status').textContent = '本地模式'))
  const edit = setupEditor({ $, api, resizeImage, toast, applyLayout })
  for (const id of ['upload', 'attach', 'editFloor'])
    $(id).onclick = () => {
      $('details').close()
      edit()
    }
  $('remove').onclick = () => {
    applyLayout(null, null)
    edit.reset()
    $('details').close()
  }
  $('homeTab').onclick = () => {
    scene.view = 'orbit'
    scene.mode = 'home'
    setRoom('全屋')
  }
  $('infoTab').onclick = () => $('details').showModal()
  $('openRecord').onclick = openRecord
  $('current').onclick = () => {
    $('rooms').hidden = !$('rooms').hidden
    $('current').setAttribute('aria-expanded', String(!$('rooms').hidden))
  }
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.roomSwitch')) {
      $('rooms').hidden = true
      $('current').setAttribute('aria-expanded', 'false')
    }
  })
  $('backHome').onclick = () => setRoom('全屋')
  for (let k of ['view', 'mode'])
    all('[data-' + k + ']').forEach(
      (b) =>
        (b.onclick = () => {
          if (k === 'view') scene.setView(b.dataset[k])
          else scene.setMode(b.dataset[k])
          sync()
          $('scene').focus({ preventScroll: true })
        }),
    )
  $('expand').onclick = expand
  $('reset').onclick = () => scene.reset()
  $('plus').onclick = () => scene.magnify(1.19)
  $('minus').onclick = () => scene.magnify(1 / 1.19)
  $('toggleLabels').onclick = () => {
    scene.hiddenLabels = !scene.hiddenLabels
    $('toggleLabels').classList.toggle('off', scene.hiddenLabels)
    scene.dirty()
  }
  all('[data-move]').forEach(
    (b) =>
      (b.onclick = () => {
        let v = b.dataset.move.split(',').map(Number)
        for (let i = 0; i < 3; i++) scene.move(v[0] * 0.13, v[1] * 0.13)
      }),
  )
  $('collapse').onclick = $('showChat').onclick = () => {
    $('chat').hidden = !$('chat').hidden
    $('showChat').hidden = !$('chat').hidden
  }
  addEventListener('resize', () => {
    if (innerWidth <= 800) {
      $('chat').hidden = false
      $('showChat').hidden = true
    }
  })
  for (let id of ['library', 'editRoom', 'addHere']) $(id).onclick = () => openAppliance()
  all('[data-budget]').forEach(
    (b) =>
      (b.onclick = () => {
        budgetSet(budget === +b.dataset.budget ? null : b.dataset.budget)
        record = null
      }),
  )
  for (let id of ['house', 'city', 'phase', 'install']) $(id).onchange = () => (record = null)
  $('productRoom').onchange = () => selectCategory(null)
  $('productSearch').oninput = renderProductResults
  $('attachPhoto').onclick = () => $('photoInput').click()
  $('photoInput').onchange = async (e) => {
    let epoch = ++photoEpoch
    try {
      let img = await resizeImage(e.target.files[0], 1100)
      if (epoch === photoEpoch) cropPhoto(img)
    } catch (e) {
      toast(e.message)
    } finally {
      $('photoInput').value = ''
    }
  }
  $('removePhoto').onclick = () => {
    photoEpoch++
    photo = photoCrop = null
    renderPhoto()
  }
  $('saveIntent').onclick = () => save()
  $('recordOnly').onclick = () => save(true)
  $('placement').onchange = $('offset').oninput = checkSize
  $('deleteIntent').onclick = () => {
    intents = intents.filter((i) => i !== pending)
    updateItems()
    $('applianceDialog').close()
    toast('已移除需求')
  }
  $('send').onclick = () => send()
  $('input').onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      send()
    }
  }
  all('[data-prompt]').forEach((b) => (b.onclick = () => send(b.dataset.prompt)))
  $('finish').onclick = () => send('', true)
  $('copy').onclick = copyText
  $('download').onclick = exportDoc
  $('print').onclick = printDoc
  all('[data-close]').forEach((b) => (b.onclick = () => $(b.dataset.close).close()))
  all('dialog').forEach((d) =>
    d.addEventListener('close', () => {
      if (d.contains($('toast'))) document.body.append($('toast'))
    }),
  )
  document.addEventListener('keydown', (e) => {
    if (
      e.key === 'Escape' &&
      !document.querySelector('dialog[open]') &&
      $('space').classList.contains('expanded')
    )
      expand()
  })
}
init()
