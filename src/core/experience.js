import * as THREE from 'three'
import { neutralAccent } from '../config/palette.js'
import { camera as camSettings, gestures as gestureSettings, lab as labSettings, reducedMotion, web as webSettings } from '../config/settings.js'
import { clamp, damp } from './math.js'

const UP = new THREE.Vector3(0, 1, 0)

/**
 * Estado central de la experiencia.
 *   intro     pantalla de inicio
 *   network   exploración de la red
 *   node      dentro de un nodo, con todos sus paneles
 *   panel     leyendo un panel de frente
 *   relation  leyendo una conexión interactiva de la red
 *   lab       laboratorio de experimentación
 * Mouse, teclado y gestos llaman a los mismos métodos: ninguna entrada es obligatoria.
 */
export class Experience {
  constructor({ stage, rig, nodes, connections, web, atmosphere, panels, relationLines, lab, labAccess }) {
    Object.assign(this, { stage, rig, nodes, connections, web, atmosphere, panels, relationLines, lab, labAccess })
    this.byId = new Map(nodes.map((n) => [n.id, n]))
    this.state = {
      mode: 'intro',
      focusId: null,
      hoverId: null,
      nodeId: null,
      panel: -1, // panel seleccionado dentro del nodo
      relationId: null, // conexión interactiva seleccionada
      relationHover: null,
    }
    this.labOpening = null // momento en que empezó la apertura del laboratorio
    this.dismissed = new Map() // id → hasta cuándo queda descartado
    this.screen = new Map() // posición en pantalla de cada nodo, por cuadro
    this.pointer = { x: 0, y: 0, active: false } // puntero en píxeles (mouse o mano)
    this.listeners = new Set()
    this.mood = null
    this.offset = { x: 0, y: 0 }
    this.v = new THREE.Vector3()
    this.resize()
  }

  /* ───────── Suscripción para la interfaz ───────── */

  subscribe(listener) {
    this.listeners.add(listener)
    listener(this.state)
    return () => this.listeners.delete(listener)
  }

  #set(patch) {
    Object.assign(this.state, patch)
    this.#targets()
    for (const listener of this.listeners) listener(this.state)
  }

  /** Avisa a la interfaz de un cambio que no pasa por el estado (por ejemplo, el visor). */
  notify() {
    this.#set({})
  }

  get node() {
    return this.state.nodeId ? this.byId.get(this.state.nodeId) : null
  }

  get approached() {
    return this.rig.want.zoom >= camSettings.approachZoom - 0.08
  }

  /* ───────── Navegación ───────── */

  start() {
    if (this.state.mode !== 'intro') return
    this.rig.want.zoom = Math.max(this.rig.want.zoom, camSettings.startZoom)
    this.rig.want.yaw = 0.12
    this.rig.want.pitch = 0.06
    this.rig.go('network', camSettings.toNetwork)
    this.#set({ mode: 'network' })
  }

  goIntro() {
    if (this.state.mode === 'lab') this.leaveLab()
    if (this.state.mode === 'relation') this.closeRelation()
    if (this.state.mode === 'node' || this.state.mode === 'panel') this.leave()
    this.rig.want.zoom = 0
    this.rig.want.yaw = camSettings.introYaw
    this.rig.want.pitch = camSettings.introPitch
    this.rig.focus = null
    this.rig.go('intro', camSettings.toNetwork)
    this.#set({ mode: 'intro', focusId: null, hoverId: null })
  }

  focus(id, { approach = false } = {}) {
    if (this.state.mode !== 'network' || !this.byId.has(id)) return
    if (approach) this.rig.want.zoom = Math.max(this.rig.want.zoom, camSettings.approachZoom)
    const node = this.byId.get(id)
    this.rig.focus = node.position
    this.rig.focusRadius = node.data.radius
    if (this.state.focusId !== id || this.state.relationId) this.#set({ focusId: id, relationId: null })
  }

  clearFocus() {
    this.rig.focus = null
    this.rig.want.zoom = Math.min(this.rig.want.zoom, camSettings.startZoom)
    this.#set({ focusId: null })
  }

  /** Clic o Enter sobre un nodo: primero acerca, después entra. */
  select(id, { direct = false } = {}) {
    if (this.state.mode === 'intro') this.start()
    if (this.state.focusId === id && (direct || this.approached)) this.enter(id)
    else this.focus(id, { approach: true })
  }

  setHover(id) {
    if (this.state.hoverId !== id) this.#set({ hoverId: id })
  }

  zoom(amount) {
    const { mode } = this.state
    if (mode === 'intro') {
      if (amount > 0) this.start()
      return
    }
    if (mode === 'panel' || mode === 'relation' || mode === 'lab') return
    if (mode === 'node' && this.panels.narrow) return this.rig.pan(-amount * 9)
    if (mode === 'network' && amount > 0 && !this.state.focusId) {
      // Al acercarse sin foco, se toma el nodo más cercano al centro
      const id = this.#nearest(this.stage.width / 2, this.stage.height / 2)
      if (id) this.focus(id)
    }
    this.rig.zoom(amount)
  }

  enter(id = this.state.focusId) {
    const node = this.byId.get(id)
    if (!node || this.state.mode !== 'network') return
    this.networkZoom = this.rig.want.zoom

    // Encuadre interior: la cámara mira al nodo desde la dirección elegida en los datos
    const { yaw, distance, shift } = node.data.view
    const narrow = this.stage.aspect < 0.95
    const tan = this.stage.tanHalfFov
    const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(UP, yaw)
    const right = new THREE.Vector3().crossVectors(forward, UP).normalize()
    const [u, v] = narrow ? [0, 0.48] : shift
    const position = node.home
      .clone()
      .sub(
        forward
          .clone()
          .addScaledVector(right, u * tan * this.stage.aspect)
          .addScaledVector(UP, v * tan)
          .multiplyScalar(distance),
      )
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(position, position.clone().add(forward), UP),
    )
    this.chamberPose = { position, quaternion }

    const limits = this.panels.show(node, this.chamberPose)
    this.rig.chamber = { ...this.chamberPose, ...limits }
    this.rig.want.zoom = 0
    this.rig.now.zoom = 0
    this.rig.resetLook()
    this.rig.go('node', camSettings.toNode, { arc: 0.9, warp: 1 })
    this.atmosphere.openChamber(node, node.index, forward)
    this.#set({ mode: 'node', nodeId: id, focusId: id, panel: -1 })
  }

  leave() {
    const { mode } = this.state
    if (mode !== 'node' && mode !== 'panel') return
    this.panels.hide()
    this.panels.setReading(-1)
    this.atmosphere.closeChamber()
    this.setMood(null)
    this.rig.want.zoom = this.networkZoom ?? camSettings.approachZoom
    this.rig.focus = this.node.position
    this.rig.go('network', camSettings.toNetwork, { arc: -0.5, warp: 0.6 })
    this.#set({ mode: 'network', nodeId: null, panel: -1 })
  }

  /** Visor de imágenes y videos ampliados (ui/mediaViewer.js), si está abierto. */
  get viewer() {
    return this.mediaViewer?.isOpen ? this.mediaViewer : null
  }

  /** Panel vecino según su lugar en el espacio (no según el orden de los datos). */
  #neighbourPanel(dir) {
    const order = this.panels.spatialOrder()
    const at = order.indexOf(this.state.panel)
    if (at < 0) return order[dir > 0 ? 0 : order.length - 1]
    return order[(at + dir + order.length) % order.length]
  }

  /**
   * Siguiente (1) o anterior (-1) según el nivel: gesto de victoria, flechas al
   * leer y botones ← →. Es una ayuda: los paneles se pueden elegir en cualquier orden.
   */
  step(dir) {
    const { mode, panel } = this.state
    if (this.viewer) return this.viewer.step(dir)
    if (mode === 'network') return this.move(dir, 0)
    if (mode === 'node') return this.selectPanel(this.#neighbourPanel(dir))
    if (mode === 'panel') {
      // Si el panel es una galería, primero recorre sus imágenes
      if (this.panels.items[panel]?.element.panelApi?.step?.(dir)) return
      return this.readPanel(this.#neighbourPanel(dir))
    }
  }

  /**
   * Palma abierta: confirma lo que ya está seleccionado.
   * En la red entra al nodo; dentro de un nodo abre el panel. Sin selección no hace nada.
   */
  confirm() {
    const { mode, focusId, panel, relationId } = this.state
    if (this.viewer) return false
    if (mode === 'network' && focusId) {
      this.enter(focusId)
      return true
    }
    if (mode === 'network' && relationId) {
      this.openRelation(relationId)
      return true
    }
    if (mode === 'node' && panel >= 0) {
      this.readPanel(panel)
      return true
    }
    return false
  }

  /** Escape o puño: sale de un nivel por vez. */
  back() {
    const { mode, focusId, relationId } = this.state
    if (this.viewer) this.viewer.close()
    else if (mode === 'lab') this.leaveLab()
    else if (mode === 'relation') this.closeRelation()
    else if (mode === 'panel') this.closePanel()
    else if (mode === 'node') this.leave()
    else if (mode === 'network' && relationId) this.#set({ relationId: null })
    else if (mode === 'network' && focusId) this.clearFocus()
    else if (mode === 'network') this.goIntro()
  }

  /* ───────── Conexiones interactivas ───────── */

  /**
   * Selecciona una conexión (índice, clic o Tab). openIfSelected: un segundo clic
   * la abre; direct: Enter la abre de inmediato. El índice solo selecciona.
   */
  selectRelation(id, { openIfSelected = false, direct = false } = {}) {
    if (this.state.mode !== 'network') return
    if (direct || (openIfSelected && this.state.relationId === id)) return this.openRelation(id)
    this.rig.focus = null
    this.#set({ relationId: id, focusId: null })
  }

  setRelationHover(id) {
    if (this.state.relationHover !== id) this.#set({ relationHover: id })
  }

  openRelation(id = this.state.relationId) {
    if (this.state.mode !== 'network' || !id) return
    if (!this.relationLayer.open(id, this.stage.camera, this.rig.panelPose)) return
    this.rig.go('panel', camSettings.toPanel + 0.4, { arc: 0.3 })
    this.#set({ mode: 'relation', relationId: id })
  }

  closeRelation() {
    if (this.state.mode !== 'relation') return
    this.relationLayer.close()
    this.rig.go('network', camSettings.toPanel + 0.4)
    this.#set({ mode: 'network' })
  }

  /* ───────── Laboratorio ───────── */

  /**
   * Abre el laboratorio: el punto de acceso se ilumina, una onda recorre la red,
   * la cámara viaja hacia el punto y el laboratorio se despliega alrededor.
   */
  openLab() {
    if (this.state.mode !== 'network' || this.labOpening) return
    const center = this.labAccess.position
    this.networkZoom = this.rig.want.zoom
    this.labAccess.targetCharge = 1
    this.web.wave(center)
    // La cámara llega desde donde está, en línea recta hacia el punto
    const dir = this.stage.camera.position.clone().sub(center).normalize()
    dir.y = clamp(dir.y, -0.25, 0.25)
    dir.normalize()
    const position = center.clone().addScaledVector(dir, labSettings.distance)
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, center, UP))
    this.labForward = center.clone().sub(position).normalize()
    this.rig.chamber = { position, quaternion, yawLimit: 0.5, pitchLimit: 0.25, pan: 0, dolly: 0 }
    this.labOpening = { start: performance.now(), travel: false, reveal: false }
    this.rig.focus = null
    this.#set({ mode: 'lab', focusId: null, relationId: null })
  }

  /** Avance de la apertura, cuadro a cuadro. */
  #openingStep() {
    const o = this.labOpening
    if (!o) return
    const t = (performance.now() - o.start) / 1000
    if (!o.travel && t > 0.55) {
      o.travel = true
      this.#targets()
      this.rig.want.zoom = 0
      this.rig.now.zoom = 0
      this.rig.resetLook()
      this.rig.go('node', reducedMotion.matches ? 0.5 : 3, { arc: 0.6, warp: 1.2 })
    }
    if (!o.reveal && t > 1.7) {
      o.reveal = true
      this.lab.targetPresence = 1
      this.atmosphere.openChamber({ home: this.labAccess.position, colors: { main: this.lab.colors[0].getStyle(), hot: this.lab.colors[1].getStyle() } }, 5, this.labForward)
      this.#labColors()
    }
    if (t > 3.8) {
      this.labOpening = null
      this.labAccess.targetCharge = 0
      this.notify()
    }
  }

  get labReady() {
    return this.state.mode === 'lab' && !this.labOpening
  }

  leaveLab() {
    if (this.state.mode !== 'lab') return
    this.labOpening = null
    this.lab.targetPresence = 0
    this.labAccess.targetCharge = 0
    this.atmosphere.closeChamber()
    this.rig.want.zoom = this.networkZoom ?? camSettings.startZoom
    this.rig.go('network', camSettings.toNetwork, { arc: -0.4, warp: 0.6 })
    this.#set({ mode: 'network' })
  }

  #labColors() {
    this.atmosphere.setChamberColors(this.lab.colorTargets[0], this.lab.colorTargets[1])
  }

  /**
   * Acciones del laboratorio: las usan los gestos, el mouse, el teclado y los botones.
   *   pulse (palma) · morph (victoria) · transform (dos victorias)
   *   contract (puño) · palette (pulgar arriba)
   */
  labAction(name) {
    if (!this.labReady || typeof this.lab[name] !== 'function') return
    this.lab[name]()
    if (name === 'palette') this.#labColors()
    this.notify()
  }

  selectPanel(index, { look = true } = {}) {
    const { mode } = this.state
    if (mode !== 'node' && mode !== 'panel') return
    const count = this.panels.items.length
    index = (index + count) % count
    if (mode === 'panel') return this.readPanel(index)
    this.panels.setSelected(index)
    if (look) {
      const { x, pan } = this.panels.items[index].look
      this.rig.want.lookX = x
      if (this.panels.narrow) this.rig.want.pan = Math.min(pan, this.rig.chamber.pan)
    }
    this.#set({ panel: index })
  }

  readPanel(index) {
    const { mode } = this.state
    if ((mode !== 'node' && mode !== 'panel') || !this.panels.items[index]) return
    this.panels.setSelected(index)
    this.panels.setReading(index)
    this.panels.readingPose(index, this.rig.panelPose)
    this.rig.go('panel', camSettings.toPanel)
    this.#set({ mode: 'panel', panel: index })
  }

  closePanel() {
    if (this.state.mode !== 'panel') return
    this.panels.setReading(-1)
    this.rig.go('node', camSettings.toPanel)
    this.#set({ mode: 'node' })
  }

  /** Flechas: se mueve hacia el elemento más cercano en esa dirección de la pantalla. */
  move(dx, dy) {
    const { mode, focusId, panel } = this.state
    if (mode === 'intro') return this.start()
    // En el laboratorio: → cambia la forma, ← cambia el comportamiento
    if (mode === 'lab') return dx > 0 ? this.labAction('morph') : dx < 0 ? this.labAction('transform') : null
    if (mode === 'relation') return
    if (this.viewer) return this.viewer.step(dx || dy)
    if (mode === 'panel') return this.step(dx || dy)
    if (mode === 'node') {
      if (panel < 0) return this.selectPanel(0)
      const points = this.panels.items.map((item, i) => ({ id: i, ...this.#projectPanel(item) }))
      const next = this.#spatial(points, panel, dx, dy)
      return this.selectPanel(next ?? panel + (dx || dy))
    }
    const points = [...this.screen.entries()].map(([id, s]) => ({ id, ...s }))
    if (!focusId) return this.focus(this.#nearest(this.stage.width / 2, this.stage.height / 2))
    const next = this.#spatial(points, focusId, dx, dy)
    if (next) this.focus(next)
  }

  /** Enter: la acción principal según el estado. */
  activate() {
    const { mode, focusId, panel, relationId } = this.state
    if (mode === 'intro') this.start()
    else if (mode === 'lab') this.labAction('pulse')
    else if (mode === 'network') {
      if (relationId) this.openRelation(relationId)
      else if (focusId) this.enter(focusId)
      else this.focus(this.#nearest(this.stage.width / 2, this.stage.height / 2))
    } else if (mode === 'node') this.readPanel(Math.max(panel, 0))
  }

  /** Palma abierta: descarta el nodo enfocado y pasa a otro cercano, sin orden fijo. */
  dismiss() {
    const { mode, focusId } = this.state
    if (mode !== 'network' || !focusId) return false
    const now = performance.now()
    this.dismissed.set(focusId, now + gestureSettings.palm.dismissFor)
    const from = this.screen.get(focusId)
    let best = null
    let bestDistance = Infinity
    for (const [id, s] of this.screen) {
      if (id === focusId || this.#isDismissed(id, now) || !s.visible) continue
      const d = Math.hypot(s.x - from.x, s.y - from.y)
      if (d < bestDistance) [best, bestDistance] = [id, d]
    }
    if (best) this.focus(best)
    else {
      this.dismissed.clear()
      this.clearFocus()
    }
    return true
  }

  setMood(mood) {
    this.mood = mood
    this.#targets()
  }

  /* ───────── Cálculos internos ───────── */

  #isDismissed(id, now = performance.now()) {
    const until = this.dismissed.get(id)
    if (until && until < now) this.dismissed.delete(id)
    return until > now
  }

  isDismissed(id) {
    return this.#isDismissed(id)
  }

  #projectPanel(item) {
    return this.stage.project(item.object.position, this.v)
  }

  #spatial(points, currentId, dx, dy) {
    const current = points.find((p) => p.id === currentId)
    if (!current) return null
    let best = null
    let bestScore = Infinity
    for (const p of points) {
      if (p.id === currentId) continue
      const x = p.x - current.x
      const y = p.y - current.y
      const length = Math.hypot(x, y) || 1
      const along = (x * dx + y * dy) / length
      if (along < 0.3) continue
      const score = length / along
      if (score < bestScore) [best, bestScore] = [p.id, score]
    }
    return best
  }

  #nearest(x, y) {
    let best = null
    let bestDistance = Infinity
    for (const [id, s] of this.screen) {
      if (!s.visible) continue
      const d = Math.hypot(s.x - x, s.y - y)
      if (d < bestDistance) [best, bestDistance] = [id, d]
    }
    return best
  }

  /** Nodo bajo un punto de la pantalla. `extra` agranda el área (útil para la mano). */
  pick(x, y, extra = 0, { skipDismissed = false } = {}) {
    let best = null
    let bestDepth = Infinity
    for (const [id, s] of this.screen) {
      if (!s.visible || (skipDismissed && this.#isDismissed(id))) continue
      if (Math.hypot(s.x - x, s.y - y) < s.r * 1.25 + extra && s.depth < bestDepth) {
        ;[best, bestDepth] = [id, s.depth]
      }
    }
    return best
  }

  /** Valores hacia los que tiende cada nodo, el ambiente y la interfaz. */
  #targets() {
    const { mode, focusId, hoverId, nodeId, relationId } = this.state
    const inside = mode === 'node' || mode === 'panel'
    const relation = relationId && this.relationLines.items.find((i) => i.relation.id === relationId)?.relation
    const lab = mode === 'lab'
    // Al abrir el laboratorio, la red se energiza un instante antes de desvanecerse
    const labWave = lab && this.labOpening && !this.labOpening.travel
    for (const node of this.nodes) {
      const t = node.target
      if (lab) {
        t.presence = labWave ? 1 : 0
        t.energy = labWave ? 1.2 : 0
        t.scale = 1
        t.ring = 0
      } else if (inside) {
        const current = node.id === nodeId
        // El nodo queda de fondo: se atenúa más al leer y en pantallas angostas
        const reading = mode === 'panel' || this.stage.aspect < 0.95
        t.presence = current ? (reading ? 0.42 : 0.72) : 0
        t.energy = current ? 0.3 + (this.mood?.energy ?? 0) : 0
        t.scale = current ? 1.05 : 1
        t.ring = 0
      } else {
        const focused = node.id === focusId
        // Los dos nodos de la conexión seleccionada se encienden
        const related = relation && (node.id === relation.from || node.id === relation.to)
        t.presence = this.#isDismissed(node.id) ? 0.4 : focusId && !focused ? 0.78 : 1
        t.energy = focused ? 1 : related ? 0.7 : node.id === hoverId ? 0.55 : mode === 'intro' ? 0.15 : 0.1
        t.scale = focused ? 1.08 : 1
        t.ring = mode === 'network' && focused ? 1 : 0
      }
    }

    const active = this.byId.get(nodeId ?? focusId)
    if (lab) {
      this.atmosphere.setTint(this.lab.space, labWave ? 0.3 : 1)
      this.atmosphere.energy = 0.9
      document.documentElement.style.setProperty('--accent', `#${this.lab.colorTargets[0].getHexString()}`)
      return
    }
    if (inside) {
      const color = this.mood ? new THREE.Color(this.mood.color).multiplyScalar(0.32) : active.colors.space
      this.atmosphere.setTint(color, 1)
      this.atmosphere.setChamberColor(this.mood?.color ?? active.colors.main)
      this.atmosphere.energy = 0.4 + (this.mood?.energy ?? 0)
    } else {
      this.atmosphere.setTint(active?.colors.space, active && mode === 'network' ? 0.4 : 0)
      this.atmosphere.energy = 0.4
    }
    const accent = this.mood?.color ?? (active && mode !== 'intro' ? active.colors.main : neutralAccent)
    document.documentElement.style.setProperty('--accent', accent)
  }

  resize() {
    const { aspect } = this.stage
    // En pantallas verticales la cámara se aleja para que entre toda la red
    this.rig.fit = aspect < 1.25 ? Math.min(2.7, (1.25 / aspect) ** 0.9) : 1
    this.offsetTarget = () =>
      this.state.mode !== 'intro' ? { x: 0, y: 0 } : aspect > 1.05 ? { x: 0.18, y: 0 } : { x: 0, y: 0.19 }
    const { mode, panel } = this.state
    if (mode === 'node' || mode === 'panel') {
      Object.assign(this.rig.chamber, this.panels.layout())
      if (mode === 'panel') this.panels.readingPose(panel, this.rig.panelPose)
    }
  }

  /* ───────── Cuadro a cuadro ───────── */

  update(dt, time) {
    const { mode } = this.state
    const motion = reducedMotion.matches ? 0.2 : 1

    // Posición de cada nodo en pantalla y cercanía del puntero
    for (const node of this.nodes) {
      const s = this.stage.project(node.position, this.v)
      const r = node.data.radius * 1.2 * s.scale
      const visible = s.depth > 0.5 && s.x > -r && s.x < this.stage.width + r && s.y > -r && s.y < this.stage.height + r
      this.screen.set(node.id, { x: s.x, y: s.y, r, depth: s.depth, visible })
      if (mode === 'network' && this.pointer.active && node.id !== this.state.focusId && visible) {
        const near = 1 - clamp(Math.hypot(s.x - this.pointer.x, s.y - this.pointer.y) / (r * 3.2))
        const base = node.id === this.state.hoverId ? 0.55 : 0.1
        node.target.energy = Math.max(base, near * 0.45)
      }
    }
    // Vencimiento de los nodos descartados
    if (this.dismissed.size) {
      const before = this.dismissed.size
      for (const id of this.dismissed.keys()) this.#isDismissed(id)
      if (this.dismissed.size !== before) this.#targets()
    }

    const goal = this.offsetTarget()
    this.offset.x = damp(this.offset.x, goal.x, 1.7, dt)
    this.offset.y = damp(this.offset.y, goal.y, 1.7, dt)
    this.stage.offset = this.offset

    this.#openingStep()
    this.rig.update(dt)
    for (const node of this.nodes) node.update(dt, time)
    // En el laboratorio la red se oculta (salvo durante la onda de energía)
    const labHidden = mode === 'lab' && !(this.labOpening && !this.labOpening.travel)
    const inside = mode === 'node' || mode === 'panel' || labHidden
    this.relationLines.update(dt, {
      selectedId: this.state.relationId,
      hoverId: this.state.relationHover,
      presence: mode === 'network' || mode === 'relation' ? 1 : 0,
      aspect: this.stage.aspect,
      height: this.stage.height,
      motion,
    })
    this.labAccess.update(dt, this.stage, mode)
    this.lab.update(dt, this.stage.camera, this.stage)
    this.connections.update(dt, {
      focusId: this.state.focusId,
      presence: inside ? 0 : 1,
      aspect: this.stage.aspect,
      height: this.stage.height,
      motion,
    })
    this.web.update(dt, {
      focusIndex: this.state.focusId ? this.byId.get(this.state.focusId).index : -1,
      // En el inicio la trama se atenúa para no competir con la presentación
      presence: inside ? 0 : mode === 'intro' ? webSettings.intro : 1,
      aspect: this.stage.aspect,
      height: this.stage.height,
      pixels: this.stage.sharedUniforms.uPixels.value,
      motion,
    })
    this.atmosphere.update(dt, this.stage.camera, motion)
    this.panels.update(dt, time)
    this.stage.render(dt, this.rig.warp)
  }
}
