import { head as settings } from '../config/settings.js'
import { clamp, damp } from '../core/math.js'

/**
 * Convierte la cabeza en un cambio de perspectiva, como si se mirara el espacio
 * a través de una ventana. Nunca mueve el cursor, selecciona ni hace zoom.
 *   x     izquierda (-1) a derecha (1): giro + desplazamiento lateral
 *   y     abajo (-1) a arriba (1): giro + desplazamiento vertical
 *   roll  inclinación de la cabeza (-1 a 1)
 * Lo que se mide de la cara (todo en la imagen espejada, como un espejo):
 *   giro      posición de la nariz respecto de las mejillas y de los ojos
 *   desplaz.  posición de la nariz en la imagen
 *   inclin.   ángulo de la línea entre los ojos
 */
export class HeadTracker {
  constructor() {
    this.enabled = settings.enabled
    this.value = { x: 0, y: 0, roll: 0 } // lo que usa la cámara
    this.filtered = { x: 0, y: 0, roll: 0 } // primera etapa del suavizado
    this.target = { x: 0, y: 0, roll: 0 }
    this.raw = null // lecturas sin procesar, para el diagnóstico
    this.neutral = null
    this.samples = []
    this.lastSeen = -Infinity
    this.detected = false
  }

  /** Vuelve a tomar la posición actual como centro. */
  recenter() {
    this.neutral = null
    this.samples = []
  }

  /** Medidas de la cara en una lectura. */
  #measure(face) {
    const { aspect } = face
    const cheekMid = (face.leftCheek.x + face.rightCheek.x) / 2
    const cheekWidth = Math.abs(face.rightCheek.x - face.leftCheek.x) || 1e-3
    const eyeMidY = (face.leftEye.y + face.rightEye.y) / 2
    const faceHeight = Math.abs(face.chin.y - face.forehead.y) || 1e-3
    return {
      // Imagen espejada: positivo = hacia la derecha de la persona
      yaw: -(face.nose.x - cheekMid) / cheekWidth,
      pitch: (face.nose.y - eyeMidY) / faceHeight,
      x: 1 - face.nose.x,
      y: face.nose.y,
      roll: Math.atan2(face.rightEye.y - face.leftEye.y, (face.rightEye.x - face.leftEye.x) * aspect),
    }
  }

  /** Llega con cada resultado del detector. */
  observe(face, now) {
    if (!face) {
      this.detected = false
      return
    }
    if (now - this.lastSeen > settings.recenterAfter) this.recenter()
    this.lastSeen = now
    this.detected = true
    const m = this.#measure(face)

    if (!this.neutral) {
      this.samples.push({ ...m, t: now })
      if (now - this.samples[0].t >= settings.calibrate) {
        const n = this.samples.length
        this.neutral = {}
        for (const k of ['yaw', 'pitch', 'x', 'y', 'roll']) {
          this.neutral[k] = this.samples.reduce((s, q) => s + q[k], 0) / n
        }
      }
      return
    }

    const dead = (v) => {
      const a = Math.abs(v)
      return a < settings.deadzone ? 0 : Math.sign(v) * ((a - settings.deadzone) / (1 - settings.deadzone))
    }
    const { turn, move, mix } = settings
    const n = this.neutral
    this.raw = {
      yaw: (m.yaw - n.yaw) / turn.yaw,
      pitch: -(m.pitch - n.pitch) / turn.pitch,
      moveX: (m.x - n.x) / move.x,
      moveY: -(m.y - n.y) / move.y,
      roll: -(m.roll - n.roll) / settings.roll,
    }
    const r = this.raw
    this.target = {
      x: clamp(dead(r.yaw * mix.turn + r.moveX * mix.move), -1, 1),
      y: clamp(dead(r.pitch * mix.turn + r.moveY * mix.move), -1, 1),
      roll: clamp(dead(r.roll), -1, 1),
    }
  }

  /** Cada cuadro de la animación. */
  update(dt, now = performance.now()) {
    // Si se pierde la cara, se sostiene la última posición un momento
    const lost = now - this.lastSeen > settings.lostAfter
    const active = this.enabled && !lost && this.neutral
    const goal = active ? this.target : this.enabled && !lost ? this.filtered : { x: 0, y: 0, roll: 0 }
    // Al volver al centro el movimiento es más lento, para que no se note el cambio
    const speed = active ? settings.smoothing : settings.smoothing * 0.4
    for (const k of ['x', 'y', 'roll']) {
      this.filtered[k] = damp(this.filtered[k], goal[k], settings.prefilter, dt)
      this.value[k] = damp(this.value[k], this.filtered[k], speed, dt)
    }
    return this.value
  }

  get calibrating() {
    return this.detected && !this.neutral
  }
}
