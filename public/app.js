import { Studio } from './scene.js'
import { sizes, clamp } from './geometry.js'
import { photos } from './photos.js'
import { setupEditor } from './editor.js'
import { kind } from './rooms.js'
import { roles } from './planner.js'
import { fresh, listen, putNeed, targets, zoneTypes, measureLine } from './interview.js'
const $ = (id) => document.getElementById(id),
  BUDGETS = [80000, 100000, 120000, 140000, 168000]
const survey = fresh()
let budget = null,
  activeRoom = '全屋',
  layout = null,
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
function categoriesFor(n) {
  return roles[kind(n)] || Object.keys(sizes)
}
function matchType(name, type) {
  const patterns = {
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
    needs: survey.needs,
    zones: targets.map((category) => ({
      category,
      ...survey.zones[category],
      size: measureLine(survey.zones[category]),
    })),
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
    r = record || {},
    val = (x) => x || '待确认'
  let lines = [
    '全屋大家电 · 导购需求单',
    new Date().toLocaleDateString('zh-CN') + '  |  请导购与客户逐项核对，再选品',
    '',
    '01   家庭与房屋',
    '家庭成员  ' + val(survey.family || r.family),
    '城市  ' + val(f.city || r.city) + '    户型  ' + val(f.house || r.house),
    '装修阶段  ' + val(f.phase || r.phase) + '    安装偏好  ' + val(f.install || r.install),
    '预算  ' + (budget ? budget / 10000 + '万元' : val(r.budget)),
    '图纸  ' +
      (layout
        ? layout.rooms.map((x) => x.name).join('、') +
          (layout.calibrated ? '（已按标尺换算）' : '（未校准）')
        : '尚未导入，样板间仅示意'),
    '',
    '02   预留净尺寸 · 宽 × 深 × 高',
  ]
  for (let cat of targets) {
    const z = survey.zones[cat]
    lines.push(
      cat + '位 · ' + (z.room || '位置待确认') + '    ' + measureLine(z),
      '  ' + (z.detail || '安装条件待核对'),
    )
  }
  lines.push(
    '  冰箱请复测门体开启、插座与散热距离。',
    '  洗衣机请复测台下净高、开门距离、上下水和电源。',
    '',
    '03   客户填写与对话提取',
  )
  if (!survey.needs.length) lines.push('暂无明确的品类选择')
  for (const n of survey.needs)
    lines.push(
      n.room +
        ' · ' +
        n.category +
        '    ' +
        n.status +
        (n.note ? '    ' + n.note : '') +
        '（' +
        n.source +
        '）',
    )
  const more = (r.rooms || []).filter(
    (x) => !survey.needs.some((n) => n.room === x.room && n.category === x.category),
  )
  lines.push('', '04   需求线索 · 请先向客户确认')
  let clues = [
    ...survey.clues,
    ...(r.facts || []),
    ...more.map((x) =>
      [x.room, x.category, x.need, x.quantity, x.position, x.install, x.size, x.preference]
        .filter((v) => v && v !== '待确认')
        .join(' · '),
    ),
    r.preference,
  ].filter((x) => x && x !== '待确认')
  lines.push(...(clues.length ? clues : ['常用房间、已有设备、使用频率及功能偏好待了解。']))
  if (intents.length) {
    lines.push('', '客户自主试放 · 仅供核对')
    for (let x of intents) {
      const trial = x.only
        ? '只存参数'
        : scene.failed.includes(x) || !roomNames().includes(x.room)
          ? '当前无法放置'
          : x.positionName
      lines.push(
        [
          x.room,
          x.category,
          x.sku ? 'SKU ' + x.sku + ' ' + x.name : '',
          trial,
          x.install,
          '机身 ' + x.mm.join(' × ') + ' mm（' + x.source + '）',
        ]
          .filter(Boolean)
          .join(' · '),
      )
      if (x.niche)
        lines.push(
          '  对照预留位 ' +
            measureLine({ mm: x.niche }) +
            '，' +
            x.niche
              .map((v, i) =>
                !v
                  ? '宽深高'[i] + '待测'
                  : '宽深高'[i] + (v < x.mm[i] ? '差 ' : '余 ') + Math.abs(v - x.mm[i]) + ' mm',
              )
              .join('，'),
        )
    }
  }
  lines.push(
    '',
    '05   导购待核对',
    ...(r.pending || []),
    ...reportWarnings().filter((x) => !x.includes('示意机身')),
    '核实各房间新增与保留的设备、数量及位置。确认烟道、空调外机位及晾衣架的固定点和电源。',
    '所有模型自动摆放的设备均为示意。请按现场实测、产品说明及安装要求复核。',
    '',
    '06   客户原话',
    ...(statements.length ? statements.map((s, i) => i + 1 + '. ' + s) : ['暂无对话记录']),
  )
  return lines.join('\n')
}

function openRecord() {
  $('recordContent').innerHTML = recordMarkup()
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
function recordMarkup() {
  const [header, ...parts] = textRecord().split(/\n\n(?=0[1-6]   |客户自主试放)/)
  const time = header.split('\n')[1]
  return (
    '<div class="stamp">' +
    esc(time) +
    '</div>' +
    parts
      .map((part) => {
        const [title, ...lines] = part.split('\n')
        return (
          '<section><h3>' +
          esc(title) +
          '</h3>' +
          lines
            .map(
              (line) =>
                '<div class="' +
                (line.startsWith('冰箱位 ·') || line.startsWith('洗衣机位 ·') ? 'highlight' : '') +
                '">' +
                esc(line.trim()) +
                '</div>',
            )
            .join('') +
          '</section>'
        )
      })
      .join('')
  )
}
function documentHTML() {
  return (
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>全屋大家电导购需求单</title><style>body{font:14px/1.68 "Microsoft YaHei",sans-serif;max-width:820px;margin:26px auto;color:#303440;padding:18px;overflow-wrap:anywhere}small{color:#bc3a33;font-size:15px;font-weight:700}h1{font-size:25px;margin:4px 0}.stamp{font-size:13px;color:#666}section{margin:20px 0 0;break-inside:avoid}h3{font-size:16px;white-space:pre;color:#353742;margin:0 0 9px;border-bottom:1px solid #dedfe2;padding-bottom:6px}.highlight{margin:6px 0 0;color:#ab342d;font-weight:bold}div{white-space:pre-wrap;font-variant-numeric:tabular-nums}@media print{body{margin:0;padding:0;font-size:12px}section{margin-top:12px}}</style><body><small>京东家电</small><h1>全屋大家电 · 导购需求单</h1>' +
    recordMarkup() +
    '</body></html>'
  )
}
function exportDoc() {
  const blob = new Blob([documentHTML()], { type: 'text/html;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = '全屋大家电导购需求单_' + new Date().toISOString().slice(0, 10) + '.html'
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
  updateGaps()
  $('compare').hidden = !layout
  const issues = reportWarnings()
  $('basis').lastChild.textContent = issues.length
    ? '建模依据 · ' + issues.length + ' 项待核对'
    : '建模依据'
  $('basis').classList.toggle('issue', !!issues.length)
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
    $('context').append(el('div', r.name + ' · 点选记录需求'))
    for (let item of intents.filter((i) => i.room === r.name && !i.only))
      $('context').append(
        el('small', item.category + ' · ' + item.mm.join(' × ') + ' mm · ' + item.source, 'dims'),
      )
    for (let c of categoriesFor(r.name).slice(0, 5))
      $('context').append(button(c, () => openAppliance(r.name, c)))
  }
  const count = new Set([...survey.needs, ...intents].map((n) => n.room + '|' + n.category)).size
  $('count').textContent = count
  $('count').classList.toggle('nonzero', count > 0)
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
  setOptions()
  scene.setItems(intents.filter((i) => !i.only))
  sync()
  record = null
}
function applyLayout(plan) {
  layout = plan
  activeRoom = '全屋'
  scene.view = 'orbit'
  scene.mode = 'home'
  setOptions()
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
      (plan ? ' 大家电已按房间试放，仅作示意。' + reportWarnings().join('。') : '') +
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
let editing = '冰箱',
  draft
function updateGaps() {
  for (let [i, cat] of targets.entries()) {
    const zone = survey.zones[cat],
      field = $(i ? 'washGap' : 'coldGap')
    field.textContent = zone.mm.some(Boolean) ? zone.mm.map((n) => n || '—').join(' × ') : '待测量'
    field.classList.toggle('measured', zone.mm.some(Boolean))
  }
}
function renderGap(c) {
  editing = c
  const z = draft[c],
    sel = $('gapRoom')
  all('[data-gap]').forEach((b) => b.classList.toggle('active', b.dataset.gap === c))
  sel.replaceChildren(new Option('位置待确认', ''))
  const names = roomNames()
    .slice(1)
    .filter((n) => zoneTypes[c].includes(kind(n)))
  for (let name of new Set(
    [...names, ...zoneTypes[c].filter((t) => !names.some((n) => kind(n) === t)), z.room].filter(Boolean),
  ))
    sel.add(new Option(name + (names.includes(name) ? '' : ' · 图中未标出'), name))
  sel.value = z.room
  inputs('gapFields').forEach((a, i) => (a.value = z.mm[i] || ''))
  $('gapNotes').value = z.detail
  $('gapNotes').placeholder = c === '冰箱' ? '例如，平嵌，左侧靠墙' : '例如，叠放，右侧有进水口'
  $('gapHelp').textContent =
    c === '冰箱'
      ? '量柜体内侧最窄处。净深要扣除背板、插座与突出的管线，再核对开门角度和厂家散热要求。'
      : '量洗衣柜内部和台面下方的净空，留意龙头、排水管、插座与前方开门空间。叠放时需核对连接件高度。'
}
function openGaps(c) {
  draft = structuredClone(survey.zones)
  renderGap(c)
  $('measureDialog').showModal()
}
function readGap() {
  const mm = values('gapFields').map((v) => v || null)
  if (inputs('gapFields').some((n) => !n.validity.valid || (n.value !== '' && Number(n.value) < 100))) {
    toast('请输入 100 至 6000 之间的整毫米数，未量可留空。')
    return false
  }
  draft[editing] = { room: $('gapRoom').value, detail: $('gapNotes').value.trim(), mm }
  return true
}
function setOptions() {
  for (const i of intents) if (targets.includes(i.category)) i.niche = measuredNiche(i.category, i.room)

  const excluded = survey.needs.filter((n) => n.status === '不需要').map((n) => n.room + '|' + n.category)
  const chosen = (c) =>
    survey.zones[c].room ||
    survey.needs.find((n) => n.category === c && n.status === '需要' && zoneTypes[c].includes(kind(n.room)))
      ?.room
  scene.options = {
    excluded,
    laundry: chosen('洗衣机'),
    fridge: chosen('冰箱'),
    noWasher: excluded.includes('位置待确认|洗衣机'),
  }
}
function reportWarnings() {
  const issues = [...scene.missing.map((n) => n + ' 暂无合适位置')]
  for (let state of scene.arranged.values())
    for (let a of state.placed) {
      const { category, room, mm } = a.item
      const niche = measuredNiche(category, room)
      if (!niche) continue
      const gaps = niche
        .map((n, i) => (n && n < mm[i] ? '宽深高'[i] + '差 ' + (mm[i] - n) + ' mm' : ''))
        .filter(Boolean)
      if (gaps.length)
        issues.push(
          room + ' · ' + category + (a.demo ? '示意机身' : '试放机身') + '超出预留位，' + gaps.join('，'),
        )
    }
  for (const cat of targets) {
    const name = survey.zones[cat].room
    if (name && !roomNames().includes(name)) issues.push(name + ' · ' + cat + ' 的位置未在图中找到')
    if (name && intents.some((i) => i.category === cat && !i.only && i.room !== name))
      issues.push(cat + ' 试放位置与预留位不一致')
  }
  const names = scene.world.rooms.filter((r) => kind(r.name) === '未命名').map((r) => r.name)
  if (names.length) issues.push(names.join('、') + ' 用途待确认')
  if (layout?.inferredNames?.length) issues.push('客厅位置为推测，请对照原图')
  return issues
}
function openBasis() {
  const world = scene.world,
    allHoles = world.walls.flatMap((w) => w.holes),
    steps = $('modelSteps')
  const nr = world.rooms.length,
    shared = world.walls.filter((w) => w.names.length > 1).length
  const n = [...scene.arranged.values()].reduce((s, a) => s + a.placed.length, 0)
  steps.replaceChildren()
  const details = [
    [
      '读图分区',
      (layout ? '使用原图上的分区轮廓' : '使用内置样板间') +
        '，共 ' +
        nr +
        ' 个空间。' +
        (world.rooms.some((r) => kind(r.name) === '客厅') ? '已标出客厅。' : '未标出客厅。'),
    ],
    [
      '标尺换算',
      (world.sample
        ? '样板间预设比例'
        : world.calibrated
          ? '原图每像素对应 ' + (layout.scale * 1000).toFixed(2) + ' mm'
          : '未校准，按图纸长边约 11.8 m 估算') +
        '，层高 ' +
        Math.round(world.height * 1000) +
        ' mm。',
    ],
    [
      '共墙与门窗',
      '相邻轮廓合并为 ' +
        shared +
        ' 段共墙，保留 ' +
        allHoles.filter((o) => o.type === 'door').length +
        ' 个门洞和 ' +
        allHoles.filter((o) => o.type === 'window').length +
        ' 扇窗。',
    ],
    [
      '大家电试放',
      '按房间检查墙面、开口与占地，已放入 ' +
        n +
        ' 件。烟灶对齐，晾衣架沿顶面找位置。上下水、烟道和电源需现场确认。',
    ],
  ]
  for (const [i, [title, desc]] of details.entries()) {
    const row = el('div')
    row.append(el('b', '0' + (i + 1) + '  ' + title), el('p', desc))
    steps.append(row)
  }
  for (let issue of [...new Set([...world.warnings, ...reportWarnings()])])
    steps.append(el('div', issue, 'notice'))
  $('roomReport').replaceChildren()
  for (let [name, s] of scene.arranged) {
    let a = button('', () => {
      $('basisDialog').close()
      scene.mode = 'home'
      scene.view = 'orbit'
      setRoom(name)
    })
    a.append(
      el('b', name),
      el(
        'span',
        s.placed.map((p) => p.item.category + (p.demo ? '' : '（试放）')).join('、') || '暂无摆放',
      ),
      el('small', '↗'),
    )
    $('roomReport').append(a)
  }
  $('backOriginal').hidden = !layout
  $('basisDialog').showModal()
}
function setupTools(edit) {
  $('basis').onclick = openBasis
  $('compare').onclick = edit
  $('backOriginal').onclick = () => {
    $('basisDialog').close()
    edit()
  }
  $('deviceMap').onclick = () => {
    $('basisDialog').close()
    scene.mode = 'devices'
    scene.view = 'orbit'
    scene.hiddenLabels = false
    $('toggleLabels').classList.remove('off')
    setRoom('全屋')
  }
  dimInputs('gapFields')
  inputs('gapFields').forEach((a) => {
    a.min = 100
    a.max = 6000
    a.oninput = null
    a.placeholder = '待测'
  })
  $('library').onclick = () => openGaps(survey.focus || '冰箱')
  all('[data-zone]').forEach((b) => (b.onclick = () => openGaps(b.dataset.zone)))
  all('[data-gap]').forEach(
    (b) =>
      (b.onclick = () => {
        if (readGap()) renderGap(b.dataset.gap)
      }),
  )
  $('gapReset').onclick = () => {
    draft[editing] = fresh().zones[editing]
    renderGap(editing)
  }
  $('gapSave').onclick = () => {
    if (!readGap()) return
    survey.zones = draft
    survey.focus = editing
    $('measureDialog').close()
    updateItems()
    if ($('applianceDialog').open && targets.includes(category)) {
      const niche = measuredNiche(category, $('productRoom').value)
      inputs('nicheFields').forEach((a, i) => (a.value = niche?.[i] || ''))
      $('niche').open = !!niche
      checkSize()
    }
    toast('预留位已保存。' + reportWarnings().join('。'))
  }
  $('toGap').onclick = () => openGaps(category)
  $('saveNeed').onclick = () => {
    const room = $('productRoom').value,
      status = $('needState').value
    putNeed(survey, { room, category, status, note: $('needNote').value.trim(), source: '本人填写' })
    if (status === '不需要') intents = intents.filter((i) => i.category !== category || i.room !== room)
    if (status === '需要' && targets.includes(category)) survey.zones[category].room = room
    $('applianceDialog').close()
    updateItems()
    toast(room + ' · ' + category + ' 已记为“' + status + '”')
  }
  $('deleteNeed').onclick = () => {
    survey.needs = survey.needs.filter((n) => n.room !== $('productRoom').value || n.category !== category)
    $('applianceDialog').close()
    updateItems()
    toast('已移除记录')
  }
}
function measuredNiche(c, room) {
  const z = survey.zones[c]
  return z && (!z.room || z.room === room) && z.mm.some(Boolean) ? z.mm : null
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
  const good =
    mm.every((n) => Number.isInteger(n) && n > 0 && n <= 12000) &&
    inputs('nicheFields').every((a) => !a.validity.badInput && (!a.value || a.validity.valid))
  if (!good) errors.push('请填写机身宽、深、高，使用 1 至 12000 的整毫米数。预留尺寸可以留空。')
  const result = good ? scene.check(item) : null
  if (item.niche && good) {
    let left = item.niche.map((v, i) => (v ? v - mm[i] : '待测'))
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
      ? [
          category === '电动晾衣架'
            ? '吊装示意，请核实顶面承重、电源与升降净空。'
            : '试放位置在墙面 ' + result.percent + '% 处。需核对开门、散热、管线及安装余量。',
        ]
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
  if (!q.some((s) => s.length >= 4 && /\d/.test(s))) return
  const list = catalog
    .filter(
      (p) =>
        matchType(p.name, category) && q.every((s) => (p.sku + ' ' + p.name).toLowerCase().includes(s)),
    )
    .sort((a, b) => Number(!!photos[b.sku]) - Number(!!photos[a.sku]))
  if (!list.length) root.append(el('p', '未找到匹配项，可以自行填写机身尺寸并上传正面照片。'))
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
  const need = survey.needs.find((n) => n.room === room && n.category === c)
  $('needState').value = need?.status || '待确认'
  $('needNote').value = need?.note || ''
  $('deleteNeed').hidden = !need
  $('toGap').hidden = !targets.includes(c)
  const example = scene.arranged.get(room)?.placed.find((v) => v.item.category === c)
  const gap = measuredNiche(c, room)
  const gapInfo = gap ? ' · 预留 ' + measureLine({ mm: gap }) : ''
  const details = example
    ? (example.demo ? '示意机身 ' : '试放机身 ') + example.item.mm.join(' × ') + ' mm' + gapInfo
    : ''
  const notice = reportWarnings().find((s) => s.startsWith(room + ' · ' + c))
  $('deviceInfo').textContent = [details, notice].filter(Boolean).join('。')
  $('deviceInfo').hidden = !$('deviceInfo').textContent
  $('testFit').open = false
  $('placement').parentElement.hidden = c === '电动晾衣架'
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
        cat +
          ([...survey.needs, ...intents].some((i) => i.room === room && i.category === cat) ? ' ✓' : ''),
        () => selectCategory(cat),
        cat === c ? 'active' : '',
      ),
    )
  }
  if (!c) return
  $('productResults').scrollTop = 0
  setSize(
    pending?.mm || sizes[c],
    pending?.source || '品类估算',
    measuredNiche(c, room) || pending?.niche || null,
    pending?.axes,
  )
  renderProductResults()
  renderPhoto()
}
function openAppliance(r = activeRoom, c = null) {
  const sel = $('productRoom')
  sel.replaceChildren()
  for (let n of roomNames().slice(1)) sel.add(new Option(n, n))
  sel.value =
    roomNames().includes(r) && r !== '全屋' ? r : roomNames().includes('客厅') ? '客厅' : roomNames()[1]
  $('applianceTitle').textContent = '房间需求'
  selectCategory(c || categoriesFor(sel.value)[0])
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
      category === '电动晾衣架'
        ? '顶面吊装'
        : (Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? '左侧' : '右侧') : nz > 0 ? '后侧' : '前侧') +
          '靠墙 ' +
          result.percent +
          '%'
  }
  if (targets.includes(category) && item.niche) {
    survey.zones[category].mm = item.niche.map((n) => n || null)
    survey.zones[category].room = item.room
    setOptions()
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
async function send(text, finish = false) {
  if (busy) return
  const q = String(text || $('input').value).trim()
  if (!q && !finish) return
  let reply = ''
  if (!finish) {
    detectFields(q)
    const old = JSON.stringify(scene.options)
    reply = listen(survey, q, layout?.rooms.map((r) => r.name) || [], activeRoom)
    setOptions()
    if (old !== JSON.stringify(scene.options)) scene.rebuild()
    sync()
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
    if (!online) b.textContent = reply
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
    b.textContent = '云端暂未完成请求，已保留原始需求。' + (finish ? '' : '\n' + reply)
  } finally {
    busy = false
    $('send').disabled = $('finish').disabled = false
  }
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
  setupTools(edit)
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
  for (let id of ['editRoom', 'addHere']) $(id).onclick = () => openAppliance()
  all('[data-budget]').forEach(
    (b) =>
      (b.onclick = () => {
        budgetSet(budget === +b.dataset.budget ? null : b.dataset.budget)
        record = null
      }),
  )
  for (let id of ['house', 'city', 'phase', 'install']) $(id).onchange = () => (record = null)
  $('productRoom').onchange = () => selectCategory(categoriesFor($('productRoom').value)[0])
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
    toast('已清除试放')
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
