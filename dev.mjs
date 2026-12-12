// Dependency-free local preview. Pages serves public/ and functions/ in production.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, extname } from 'node:path'
import * as chat from './functions/api/chat.js'
import * as floorplan from './functions/api/floorplan.js'
import * as status from './functions/api/status.js'
import * as product from './functions/api/product.js'
const functions = { chat, floorplan, status, product }
const env = process.env,
  dir = fileURLToPath(new URL('./public/', import.meta.url)),
  port = Number(env.PORT) || 3000
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
}
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost'),
      path = decodeURIComponent(url.pathname)
    if (!['GET', 'HEAD', 'POST'].includes(req.method)) return res.writeHead(405).end()
    if (path.startsWith('/api/')) {
      const mod = functions[path.slice(5)]
      const f = mod?.[req.method === 'POST' ? 'onRequestPost' : 'onRequestGet']
      if (typeof f !== 'function') return res.writeHead(404).end()
      const body = []
      let size = 0
      for await (const part of req) {
        size += part.length
        if (size > 5000000) return res.writeHead(413).end()
        body.push(part)
      }
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        body: size ? Buffer.concat(body) : undefined,
      })
      const result = await f({ request, env })
      res.writeHead(result.status, Object.fromEntries(result.headers))
      return res.end(Buffer.from(await result.arrayBuffer()))
    }
    if (env.PREVIEW_PACKAGE && path === '/download-v11') {
      const file = await readFile(env.PREVIEW_PACKAGE)
      return res
        .writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="JD-Home-V11-Cloudflare.zip"',
          'Content-Length': file.length,
          'Cache-Control': 'no-store',
        })
        .end(file)
    }
    const file = resolve(dir, '.' + (path === '/' ? '/index.html' : path))
    if (!file.startsWith(dir) || !mime[extname(file)]) return res.writeHead(404).end()
    let data = await readFile(file)
    if (env.PREVIEW_PACKAGE && file === resolve(dir, 'index.html')) {
      data = data
        .toString()
        .replace('</nav>', '</nav><a id="bundle" download href="/download-v11">下载源码</a>')
        .replace(
          '</head>',
          '<style>#bundle{color:#cdd1dc;font-size:13px;white-space:nowrap}#bundle:hover{color:white}@media(max-width:1050px){header .brand span,header .brand i{display:none}}@media(max-width:460px){#bundle{font-size:12px}.brand{gap:5px}.brand strong{font-size:15px}header .primary{font-size:12px;padding:8px}}@media(max-width:345px){.brand strong{display:none}}</style></head>',
        )
    }
    res.writeHead(200, {
      'Content-Type': mime[extname(file)],
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(data)
  } catch (e) {
    res.writeHead(e.code === 'ENOENT' ? 404 : 500).end()
  }
}).listen(port, env.HOST || '127.0.0.1', () => console.log('Local preview ready at port ' + port))
