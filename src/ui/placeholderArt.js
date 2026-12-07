import { seeded } from '../core/math.js'

/**
 * Imágenes de prueba dibujadas con los colores del nodo.
 * Para usar una imagen real, agregar `src: '/media/archivo.jpg'` (y `alt`) al panel.
 */
export function createArt(kind, colors, width, height) {
  const canvas = document.createElement('canvas')
  const scale = 2
  canvas.width = width * scale
  canvas.height = height * scale
  const c = canvas.getContext('2d')
  c.scale(scale, scale)
  c.fillStyle = colors.deep
  c.fillRect(0, 0, width, height)
  const draw = [simmer, bands, portrait, orbits][kind % 4]
  draw(c, width, height, colors, seeded(kind * 17 + 5))
  return canvas
}

function circle(c, x, y, r, fill) {
  c.fillStyle = fill
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
}

function simmer(c, w, h, colors, random) {
  c.fillStyle = colors.main
  c.beginPath()
  c.moveTo(0, h * 0.6)
  for (let x = 0; x <= w; x += 4) {
    c.lineTo(x, h * 0.58 + Math.sin(x / 46) * h * 0.05 + Math.sin(x / 19) * h * 0.02)
  }
  c.lineTo(w, h)
  c.lineTo(0, h)
  c.fill()
  for (let i = 0; i < 24; i++) {
    const k = random()
    const size = 4 + k * k * w * 0.1
    circle(c, random() * w, h * (0.12 + random() * 0.7), size, random() > 0.4 ? colors.hot : colors.main)
  }
  circle(c, w * 0.7, h * 0.36, h * 0.2, colors.paper)
  circle(c, w * 0.73, h * 0.33, h * 0.15, colors.main)
}

function bands(c, w, h, colors) {
  const palette = [colors.main, colors.hot, colors.paper, colors.deep]
  for (let i = 0; i < 15; i++) {
    c.fillStyle = palette[i % 4]
    c.beginPath()
    const y = (i / 14) * h * 1.2 - h * 0.1
    c.moveTo(0, y)
    for (let x = 0; x <= w; x += 4) {
      c.lineTo(x, y + Math.sin(x / (w * 0.16) + i * 0.42) * h * 0.1 * Math.sin((x / w) * Math.PI))
    }
    c.lineTo(w, h)
    c.lineTo(0, h)
    c.fill()
  }
}

function portrait(c, w, h, colors) {
  const steps = 11
  for (let i = 0; i < steps; i++) {
    const t = 1 - i / steps
    c.fillStyle = [colors.main, colors.deep, colors.hot][i % 3]
    c.save()
    c.translate(w * 0.5, h * 0.52)
    c.rotate(i * 0.19)
    c.beginPath()
    c.ellipse(0, 0, w * 0.46 * t, h * 0.4 * t * (0.7 + 0.3 * Math.sin(i)), 0, 0, Math.PI * 2)
    c.fill()
    c.restore()
  }
}

function orbits(c, w, h, colors, random) {
  c.strokeStyle = colors.main
  for (let i = 1; i < 15; i++) {
    c.lineWidth = i % 4 === 0 ? 2.5 : 1
    c.globalAlpha = 0.35 + random() * 0.65
    c.beginPath()
    c.ellipse(w * 0.36, h * 0.5, i * w * 0.056, i * w * 0.028, -0.32, 0, Math.PI * 2)
    c.stroke()
  }
  c.globalAlpha = 1
  circle(c, w * 0.36, h * 0.5, h * 0.1, colors.hot)
  circle(c, w * 0.74, h * 0.28, h * 0.045, colors.paper)
}
