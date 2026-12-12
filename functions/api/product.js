import { CATALOG } from '../_lib/catalog.js'
import { json } from '../_lib/common.js'
// Read product media only for an exact SKU in the supplied catalog. Never accept a URL from the client.
const catalog = new Set(CATALOG.map((i) => i.sku))
const cache = new Map()
export function parseGallery(html, sku) {
  const product = html.match(
    /"product"\s*:\s*\{\s*"skuId"\s*:\s*"(\d+)"[^{}]{0,2000}?"imageurl"\s*:\s*"([^"]+)"/i,
  )
  if (!product || product[1] !== sku) return []
  const item = html.match(/"item"\s*:\s*\{\s*"image"\s*:\s*(\[[^\]]{2,5000}\])/)
  let list = []
  try {
    if (item) list = JSON.parse(item[1])
  } catch {}
  if (!Array.isArray(list) || list[0] !== product[2]) list = [product[2]]
  return list
    .filter(
      (path) =>
        typeof path === 'string' &&
        /^jfs\/(?:[a-zA-Z0-9_-]+\/){1,12}[a-zA-Z0-9_-]+\.(?:png|webp|jpe?g)$/i.test(path),
    )
    .slice(0, 5)
}
async function get(url) {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 9500)
  try {
    let res = await fetch(url, {
      redirect: 'error',
      signal: controller.signal,
      cf: { cacheEverything: true, cacheTtl: 3600 },
    })
    if (!res.ok || Number(res.headers.get('content-length')) > 3500000) throw Error()
    const bytes = await res.arrayBuffer()
    if (bytes.byteLength > 3500000) throw Error()
    return { bytes, type: res.headers.get('content-type')?.split(';')[0] }
  } finally {
    clearTimeout(timer)
  }
}
export async function onRequestGet({ request }) {
  const q = new URL(request.url).searchParams,
    sku = q.get('sku'),
    index = q.get('image')
  if (!catalog.has(sku) || (index !== null && !/^[0-4]$/.test(index)))
    return json(400, { error: '请输入目录内的 SKU' })
  try {
    let entry = cache.get(sku)
    if (!entry || entry.until < Date.now()) {
      const html = await get('https://item.m.jd.com/product/' + sku + '.html')
      const list = parseGallery(new TextDecoder().decode(html.bytes), sku)
      if (!list.length) throw Error()
      entry = { list, until: Date.now() + 3600000 }
      cache.set(sku, entry)
    }
    if (index === null) return json(200, { sku, count: entry.list.length })
    if (!entry.list[index]) return json(404, { error: '未找到此商品图' })
    const { bytes, type } = await get('https://m.360buyimg.com/mobilecms/s750x750_' + entry.list[index])
    if (!/^image\/(?:webp|jpeg|png|avif)$/.test(type)) throw Error()
    return new Response(bytes, {
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return json(502, { error: '京东商品图暂不可用，请上传正面图' })
  }
}
