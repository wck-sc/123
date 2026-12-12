export const API_URL = 'https://api.deepseek.com/chat/completions'
export const MODEL = 'deepseek-flash'
export const json = (status, data) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
export function upstreamError(status) {
  if (status === 401) return json(502, { error: 'AI 服务认证失败，请检查 Cloudflare 密钥。' })
  if (status === 402) return json(402, { error: '模型账户可用额度不足，已停止本次请求。' })
  if (status === 429) return json(429, { error: '访问繁忙，请稍后重试。' })
  return json(502, { error: '模型服务暂时不可用（HTTP ' + status + '）' })
}
export async function callModel(
  messages,
  apiKey,
  maxTokens = 1200,
  timeoutMs = 38000,
  jsonMode = false,
  options = {},
) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(options.url || API_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: options.model || MODEL,
        messages,
        ...(options.url ? {} : { thinking: { type: 'disabled' } }),
        stream: false,
        max_tokens: maxTokens,
        temperature: 0.3,
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: controller.signal,
    })
    if (!res.ok) return { status: res.status }
    const data = await res.json()
    return { status: 200, content: data.choices?.[0]?.message?.content || '', usage: data.usage || {} }
  } catch (e) {
    return { status: 0, error: e.name === 'AbortError' ? '响应超时，请稍后重试' : '网络请求失败' }
  } finally {
    clearTimeout(timer)
  }
}
export function softLimits(env, request) {
  return {
    monthLimit: Math.max(5000, Math.min(100000000, Number(env.MONTHLY_TOKEN_SOFT_CAP) || 300000)),
    dayLimit: Math.max(1, Math.min(1000, Number(env.DAILY_REQUEST_SOFT_CAP) || 30)),
  }
}
// Optional Cloudflare KV. This is a soft budget guard: KV is eventually consistent, not atomic.
export async function beforeQuota(env, request, limits) {
  if (!env.USAGE_KV) return { ok: true, enabled: false }
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode((env.RATE_SALT || 'jd-v9') + '|' + ip),
  )
  const key = [...new Uint8Array(hash)]
    .slice(0, 12)
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('')
  const date = new Date().toISOString(),
    day = 'user:' + date.slice(0, 10) + ':' + key,
    month = 'usage:' + date.slice(0, 7)
  const [n, total] = await Promise.all([env.USAGE_KV.get(day), env.USAGE_KV.get(month)])
  if (Number(n || 0) >= limits.dayLimit)
    return { ok: false, response: json(429, { error: '今日试点体验次数已达上限。您可联系导购继续沟通。' }) }
  if (Number(total || 0) >= limits.monthLimit)
    return { ok: false, response: json(429, { error: '本月试点 AI 资源额度已达上限，已暂停模型调用。' }) }
  return { ok: true, enabled: true, day, month, dayCount: Number(n || 0), monthCount: Number(total || 0) }
}
export async function afterQuota(env, guard, tokens) {
  if (!guard.enabled) return
  try {
    await Promise.all([
      env.USAGE_KV.put(guard.day, String(guard.dayCount + 1), { expirationTtl: 172800 }),
      env.USAGE_KV.put(guard.month, String(guard.monthCount + Math.max(1, Number(tokens) || 1)), {
        expirationTtl: 3700000,
      }),
    ])
  } catch (_) {
    /* Observability needs external alarms. Never leak backend details. */
  }
}
