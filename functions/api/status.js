import { json } from '../_lib/common.js'
export function onRequestGet({ env }) {
  return json(200, {
    ready: Boolean(env.DEEPSEEK_API_KEY),
    visionReady: env.VISION_API_URL
      ? !!(env.VISION_API_KEY && env.VISION_MODEL)
      : !!(env.DEEPSEEK_API_KEY || env.VISION_API_KEY),
    provider: 'DeepSeek',
    mode: 'diagnostic',
    quotaGuard: !!env.USAGE_KV,
    note: 'ready仅表示已配置密钥，不代表已验证模型余额或图纸识别准确度',
  })
}
