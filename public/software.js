function softProject(m, x, y, z, w, h) {
  let q = m[3] * x + m[7] * y + m[11] * z + m[15]
  if (q < 0.08) return null
  let i = 1 / q
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) * i * w * 0.5 + w * 0.5,
    h * 0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) * i * h * 0.5,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) * i,
    i,
  ]
}
function raster(a, b, c, w, h, depth, callback) {
  let ax = a[0],
    ay = a[1],
    bx = b[0],
    by = b[1],
    cx = c[0],
    cy = c[1],
    den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
  if (Math.abs(den) < 0.04) return
  const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
    maxX = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))),
    minY = Math.max(0, Math.floor(Math.min(ay, by, cy))),
    maxY = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)))
  if (minX > maxX || minY > maxY) return
  let dx0 = (by - cy) / den,
    dx1 = (cy - ay) / den,
    dy0 = (cx - bx) / den,
    dy1 = (ax - cx) / den
  let u = ((by - cy) * (minX + 0.5 - cx)) / den + ((cx - bx) * (minY + 0.5 - cy)) / den,
    v = ((cy - ay) * (minX + 0.5 - cx)) / den + ((ax - cx) * (minY + 0.5 - cy)) / den
  for (let y = minY; y <= maxY; y++) {
    let U = u,
      V = v,
      idx = y * w + minX
    for (let x = minX; x <= maxX; x++, idx++, U += dx0, V += dx1) {
      let T = 1 - U - V
      if (U < -0.0001 || V < -0.0001 || T < -0.0001) continue
      let z = U * a[2] + V * b[2] + T * c[2]
      if (z < -1 || z > 1 || z >= depth[idx]) continue
      if (callback) callback(idx, U, V, T, z)
      else depth[idx] = z
    }
    u += dy0
    v += dy1
  }
}
import * as T from './vendor/three.js'
const textures = new WeakMap()
function pixels(tex) {
  if (!tex?.image) return null
  if (!textures.has(tex)) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 384
    let g = canvas.getContext('2d')
    g.drawImage(tex.image, 0, 0, 384, 384)
    textures.set(tex, g.getImageData(0, 0, 384, 384).data)
  }
  return textures.get(tex)
}
export function paintSoftware(root, camera, ctx) {
  const w = ctx.canvas.width,
    h = ctx.canvas.height,
    depth = new Float32Array(w * h).fill(Infinity),
    frame = ctx.createImageData(w, h),
    data = frame.data
  const vp = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  root.traverseVisible((o) => {
    if (!o.isMesh || (o.material.transparent && !o.userData.dynamic)) return
    const g = o.geometry,
      attr = g.attributes,
      idx = g.index?.array,
      vert = attr.position.array,
      col = attr.color?.array,
      nor = attr.normal.array,
      uv = attr.uv?.array
    const m = new T.Matrix4().multiplyMatrices(vp, o.matrixWorld).elements
    const tex = o.material.map,
      img = pixels(tex),
      c = new T.Color()
    for (let j = 0; j < (idx?.length || vert.length / 3); j += 3) {
      let i = idx ? idx[j] : j,
        k = idx ? idx[j + 1] : j + 1,
        l = idx ? idx[j + 2] : j + 2
      let proj = (n) => softProject(m, vert[n * 3], vert[n * 3 + 1], vert[n * 3 + 2], w, h)
      const a = proj(i),
        b = proj(k),
        d = proj(l)
      if (!a || !b || !d || (b[0] - a[0]) * (d[1] - a[1]) > (d[0] - a[0]) * (b[1] - a[1])) continue
      if (col) c.fromArray(col, 3 * i)
      else c.copy(o.material.color)
      c.convertLinearToSRGB()
      let shade = o.material.isMeshBasicMaterial
        ? 1
        : 0.73 + 0.26 * nor[3 * i + 1] - 0.09 * nor[3 * i] + 0.12 * nor[3 * i + 2]
      raster(a, b, d, w, h, depth, (n, u, v, t, z) => {
        let base = n * 4,
          red = 255,
          green = 242,
          blue = 231
        if (img) {
          let x = uv[i * 2] * u + uv[k * 2] * v + uv[l * 2] * t,
            y = uv[i * 2 + 1] * u + uv[k * 2 + 1] * v + uv[l * 2 + 1] * t
          x = x * tex.repeat.x + tex.offset.x
          y = 1 - y * tex.repeat.y - tex.offset.y
          let off =
            (Math.floor((x - Math.floor(x)) * 384) + 384 * Math.floor((y - Math.floor(y)) * 384)) * 4
          if (img[off + 3] < 90) return
          red = img[off]
          green = img[off + 1]
          blue = img[off + 2]
        }
        data[base] = red * c.r * shade
        data[base + 1] = green * c.g * shade
        data[base + 2] = blue * c.b * shade
        data[base + 3] = 255
        depth[n] = z
      })
    }
  })
  ctx.putImageData(frame, 0, 0)
}
