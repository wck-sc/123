import { kind } from './rooms.js'
export const targets = ['冰箱', '洗衣机']
export const zoneTypes = { 冰箱: ['厨房', '餐厅'], 洗衣机: ['阳台', '卫生间'] }
export const fresh = () => ({
  focus: '',
  family: '',
  storage: '',
  clues: [],
  needs: [],
  skipped: [],
  zones: Object.fromEntries(targets.map((c) => [c, { room: '', mm: [null, null, null], detail: '' }])),
})
export const measureLine = (zone) => zone.mm.map((n) => n || '待测').join(' × ') + ' mm'
export function putNeed(state, row) {
  const index = state.needs.findIndex((a) => row.room === a.room && row.category === a.category)
  if (index < 0) state.needs.push(row)
  else state.needs[index] = { ...state.needs[index], ...row }
}
export function parseGaps(s) {
  const out = [null, null, null]
  if (/机身|机器尺寸|产品尺寸|外形尺寸|型号|商品尺寸/.test(s) && !/预留|净[宽高深]|柜体|洞口/.test(s))
    return out
  const q = s
    .split(/预留|柜体|洞口/)
    .at(-1)
    .split(/机身|机器尺寸|产品尺寸|外形尺寸|型号|商品尺寸/)[0]
  const toMm = (v, u) => {
    if (!u && Number(v) < 300) return null
    let n = Math.round(Number(v) * (/^(厘米|公分|cm)$/i.test(u) ? 10 : /^(米|m)$/i.test(u) ? 1000 : 1))
    return n >= 100 && n <= 6000 ? n : null
  }
  const triple = q.match(
    /(\d+(?:\.\d+)?)\s*(毫米|mm|公分|厘米|cm|米|m)?\s*[x×*乘]\s*(\d+(?:\.\d+)?)\s*(毫米|mm|公分|厘米|cm|米|m)?\s*[x×*乘]\s*(\d+(?:\.\d+)?)\s*(毫米|mm|公分|厘米|cm|米|m)?(?!\d)/i,
  )
  if (triple)
    for (let i = 0; i < 3; i++)
      out[i] = toMm(triple[1 + i * 2], triple[2 + i * 2] || triple[6] || triple[2])
  const pairs = Array.from(
    q.matchAll(
      /(宽|进深|深|高)(?:度)?\s*(?:改成|改为|大约|大概|约|是|为|有|[：:])?\s*(\d+(?:\.\d+)?)\s*(毫米|mm|公分|厘米|cm|米|m)?/gi,
    ),
  )
  for (const m of pairs) out['宽深高'.indexOf(m[1].at(-1))] = toMm(m[2], m[3] || pairs.at(-1)[3])
  return out
}
function zoneSegments(q, focus) {
  const zones = [],
    parts = q.split(
      /[。；;！\n]|[，,](?=[^，,。；;]{0,12}(?:冰箱|洗衣机|洗烘区|空调|电视|挂机|晾衣|烟机|灶具))/g,
    )
  for (let p of parts) {
    let cat = p.match(/冰箱|洗衣机|洗烘区/)?.[0]
    if (cat === '洗烘区') cat = '洗衣机'
    if (!cat && /电视|空调|烟机|灶具|晾衣|挂机/.test(p.split(/[，,]/)[0])) continue
    if (!cat && !/预留|净?[宽高深]|[x×*乘]|嵌入|独立摆|并排|叠放|放在|阳台|卫生间/.test(p)) continue
    cat ||= focus
    if (!cat) continue
    focus = cat
    let start = p.indexOf(cat),
      later = p.slice(start + cat.length).search(/冰箱|洗衣机/)
    if (start >= 0 && later >= 0) {
      const i = start + cat.length + later
      if (/和|及|、|或者/.test(p.slice(start + cat.length, i))) continue
      const next = zoneSegments(p.slice(i), focus)
      zones.push([cat, p.slice(0, i)], ...next)
      focus = next.at(-1)?.[0] || focus
    } else zones.push([cat, p])
  }
  return zones
}
const applianceNames = [
  ['洗衣机', /洗衣机/],
  ['冰箱', /冰箱/],
  ['电动晾衣架', /电动晾衣架|晾衣机|电动晾衣杆/],
  ['电视', /电视/],
  ['柜式空调', /柜机|立式空调|台式空调|柜式空调/],
  ['挂式空调', /挂机|挂式空调|壁挂空调/],
  ['油烟机', /烟机/],
  ['燃气灶', /燃气灶|煤气灶|灶具/],
  ['烘干机', /烘干机/],
  ['洗碗机', /洗碗机/],
  ['中央空调', /中央空调/],
]
export function listen(state, text, rooms = [], current = '全屋') {
  const q = text.trim(),
    notes = [],
    clue = (s) => {
      if (!state.clues.includes(s)) state.clues.push(s)
    }
  const family = q.match(
    /(?:一家|家里|家有|我们|我家)?[一二两三四五六七八九十1-9](?:口(?:人|之家)?|个人|人住)/,
  )
  if (family) state.family = family[0].replace(/^(我家|我们|家有|家里|一家)/, '')
  if (/囤|一周买|每周买|一周采购|备菜/.test(q) && !state.storage)
    clue('集中采购或囤菜，需确认冷冻、保鲜空间各占多少。')
  if (
    /冷冻多|冻肉|冷冻肉|主要.*冷冻|偏.*冷冻|蔬果多|蔬菜多|果蔬多|保鲜多|保鲜为主|冷冻为主|各半/.test(q) &&
    !/[？?]|还是/.test(q)
  ) {
    state.storage = q.slice(0, 100)
    state.clues = state.clues.filter((s) => !s.startsWith('集中采购或囤菜') && !s.startsWith('储存习惯'))
    clue('储存习惯 · ' + state.storage)
    state.focus = '冰箱'
  }
  if (/宝宝|小孩|儿童|婴儿|孩子/.test(q)) clue('家有孩子，洗衣频率和分开洗的习惯待确认。')
  if (/夜间|怕吵|睡眠|噪音|安静|静音/.test(q)) clue('确认对卧室空调和夜间洗衣噪声的要求。')
  if (/爆炒|煎炸|油烟重/.test(q)) clue('经常重油烹饪，需确认排烟方式和烟道位置。')
  const names = [
    ...new Set([
      ...rooms,
      '客餐厅',
      '客厅',
      '主卧',
      '次卧',
      '儿童房',
      '厨房',
      '餐厅',
      '卫生间',
      '厕所',
      '阳台',
      '卧室',
    ]),
  ].sort((a, b) => b.length - a.length)
  const resolve = (name) => {
    if (rooms.includes(name)) return name
    const options = rooms.filter((r) => kind(r) === kind(name))
    return options.length === 1 && (!['卧室', '其他'].includes(kind(name)) || name === '卧室')
      ? options[0]
      : name === '厕所'
        ? '卫生间'
        : name
  }
  const segments = zoneSegments(q, state.focus)
  for (const [cat, part] of segments) {
    state.focus = cat
    const z = state.zones[cat]
    const matches = names.filter((n) => part.includes(n) && zoneTypes[cat].includes(kind(n)))
    const multi = new Set(matches.map((n) => kind(n))).size > 1
    if (matches.length && !multi && !/还是|或者|不放|不要|能不能|能放|可以吗|[?？]/.test(part))
      z.room = resolve(matches[0])
    const mm = parseGaps(part)
    if (mm.some(Boolean)) {
      z.mm = mm.map((v, i) => v || z.mm[i])
      notes.push(cat + '位净宽 × 深 × 高为 ' + measureLine(z) + '。')
    }
    let detail = part.match(
      cat === '冰箱' ? /不嵌入|独立摆放|嵌入式|嵌入|零嵌|平嵌/ : /并排|叠放|单机|叠装/,
    )?.[0]
    if (detail && !/还是|或者|[?？]/.test(part)) z.detail = detail
  }
  for (let clause of q.split(/[，,。；;！\n]/)) {
    if (/还是|或者|考虑|可能|吗|是否|怎么|多大|想了解|能放|预算|[?？]/.test(clause)) continue
    const explicit = names.find((n) => clause.includes(n))
    for (const [category, re] of applianceNames) {
      const m = clause.match(re)
      if (!m) continue
      const before = clause.slice(0, m.index),
        after = clause.slice(m.index + m[0].length)
      const mark =
        before
          .match(
            /(?:不要|不用买|不需要|无需|不装|不买|已经有|已有|保留|想装|想买|需要|要买|要装|要|计划装|准备买|想在|想放)[^，。]*$/,
          )?.[0]
          ?.match(
            /不要|不用买|不需要|无需|不装|不买|已经有|已有|保留|想装|想买|需要|要买|要装|要|计划装|准备买|想在|想放/g,
          )
          ?.at(-1) || after.match(/^(不要|不用买|不需要|无需|不装|不买|已有|保留|需要|要装|要买)/)?.[0]
      if (!mark || /不想买|不打算买|暂时不|想问|想了解|想知道|有没有|需不需要|要不要/.test(clause)) continue
      const status = /^(不|无)/.test(mark) ? '不需要' : /有|保留/.test(mark) ? '已有' : '需要'
      const room = explicit
        ? resolve(explicit)
        : state.zones[category]?.room || (current === '全屋' ? '位置待确认' : current)
      putNeed(state, { room, category, status, source: '对话提取' })
    }
  }
  if (/小家电|电饭煲|小烤箱|空气炸锅|电水壶|吹风机/.test(q) && !segments.length)
    return '这里只整理大家电的使用需求。家里一般几个人吃饭，平时多久采购一次食材？'
  if (/没量|不知道|不清楚|跳过|以后量|还没测|未测/.test(q)) {
    if (state.focus && !state.skipped.includes(state.focus)) state.skipped.push(state.focus)
    return '这项先留给导购核对。平时在家做饭和洗衣的频率怎么样？'
  }
  if (!notes.length && /怕吵|睡眠浅|安静|噪音|静音/.test(q) && !/一周买|每周买|囤/.test(q))
    return '你提到了噪声。是夜里卧室空调影响睡眠，还是洗衣机离卧室比较近？'
  if (!notes.length && /宝宝|小孩|婴儿|有孩子/.test(q) && !/一周买|每周买|囤/.test(q))
    return '有孩子的家庭，衣物分洗和洗衣频率可能更重要。平时一天洗几次，会分开洗吗？'
  const prefix = notes.join('\n') || (family ? '记下了，家里有' + state.family + '。' : '')
  if (/囤|一周买|每周买|一周采购|冷冻|备菜/.test(q) && !notes.length && !state.storage) {
    state.focus = '冰箱'
    return prefix + '一次买几天的菜，可能更在意储存空间。平时冷冻肉类多，还是蔬果保鲜多？'
  }
  if (/空调|挂机|柜机/.test(q) && !notes.length)
    return prefix + '哪些卧室需要新装，哪些已有空调？客厅和卧室的外机位、管孔留好了吗？'
  if (/晾衣/.test(q) && !notes.length && !segments.length)
    return prefix + '阳台吊顶有没有预留电源和固定点？升降时需要避开窗扇或柜门吗？'
  if (/烟机|灶具|爆炒|燃气/.test(q) && !notes.length)
    return prefix + '平时爆炒多吗？厨房烟道和灶台开孔的位置有没有定下来？'
  if (/电视/.test(q) && !/冰箱|洗衣机/.test(q))
    return /不要|不买|不需要/.test(q)
      ? '电视先不列入添置项。客厅是否有需要保留的空调？'
      : '记下了。观看距离大约是多少？电视墙的电源位置定了吗？'
  let cat = state.focus
  if (!cat && family) {
    state.focus = cat = '冰箱'
  }
  if (
    cat &&
    !state.skipped.includes(cat) &&
    !state.needs.some((n) => n.category === cat && n.status === '不需要')
  ) {
    const z = state.zones[cat],
      left = z.mm.map((v, i) => (v ? '' : '净' + '宽深高'[i])).filter(Boolean)
    if (left.length)
      return prefix + cat + '位的' + left.join('、') + '量过吗？可以按毫米填写，没量也可以先跳过。'
    if (!z.detail)
      return (
        prefix +
        (cat === '冰箱' ? '冰箱是独立摆放还是嵌入柜体？' : '洗衣机是单独使用，还是要跟烘干机叠放或并排？')
      )
    if (!z.room)
      return prefix + (cat === '冰箱' ? '冰箱准备放在厨房还是餐厅？' : '洗衣机准备放在阳台还是卫生间？')
    return (
      prefix +
      (cat === '冰箱'
        ? '冰箱开门那一侧有墙吗？插座和散热空间需要再核一下。'
        : '洗衣机位的进水、排水、插座和开门空间都留好了吗？')
    )
  }

  if (state.family) return '我会把这条描述留给导购核对。家里哪些大家电打算保留，哪些需要新添？'
  return '我会把需求整理给导购，由导购核对后选品。家里常住几个人，平时多久买一次菜？'
}
