import * as THREE from 'three'
import { CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js'
import { reducedMotion } from '../config/settings.js'
import { clamp, easeInOut } from '../core/math.js'
import { buildPanel } from './panelContent.js'

const REF_DEPTH = 7
const SAFE = { top: 92, bottom: 96, side: 28 }

/*
 * DISTRIBUCIÓN ESPACIAL LIBRE (paneles sin "at")
 * Los paneles rodean el nodo a ambos lados, en dos alturas y a distintas
 * profundidades. Los más cercanos al centro se ven al entrar; los de los
 * costados se descubren girando la vista (mouse, flechas o cabeza).
 * El orden de los datos no impone un recorrido: cada panel tiene su lugar.
 */
const SCATTER = {
  center: 0.2, // espacio libre a cada lado del nodo (radianes)
  gap: 0.12, // separación mínima entre columnas
  rows: [0.4, -0.38], // alturas (-1 a 1) de la fila superior e inferior
  stagger: 0.08, // cada columna sube o baja un poco para romper la grilla
  depth: [8, 9, 9.8], // profundidad de las columnas (de adentro hacia afuera)
  rowGap: 0.05, // espacio libre a cada lado del horizonte (radianes): separa la fila de arriba y la de abajo
  turn: 0.85, // cuánto mira cada panel hacia la cámara (1 = de frente)
  tilt: 0.07, // giro propio de cada panel, para que no queden todos paralelos
}

/**
 * Lugares en el orden en que se ocupan: primero los cuatro que rodean al nodo
 * (izquierda arriba, derecha abajo, derecha arriba, izquierda abajo) y después
 * las columnas exteriores, alternando lados.
 */
function scatterSlots(count) {
  const slots = []
  for (let column = 0; slots.length < count; column++) {
    const pattern = [
      [-1, 0],
      [1, 1],
      [1, 0],
      [-1, 1],
    ]
    for (const [side, row] of column % 2 ? pattern.map(([s, r]) => [-s, r]) : pattern) {
      slots.push({ side, row, column })
      if (slots.length === count) break
    }
  }
  return slots
}

// Variación determinística (siempre la misma composición para el mismo panel)
const wobble = (i, k) => Math.sin(i * 12.9898 + k * 78.233) * 0.5

/** Ubica los paneles HTML en el espacio y los anima al entrar y salir de un nodo. */
export class PanelField {
  constructor(stage, measure, handlers) {
    this.stage = stage
    this.measure = measure // contenedor oculto para medir antes de ubicar
    this.handlers = handlers // { onSelect(index), onFocus(index), onMood(mood) }
    this.cache = new Map()
    this.items = []
    this.open = false
    this.time = 0
    this.reading = -1
    this.origin = new THREE.Vector3()
    this.q = new THREE.Quaternion()
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ')
  }

  #create(node) {
    return node.data.panels.map((panel, index) => {
      const element = buildPanel(panel, {
        colors: node.colors,
        onMood: this.handlers.onMood,
        openViewer: (items, at) => this.handlers.onViewer(items, at, node),
      })
      element.addEventListener('click', (event) => {
        // Los controles internos actúan sin cambiar el encuadre
        if (event.target.closest('button, input, a')) return
        this.handlers.onSelect(index)
      })
      element.addEventListener('focusin', () => this.handlers.onFocus(index))
      const object = new CSS3DObject(element)
      object.visible = false
      this.stage.panelScene.add(object)
      return {
        panel,
        element,
        object,
        position: new THREE.Vector3(),
        quaternion: new THREE.Quaternion(),
        fade: 0,
        look: { x: 0, pan: 0 },
      }
    })
  }

  /** Muestra los paneles de un nodo. Devuelve los límites de exploración. */
  show(node, chamberPose) {
    this.#hideNow()
    if (!this.cache.has(node.id)) this.cache.set(node.id, this.#create(node))
    this.items = this.cache.get(node.id)
    this.chamberPose = chamberPose
    this.origin.copy(node.home)
    this.open = true
    this.time = 0
    this.reading = -1
    for (const item of this.items) {
      item.fade = 0
      item.element.inert = false
      item.element.classList.remove('is-reading', 'is-faint', 'is-selected')
      // Se mide antes de que CSS3D lo acomode en el espacio
      if (!item.element.isConnected) this.measure.append(item.element)
      item.element.style.display = ''
    }
    return this.layout()
  }

  hide() {
    this.open = false
    this.reading = -1
    for (const item of this.items) {
      item.element.inert = true
      item.element.querySelectorAll('video').forEach((v) => v.pause())
    }
  }

  #hideNow() {
    for (const item of this.items) {
      item.object.visible = false
      item.element.style.display = 'none'
    }
  }

  layout() {
    const { width: W, height: H, aspect, tanHalfFov: tan } = this.stage
    const narrow = W < 760 || aspect < 0.95
    this.narrow = narrow
    this.k = narrow ? 0.94 : clamp(Math.min(W / 1600, H / 900), 0.62, 1.3) * 0.84
    // Unidades de la escena por cada píxel de CSS
    const unit = (this.k * 2 * REF_DEPTH * tan) / H
    this.unit = unit
    const { position: eye, quaternion } = this.chamberPose

    for (const { element, panel } of this.items) {
      element.style.width = `${Math.min(panel.width ?? 400, W - (narrow ? 52 : 120))}px`
      element.style.setProperty('--max-height', `${Math.max(H - SAFE.top - SAFE.bottom, 260)}px`)
    }

    let maxYaw = 0.2
    let cursor = 0
    const halfFovX = Math.atan(tan * aspect)
    // Alturas en ángulos reales (valen aunque la cámara gire hacia un costado):
    // hasta dónde puede subir o bajar un panel sin tapar los controles
    const elevTop = Math.atan(tan * (1 - (2 * SAFE.top) / H))
    const elevBottom = Math.atan(tan * (1 - (2 * SAFE.bottom) / H))
    const rowRoom = Math.min(elevTop, elevBottom) - SCATTER.rowGap // alto angular de cada fila

    // Primera pasada: lugar, profundidad y ancho angular de cada panel disperso
    const scattered = this.items.filter((i) => !i.panel.at)
    const slots = scatterSlots(scattered.length)
    const columns = new Map()
    scattered.forEach((item, n) => {
      const slot = slots[n]
      const index = this.items.indexOf(item)
      const w = item.element.offsetWidth
      const h = item.element.offsetHeight
      let depth = item.panel.depth ?? SCATTER.depth[Math.min(slot.column, SCATTER.depth.length - 1)] + wobble(index, 1) * 0.5
      // Si no entra en su fila, se aleja hasta entrar (conserva su tamaño real)
      const fit = (h * unit) / 2 / Math.tan(rowRoom / 2)
      depth = Math.max(depth, fit)
      const half = Math.atan((w * unit) / 2 / depth)
      item.slot = { ...slot, depth, half, index }
      const key = `${slot.side}:${slot.column}`
      columns.set(key, Math.max(columns.get(key) ?? 0, half))
    })
    // Ángulo de cada columna: la primera, dentro de la vista y sin tapar el nodo;
    // las siguientes, a continuación y sin chocar
    const columnAngle = new Map()
    for (const side of [-1, 1]) {
      let angle = 0
      let previous = 0
      for (let c = 0; columns.has(`${side}:${c}`); c++) {
        const half = columns.get(`${side}:${c}`)
        angle = c === 0
          ? Math.max(SCATTER.center + half, halfFovX - half - 0.05)
          : angle + previous + half + SCATTER.gap
        previous = half
        columnAngle.set(`${side}:${c}`, angle)
      }
    }
    this.items.forEach((item, index) => {
      const { element, panel, object } = item
      const w = element.offsetWidth
      const h = element.offsetHeight
      let x, y, depth, yaw, pitch

      if (narrow) {
        // Columna que se recorre en vertical
        depth = REF_DEPTH
        const top = (1 - (2 * SAFE.top) / H) * tan * depth
        x = (index % 2 ? 1 : -1) * Math.max(0, (W - w * this.k) / 2 - 14) * (unit / this.k) * 0.5
        y = top - cursor - (h * unit) / 2
        cursor += h * unit + 46 * unit
        yaw = (index % 2 ? -1 : 1) * 0.06
        pitch = 0
        item.look = { x: 0, pan: Math.max(0, cursor - h * unit - 46 * unit) }
        item.angle = 0
        item.v = -index
      } else if (!panel.at) {
        // Lugar propio alrededor del nodo
        const S = SCATTER
        const slot = item.slot
        depth = slot.depth
        const half = slot.half
        const angle = slot.side * (columnAngle.get(`${slot.side}:${slot.column}`) + wobble(index, 2) * 0.03)
        // Elevación en ángulos reales: la fila de arriba queda siempre por encima del
        // horizonte y la de abajo por debajo, con S.rowGap de aire a cada lado
        const halfV = Math.atan((h * unit) / 2 / depth)
        let elev = Math.atan((S.rows[slot.row] + (slot.column % 2 ? -1 : 1) * S.stagger * slot.side) * tan)
        if (slot.row === 0) elev = Math.max(halfV + S.rowGap, Math.min(elev, elevTop - halfV))
        else elev = Math.min(-(halfV + S.rowGap), Math.max(elev, -(elevBottom - halfV)))
        const v = Math.tan(elev) / tan
        const forward = Math.cos(angle) * Math.cos(elev) * depth
        x = Math.sin(angle) * Math.cos(elev) * depth
        y = Math.sin(elev) * depth
        yaw = -angle * S.turn + wobble(index, 3) * S.tilt * 2
        pitch = elev * 0.45
        // Para ver un panel que no entra en pantalla, la cámara gira lo justo
        const edge = halfFovX - half - 0.06
        const look = Math.abs(angle) > edge ? angle - Math.sign(angle) * Math.max(edge, 0) : 0
        item.look = { x: look, pan: 0 }
        item.angle = angle
        item.v = v
        maxYaw = Math.max(maxYaw, Math.abs(look) + 0.2)
        item.position.set(x, y, -forward).applyQuaternion(quaternion).add(eye)
        item.quaternion
          .copy(quaternion)
          .multiply(this.q.setFromEuler(this.euler.set(pitch, yaw, wobble(index, 4) * 0.04)))
        object.scale.setScalar(unit)
        return
      } else {
        depth = panel.depth ?? REF_DEPTH
        let [u, v] = panel.at
        // Los paneles que arrancan en pantalla no se superponen con los controles
        const size = (this.k * REF_DEPTH) / depth
        const halfW = (w * size) / W
        const halfH = (h * size) / H
        const top = 1 - (2 * SAFE.top) / H - halfH
        const bottom = -1 + (2 * SAFE.bottom) / H + halfH
        v = top > bottom ? clamp(v, bottom, top) : (top + bottom) / 2
        if (Math.abs(u) <= 1) {
          const side = Math.max(0, 1 - (2 * SAFE.side) / W - halfW)
          u = clamp(u, -side, side)
        }
        x = u * tan * aspect * depth
        y = v * tan * depth
        const angle = Math.atan2(x, depth)
        yaw = -angle * 0.62 + (panel.turn ?? 0)
        pitch = Math.atan2(y, depth) * 0.5
        const outside = Math.abs(u) > 1
        item.look = { x: outside ? angle * 0.8 : 0, pan: 0 }
        if (outside) maxYaw = Math.max(maxYaw, Math.abs(angle))
      }

      item.position.set(x, y, -depth).applyQuaternion(quaternion).add(eye)
      item.quaternion.copy(quaternion).multiply(this.q.setFromEuler(this.euler.set(pitch, yaw, 0)))
      object.scale.setScalar(unit)
    })

    const visible = 2 * tan * REF_DEPTH * (1 - (SAFE.top + SAFE.bottom) / H)
    return {
      yawLimit: Math.min(maxYaw, 2.4),
      pitchLimit: 0.16,
      pan: narrow ? Math.max(0, cursor - visible) : 0,
      dolly: narrow ? 0 : 2.4,
    }
  }

  /** Encuadre frontal para leer un panel, a escala 1:1 si entra en pantalla. */
  readingPose(index, out) {
    const { element, position, quaternion } = this.items[index]
    const { width: W, height: H } = this.stage
    const available = H - SAFE.top - SAFE.bottom
    // Alto real del contenido completo (sin el límite que se usa en el espacio)
    const body = element.querySelector('.panel-body')
    const full = body.scrollHeight + (element.offsetHeight - body.clientHeight)
    // Se reduce lo necesario para leerlo entero, pero nunca por debajo del 72 %
    const zoom = Math.max(0.72, Math.min(1.25, (W - 40) / element.offsetWidth, available / full))
    element.style.setProperty('--reading-max', `${Math.floor(available / zoom)}px`)
    out.quaternion.copy(quaternion)
    out.position
      .set(0, 0, (this.k * REF_DEPTH) / zoom)
      .applyQuaternion(quaternion)
      .add(position)
  }

  setReading(index) {
    this.reading = index
    this.items.forEach((item, i) => {
      item.element.classList.toggle('is-reading', i === index)
      item.element.classList.toggle('is-faint', index >= 0 && i !== index)
      item.element.inert = index >= 0 && i !== index
      if (i !== index) item.element.querySelectorAll('video').forEach((v) => v.pause())
      if (index < 0) item.element.querySelector('.panel-body').scrollTop = 0
    })
  }

  /**
   * Orden de lectura en el espacio (izquierda → derecha, arriba → abajo).
   * Lo usa el gesto de victoria para pasar al panel vecino, sin imponer
   * el orden de los datos.
   */
  spatialOrder() {
    return this.items
      .map((item, i) => ({ i, a: item.angle ?? 0, v: item.v ?? 0 }))
      .sort((p, q) => (Math.abs(p.a - q.a) > 0.2 ? p.a - q.a : q.v - p.v))
      .map((p) => p.i)
  }

  setSelected(index) {
    this.items.forEach((item, i) => item.element.classList.toggle('is-selected', i === index))
  }

  update(dt, time) {
    this.time += dt
    const still = reducedMotion.matches
    this.items.forEach((item, i) => {
      const { object, element } = item
      // Entran de a uno, desde el nodo hacia su lugar
      const start = still ? 0.2 : 1.25 + i * 0.16
      if (this.open) item.fade = clamp((this.time - start) / (still ? 0.3 : 1.35))
      else item.fade = Math.max(0, item.fade - dt * 2.8)

      object.visible = item.fade > 0.001
      if (!object.visible) return
      const k = still ? 1 : this.open ? easeInOut(item.fade) : 1
      object.position.lerpVectors(this.origin, item.position, 0.35 + 0.65 * k)
      if (!still && this.reading < 0) {
        object.position.y += Math.sin(time * 0.5 + i * 1.9) * 0.035 * k
      }
      object.quaternion.copy(item.quaternion)
      element.style.opacity = String(Math.min(1, item.fade * 1.4))
      element.style.pointerEvents =
        this.open && item.fade > 0.6 && !element.classList.contains('is-faint') ? 'auto' : 'none'
    })
  }
}
