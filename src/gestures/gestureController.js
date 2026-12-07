import { gestures as settings } from '../config/settings.js'
import { clamp, damp, lerp } from '../core/math.js'
import { createGestureDialog, createHandCursor, createToast } from '../ui/gestureUi.js'
import { VisionTracker } from './visionTracker.js'
import { HeadTracker } from './headTracker.js'
import { measureHand } from './handFeatures.js'
import { GestureEngine } from './gestureEngine.js'

// Elementos que se pueden elegir con el índice (los marcados con data-no-dwell, no)
const TARGETS = 'button:not([disabled]), input[type="range"], .panel, a[href], [data-dwell]'

const poseNames = {
  none: 'sin manos',
  hand: 'mano detectada',
  point: 'índice',
  fist: 'puño',
  palm: 'palma abierta',
  bothPalms: 'dos palmas',
  victory: 'victoria',
  bothVictory: 'dos victorias',
  thumbUp: 'pulgar arriba',
}

/**
 * Une el detector con la experiencia y decide qué hace cada gesto según el nivel:
 *   índice      selecciona (nodo, panel o control) manteniéndolo 0,9 s
 *   una palma   confirma lo seleccionado: entra al nodo o abre el panel
 *   dos palmas  ingresa a la red desde el inicio
 *   victoria    siguiente contenido
 *   puño        vuelve un nivel
 */
export class GestureController {
  constructor(experience, root) {
    this.experience = experience
    this.engine = new GestureEngine(settings)
    this.cursor = createHandCursor(root)
    this.toast = createToast(root)
    this.dialog = createGestureDialog(root, { onAccept: () => this.start() })
    this.tracker = new VisionTracker({
      onResult: (data) => this.#onResult(data),
      onStatus: (status, detail) => this.#onStatus(status, detail),
    })
    this.head = new HeadTracker()
    this.onStatus = () => {}
    this.onHead = () => {} // (cámara encendida, cabeza activa)
    this.output = null
    this.events = []
    this.eventLog = []
    this.allow = null
    this.pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2, ready: false, speed: 0 }
    this.dwell = { key: null, element: null, node: null, time: 0, lastSeen: 0, latched: null, progress: 0 }
    this.hovered = new Set()
    // Segundo cursor: el índice de la otra mano (cursor, puntero y permanencia propios)
    this.cursor2 = createHandCursor(root)
    this.second = {
      key: null,
      pointer: { x: 0, y: 0, ready: false, speed: 0 },
      dwell: { key: null, element: null, node: null, time: 0, lastSeen: 0, latched: null, progress: 0, fired: false },
    }
    this.last = null // último resultado crudo, para el diagnóstico
    this.hold = false // true mientras se ve la portada de bienvenida
  }

  get running() {
    return this.tracker.running
  }

  /** Botón «Gestos»: abre la explicación o apaga la cámara. */
  toggle() {
    if (this.tracker.running) this.stop()
    else this.dialog.open()
  }

  /** Interruptor «Cabeza»: la perspectiva sigue al rostro o queda fija. */
  toggleHead() {
    this.head.enabled = !this.head.enabled
    if (this.head.enabled) this.head.recenter()
    this.onHead(this.tracker.running, this.head.enabled)
  }

  start() {
    this.dialog.setStatus('Pidiendo permiso para la cámara…', true)
    this.tracker.start()
  }

  stop() {
    this.tracker.stop()
    this.engine.reset()
    this.output = null
    this.#setHover(null)
    this.#resetDwell()
    this.#resetDwell(this.second.dwell)
    this.second.key = null
    this.second.pointer.ready = false
    this.primaryKey = null
    this.cursor.set({ visible: false })
    this.cursor2.set({ visible: false })
    this.head.observe(null)
    this.onStatus(false, 'Gestos')
    this.onHead(false, this.head.enabled)
  }

  #onStatus(status, detail) {
    if (status === 'loading') {
      this.dialog.setStatus(detail, true)
      this.onStatus(false, 'Cargando…')
    } else if (status === 'running') {
      this.dialog.close()
      this.head.recenter()
      this.onStatus(true, 'Gestos · sin manos')
      this.onHead(true, this.head.enabled)
    } else if (status === 'error') {
      if (!this.dialog.isOpen) this.dialog.open()
      this.dialog.setStatus(detail, false)
      this.onStatus(false, 'Gestos')
      this.onHead(false, this.head.enabled)
    }
  }

  /** Llega a la velocidad del detector (entre 10 y 25 por segundo según el motor). */
  #onResult(data) {
    if (!this.tracker.running) return
    const { hands, face, width, height, time } = data
    const aspect = width / height
    this.last = data
    this.face = face ? { ...face, aspect, time } : null
    this.head.observe(this.face, performance.now())
    this.#process(hands.map((hand) => measureHand(hand, aspect)), time)
  }

  /** Qué gestos valen en cada nivel. */
  #allowed() {
    const xp = this.experience
    const { mode } = xp.state
    // Portada de bienvenida: ningún gesto actúa sobre la experiencia (la portada lee
    // las poses por su cuenta); un gesto que siga hecho al salir tiene que soltarse primero
    if (this.hold) return {}
    // Mientras se abre el laboratorio no se acepta ningún gesto
    if (mode === 'lab' && !xp.labReady) return { cursor: true }
    if (mode === 'lab') {
      // En el laboratorio todos los gestos transforman el patrón (y el puño sostenido sale)
      return { cursor: true, confirm: true, next: true, prev: true, back: true, exit: true, lab: true }
    }
    const intro = mode === 'intro'
    const reading = mode === 'relation'
    return {
      cursor: true,
      enter: intro, // dos palmas: solo para pasar del inicio a la red
      confirm: !intro && !reading && !xp.viewer && (mode === 'network' || mode === 'node'),
      next: !intro && !reading,
      prev: !intro && !reading,
      back: !intro,
      lab: mode === 'network', // pulgar arriba: el laboratorio se abre desde la red
    }
  }

  #process(measured, time) {
    this.allow = this.#allowed()
    const out = this.engine.process(measured, time, this.allow)
    this.events.push(...out.events)
    // Registro breve para el modo de diagnóstico
    for (const e of out.events) this.eventLog.unshift(`${new Date().toLocaleTimeString()} ${e}`)
    this.eventLog.length = Math.min(this.eventLog.length, 5)
    if (out.pose !== this.output?.pose || out.hands !== this.output?.hands) {
      this.onStatus(true, `Gestos · ${poseNames[out.hands ? out.pose : 'none'] ?? out.pose}`)
    }
    this.output = out
  }

  /** Cada cuadro de la animación: mueve el cursor y aplica las acciones pendientes. */
  update(dt) {
    // La cabeza solo cambia la perspectiva; sin rostro vuelve sola al centro
    this.experience.rig.head = this.head.update(dt)
    const out = this.output
    if (!this.tracker.running || !out) return
    const xp = this.experience
    const { mode } = xp.state

    // Cada cursor queda ligado a su mano: si la mano principal pasa a ser la que
    // tenía el segundo cursor, se intercambian (así ningún cursor salta de una mano a otra)
    if (out.cursorKey && out.cursorKey !== this.primaryKey) {
      const sec = this.second
      if (out.cursorKey === sec.key) {
        ;[this.pointer, sec.pointer] = [sec.pointer, this.pointer]
        ;[this.dwell, sec.dwell] = [sec.dwell, this.dwell]
        ;[this.cursor, this.cursor2] = [this.cursor2, this.cursor]
        sec.key = this.primaryKey
      }
      this.primaryKey = out.cursorKey
    }

    // Cursor: suave con movimientos lentos (quita el temblor), directo con los rápidos
    if (out.pointer) this.#follow(this.pointer, out.pointer, dt)
    const visible = out.hands > 0 && this.pointer.ready
    const { x, y } = this.pointer
    if (visible && out.pointing) {
      xp.pointer.x = x
      xp.pointer.y = y
      xp.pointer.active = true
    }

    // Segundo cursor: el índice de la otra mano, que sigue solo a su propia mano
    const sec = this.second
    const other = out.cursors?.find((c) => c.key !== out.cursorKey) ?? null
    if (other?.key !== sec.key) {
      // Otra mano (o ninguna): el cursor arranca de cero donde está esa mano
      sec.key = other?.key ?? null
      sec.pointer.ready = false
      this.#resetDwell(sec.dwell)
    }
    if (other) this.#follow(sec.pointer, other, dt)
    const secVisible = !!other && out.hands > 0 && sec.pointer.ready

    // En el laboratorio el índice dibuja: las partículas siguen a la mano (a cada mano)
    if (mode === 'lab') {
      xp.lab.setPointer(x, y, visible && out.pointing)
      xp.lab.setPointer(sec.pointer.x, sec.pointer.y, secVisible, 1)
    }

    // Índice: solo selecciona (en el inicio no hay nada que elegir; en el laboratorio,
    // solo los controles del reproductor, si está abierto)
    const resolve = (px, py) => (mode === 'lab' ? this.#playerTarget(px, py) : this.#resolveTarget(px, py, mode))
    const pointing = visible && out.pointing && mode !== 'intro'
    const target = !pointing ? null : resolve(x, y)
    const target2 = !secVisible || mode === 'intro' ? null : resolve(sec.pointer.x, sec.pointer.y)
    this.#setHover([target?.element, target2?.element])
    if (mode === 'network') xp.setHover(target?.node ?? target2?.node ?? null)
    // Una sola selección a la vez: si los dos señalan lo mismo, cuenta solo el principal;
    // ninguno elige lo que el otro acaba de elegir; el que elige primero gana y el otro
    // tiene que salir y volver a entrar para elegir algo después
    const same = target2 && target && target2.key === target.key
    const dwell = this.#updateDwell(target, dt, { d: this.dwell, pointer: this.pointer, pointing: out.pointing, blocked: sec.dwell.selected })
    if (this.dwell.fired) this.#yield(sec.dwell)
    const dwell2 = this.#updateDwell(same ? null : target2, dt, { d: sec.dwell, pointer: sec.pointer, pointing: secVisible, blocked: this.dwell.selected })
    if (sec.dwell.fired) this.#yield(this.dwell)

    // Las mismas señales cambian de función según el contexto
    const LAB = { confirm: 'pulse', next: 'morph', prev: 'transform', back: 'contract', lab: 'palette' }
    for (const event of this.events) {
      if (mode === 'lab') {
        if (event === 'exit') xp.leaveLab()
        else if (LAB[event]) xp.labAction(LAB[event])
        continue
      }
      if (event === 'enter') xp.start()
      else if (event === 'confirm') {
        if (!xp.confirm()) this.toast.show('Primero elegí un nodo, una conexión o un panel con el índice.', 2500)
      } else if (event === 'next') xp.step(1)
      else if (event === 'prev') xp.step(-1)
      else if (event === 'back') xp.back()
      else if (event === 'lab') xp.openLab()
    }
    this.events.length = 0

    // Avance visible: el gesto que se está manteniendo o la permanencia del índice
    const p = out.progress
    // En el laboratorio el anillo del puño muestra el avance hacia la salida
    const fist = mode === 'lab' ? Math.max(p.fistLong, p.fist) : p.fist
    const hold = Math.max(p.palm, p.bothPalms, p.victory, p.bothVictory, p.thumbUp, fist)
    const kind = fist > 0 ? 'fist' : p.bothPalms > 0 || p.palm > 0 ? 'palm' : p.victory > 0 || p.bothVictory > 0 ? 'victory' : p.thumbUp > 0 ? 'thumb' : !out.pointing ? 'idle' : target ? 'target' : 'free'
    for (const node of xp.nodes) node.progress = 0
    if (mode === 'network' && xp.state.focusId && p.palm > 0) xp.byId.get(xp.state.focusId).progress = p.palm
    this.cursor.set({ x, y, visible, steady: out.pointing ? 0.6 : 0, progress: hold > 0 ? hold : dwell, kind })
    this.cursor2.set({ x: sec.pointer.x, y: sec.pointer.y, visible: secVisible, steady: 0.6, progress: dwell2, kind: target2 && !same ? 'target' : 'free' })
  }

  /** Suavizado del cursor: suave con movimientos lentos, directo con los rápidos. */
  #follow(pointer, to, dt) {
    const tx = to.x * window.innerWidth
    const ty = to.y * window.innerHeight
    if (!pointer.ready) Object.assign(pointer, { x: tx, y: ty, ready: true })
    const gap = Math.hypot(tx - pointer.x, ty - pointer.y)
    const [slow, fast] = settings.pointer.smoothing
    const px = pointer.x
    const py = pointer.y
    pointer.x = damp(pointer.x, tx, lerp(slow, fast, clamp(gap / 140)), dt)
    pointer.y = damp(pointer.y, ty, lerp(slow, fast, clamp(gap / 140)), dt)
    const moved = Math.hypot(pointer.x - px, pointer.y - py) / Math.max(dt, 1e-3)
    pointer.speed = damp(pointer.speed, moved, 8, dt)
  }

  /** El otro cursor acaba de elegir: este pierde su avance y debe salir y volver a entrar. */
  #yield(d) {
    d.time = 0
    d.progress = 0
    if (d.key) d.latched = d.key
  }

  /** Qué hay bajo el cursor: un elemento de la interfaz o, en la red, un nodo. */
  #resolveTarget(x, y, mode) {
    const element = this.#elementAt(x, y)
    if (element) {
      const label = element.closest('.label')
      const node = label ? this.experience.nodes[[...label.parentNode.children].indexOf(label)]?.id : null
      return { key: node ? `node:${node}` : element, element, node }
    }
    if (mode === 'network') {
      const extra = Math.min(window.innerWidth, window.innerHeight) * settings.pointer.nodeMagnet
      const node = this.experience.pick(x, y, extra)
      if (node) return { key: `node:${node}`, element: null, node }
    }
    return null
  }

  /** En el laboratorio: anterior / siguiente de la tarjeta de música. */
  #playerTarget(x, y) {
    const element = this.#elementAt(x, y)
    return element?.closest('.lab-player.is-open') ? { key: element, element, node: null } : null
  }

  #elementAt(x, y) {
    const hit = (px, py) => {
      const found = document.elementFromPoint(px, py)?.closest(TARGETS)
      return found && !found.closest('[data-no-dwell]') ? found : null
    }
    let target = hit(x, y)
    if (target) return target
    const r = settings.pointer.magnet
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      target = hit(x + Math.cos(a) * r, y + Math.sin(a) * r)
      if (target) return target
    }
    return null
  }

  #resetDwell(d = this.dwell) {
    Object.assign(d, { key: null, element: null, node: null, time: 0, latched: null, selected: null, progress: 0, fired: false })
  }

  /**
   * Devuelve el avance (0–1) de la permanencia sobre el elemento actual.
   * La usan los dos cursores, cada uno con su estado (d) y su puntero;
   * blocked: lo que el otro cursor acaba de elegir (no se puede volver a elegir).
   */
  #updateDwell(target, dt, { d, pointer, pointing, blocked }) {
    const cfg = settings.dwell
    const now = performance.now()
    d.fired = false
    const key = target?.key ?? null
    if (key && key === blocked) return 0

    if (key && key === d.key) d.lastSeen = now
    else if (key) Object.assign(d, { key, element: target.element, node: target.node, time: 0, lastSeen: now })
    else if (d.key && now - d.lastSeen > cfg.tolerance) {
      d.key = null
      d.time = 0
    }

    // Una selección hecha no se repite mientras el cursor siga sobre el mismo elemento
    if (d.latched && d.latched !== d.key) d.latched = null
    if (d.selected && d.selected !== d.key) d.selected = null
    d.progress = 0
    if (!d.key || d.latched === d.key) return 0

    const steady = pointing && pointer.speed < cfg.maxSpeed
    if (steady && key === d.key) d.time += dt * 1000
    d.progress = clamp(d.time / cfg.time)
    if (d.progress < 1) return d.progress

    d.time = 0
    d.progress = 0
    d.latched = d.key
    d.selected = d.key // lo que este cursor eligió: el otro no puede volver a elegirlo
    d.fired = true
    this.#select(d, pointer)
    return 0
  }

  /** Selección con el índice: elige, pero no entra ni abre. */
  #select({ node, element }, pointer = this.pointer) {
    const xp = this.experience
    const { mode } = xp.state
    if (node) return xp.focus(node)
    if (!element?.isConnected) return
    // Conexión interactiva: el índice la selecciona; se abre con la palma
    const relation = element.closest('.relation-marker')
    if (relation) return xp.selectRelation(relation.dataset.relation)
    // Un panel se elige (se abre con la palma); sus controles se accionan
    if (element.matches('.panel') && mode === 'node') {
      const index = xp.panels.items.findIndex((item) => item.element === element)
      if (index >= 0) xp.selectPanel(index, { look: false })
      return
    }
    if (element.matches('.panel')) return
    this.#activate(element, pointer)
  }

  /** Controles (botones, enlaces, barra de video): la selección actúa como un clic. */
  #activate(element, pointer = this.pointer) {
    if (element.matches('input[type="range"]')) {
      const rect = element.getBoundingClientRect()
      const ratio = clamp((pointer.x - rect.left) / rect.width)
      element.value = String(Number(element.min) + ratio * (Number(element.max) - Number(element.min)))
      element.dispatchEvent(new Event('input', { bubbles: true }))
      return
    }
    if (element.matches('a[href]')) {
      // Sin un clic real el navegador puede bloquear la pestaña nueva
      const opened = window.open(element.href, '_blank')
      if (opened) opened.opener = null
      else this.toast.show('El navegador bloqueó la pestaña nueva. Permití ventanas emergentes para este sitio o abrí el enlace con el mouse.')
      return
    }
    element.classList.add('is-hand-press')
    setTimeout(() => element.classList.remove('is-hand-press'), 240)
    // detail: 1 hace que se comporte como un clic de mouse (no como Enter)
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  }

  /** Marca los elementos señalados (uno por cursor; null o una lista). */
  #setHover(targets) {
    const next = new Set([targets].flat().filter(Boolean))
    for (const element of this.hovered) if (!next.has(element)) element.classList.remove('is-hand-hover')
    for (const element of next) if (!this.hovered.has(element)) element.classList.add('is-hand-hover')
    this.hovered = next
  }

  /** Solo para pruebas: inyecta manos ya medidas sin usar la cámara. */
  simulate(measured, time = performance.now()) {
    this.tracker.running = true
    this.#process(measured, time)
  }
}
