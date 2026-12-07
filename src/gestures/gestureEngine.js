import { classify, criteria } from './handFeatures.js'

const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v))

/**
 * Un gesto que se confirma manteniéndolo. Tolera pérdidas breves, se
 * dispara una sola vez y necesita soltarse antes de volver a activarse.
 */
export class Hold {
  constructor(cfg) {
    this.cfg = cfg
    this.reset()
  }

  reset() {
    this.start = null
    this.lastSeen = 0
    this.latched = false
    this.releasedAt = null
    this.cooldownUntil = 0
    this.progress = 0
  }

  /** Bloquea el gesto hasta que la pose se suelte. */
  latch() {
    this.latched = true
    this.releasedAt = null
    this.start = null
    this.progress = 0
  }

  /** Devuelve true en el cuadro en que el gesto se confirma. */
  update(active, now, allowed = true) {
    const { hold, tolerance, rearm, cooldown } = this.cfg
    this.progress = 0
    if (this.latched) {
      // Espera a que la pose se suelte durante "rearm" ms
      if (active) this.releasedAt = null
      else if (this.releasedAt === null) this.releasedAt = now
      else if (now - this.releasedAt >= rearm) this.latched = false
      return false
    }
    if (!allowed) {
      this.start = null
      // Si la pose ya estaba hecha al habilitarse, tiene que soltarse primero
      if (active) this.latch()
      return false
    }
    if (now < this.cooldownUntil) return false
    if (active) {
      if (this.start === null) this.start = now
      this.lastSeen = now
    } else if (this.start !== null && now - this.lastSeen > tolerance) {
      this.start = null
    }
    if (this.start === null) return false
    this.progress = clamp((now - this.start) / hold)
    if (this.progress < 1) return false
    this.latch()
    this.cooldownUntil = now + cooldown
    return true
  }
}

/**
 * Convierte las manos en acciones. No sabe nada de la escena; solo emite eventos
 * (el controlador decide qué significan en cada nivel):
 *   índice          cursor (la selección por permanencia la resuelve el controlador)
 *   una palma       'confirm'  entrar en la selección
 *   dos palmas      'enter'    ingresar a la red desde el inicio
 *   una victoria    'next'     avanzar
 *   dos victorias   'prev'     retroceder
 *   puño            'back'     cerrar / volver un nivel
 *   puño sostenido  'exit'     salir del laboratorio
 *   pulgar arriba   'lab'      abrir el laboratorio
 */
export class GestureEngine {
  constructor(cfg) {
    this.cfg = cfg
    this.holds = {
      palm: new Hold(cfg.palm),
      bothPalms: new Hold(cfg.bothPalms),
      victory: new Hold(cfg.victory),
      bothVictory: new Hold(cfg.bothVictory),
      fist: new Hold(cfg.fist),
      fistLong: new Hold(cfg.fistLong),
      thumbUp: new Hold(cfg.thumbUp),
    }
    this.reset()
  }

  reset() {
    for (const h of Object.values(this.holds)) h.reset()
    this.handState = new Map()
    this.lastSeen = -Infinity
    this.cursorKey = null
    this.pointer = null
    this.handCursors = new Map() // mano → posición de su propio cursor
    this.blockUntil = 0
    this.output = this.#empty()
  }

  #empty() {
    return {
      hands: 0,
      tracked: [],
      pointer: this.pointer,
      pointing: false,
      pointers: 0,
      cursorKey: null,
      cursors: [],
      events: [],
      progress: { palm: 0, bothPalms: 0, victory: 0, bothVictory: 0, fist: 0, fistLong: 0, thumbUp: 0 },
      pose: 'none',
    }
  }

  /** Pose estable y velocidad de cada mano, siguiéndola entre lecturas. */
  #track(hand, key, now) {
    const s = this.handState.get(key) ?? { pose: 'none', candidate: 'none', since: now, speed: 0 }
    const raw = classify(hand, this.cfg)
    // Una pose cuenta recién cuando se mantiene: las lecturas sueltas se ignoran
    if (raw !== s.candidate) {
      s.candidate = raw
      s.since = now
    }
    if (s.candidate !== s.pose && now - s.since >= this.cfg.stable) s.pose = s.candidate
    // Velocidad en palmas por segundo
    if (s.last && now > s.last.t) {
      const moved = Math.hypot(hand.centerScaled.x - s.last.x, hand.centerScaled.y - s.last.y) / hand.imagePalm
      s.speed += (moved / ((now - s.last.t) / 1000) - s.speed) * 0.5
    }
    s.last = { x: hand.centerScaled.x, y: hand.centerScaled.y, t: now }
    s.seen = now
    this.handState.set(key, s)
    return { key, hand, pose: s.pose, raw, speed: s.speed, checks: criteria(hand, this.cfg) }
  }

  /**
   * hands: medidas de handFeatures.measureHand
   * allow: { cursor, confirm, enter, next, prev, back, exit, lab } según el nivel
   */
  process(hands, now, allow = { cursor: true, confirm: true, enter: true, next: true, prev: true, back: true, exit: false, lab: true }) {
    const cfg = this.cfg
    const out = this.#empty()

    if (!hands.length) {
      // Pérdida breve: se mantiene todo quieto
      if (now - this.lastSeen < cfg.lostHandGrace) return { ...this.output, events: [] }
      if (this.output.hands) this.reset()
      return out
    }
    this.lastSeen = now
    for (const [key, s] of this.handState) if (now - s.seen > cfg.lostHandGrace) this.handState.delete(key)

    // Clave de cada mano. Si el detector da la misma lateralidad a las dos manos
    // (pasa a veces con el motor alternativo), se distinguen por su lado en la pantalla
    // para que cada una conserve su propio estado y su propio cursor.
    const keys = hands.map((h, i) => h.handedness || `mano-${i}`)
    if (keys.length === 2 && keys[0] === keys[1]) {
      const left = hands[0].center.x <= hands[1].center.x ? 0 : 1
      keys[left] = `${keys[left]}·izq`
      keys[1 - left] = `${keys[1 - left]}·der`
    }
    const tracked = hands.map((h, i) => this.#track(h, keys[i], now))
    out.hands = tracked.length
    out.tracked = tracked

    /* ── A. Índice: cursor (se queda quieto si la mano hace otra pose) ── */
    const p = cfg.pointer
    const aim = (h) => ({
      x: clamp((h.indexTip.x / h.aspect - 0.5) / p.rangeX + 0.5),
      y: clamp((h.indexTip.y - p.centerY) / p.rangeY + 0.5),
    })
    const pointers = tracked.filter((t) => t.pose === 'point')
    // Cursor principal: el mismo de siempre (la mano que empezó a apuntar)
    const pointing = tracked.find((t) => t.pose === 'point' && t.key === this.cursorKey) ?? pointers[0]
    // Solo se mueve si la lectura actual también es índice: al cambiar de gesto
    // el cursor queda donde estaba y no se corre del elemento elegido
    if (pointing && pointing.raw === 'point' && allow.cursor) {
      this.cursorKey = pointing.key
      this.pointer = aim(pointing.hand)
    }
    // Cada índice tiene además su propio cursor, que sigue solo a su mano (con la misma
    // regla: se queda quieto si esa mano cambia de pose). Nunca se promedian.
    for (const key of this.handCursors.keys()) if (!pointers.some((t) => t.key === key)) this.handCursors.delete(key)
    for (const t of pointers) {
      if ((t.raw === 'point' || !this.handCursors.has(t.key)) && allow.cursor) this.handCursors.set(t.key, aim(t.hand))
    }
    out.pointing = !!pointing
    out.pointers = pointers.length
    out.pointer = this.pointer
    out.cursorKey = pointing ? this.cursorKey : null
    out.cursors = pointers.filter((t) => this.handCursors.has(t.key)).map((t) => ({ key: t.key, ...this.handCursors.get(t.key) }))

    /* ── Gestos que se mantienen ── */
    const free = now >= this.blockUntil
    const H = this.holds
    const palms = tracked.filter((t) => t.pose === 'palm')
    const two = palms.length >= 2 && palms.every((t) => t.speed < cfg.bothPalms.maxSpeed)
    const one = palms.length === 1 && palms[0].speed < cfg.palm.maxSpeed

    // C. Dos palmas: acción conjunta, nunca dos confirmaciones sueltas
    if (H.bothPalms.update(two, now, allow.enter && free)) out.events.push('enter')
    if (palms.length >= 2) H.palm.latch()

    // B. Una palma: confirmar lo seleccionado
    if (H.palm.update(one, now, allow.confirm && free)) out.events.push('confirm')

    // F. Dos victorias: retroceder. Como las dos palmas, es una acción conjunta:
    // mientras estén las dos, la victoria de una sola mano no cuenta
    const victories = tracked.filter((t) => t.pose === 'victory')
    const twoVictories = victories.length >= 2 && victories.every((t) => t.speed < cfg.bothVictory.maxSpeed)
    if (H.bothVictory.update(twoVictories, now, allow.prev && free)) out.events.push('prev')
    if (victories.length >= 2) H.victory.latch()

    // D. Una victoria: avanzar
    const victory = victories.length === 1 && victories[0].speed < cfg.victory.maxSpeed
    if (H.victory.update(victory, now, allow.next && free)) out.events.push('next')

    // E. Puño: cerrar / volver un nivel
    const fist = tracked.some((t) => t.pose === 'fist' && t.speed < cfg.fist.maxSpeed)
    if (H.fist.update(fist, now, allow.back && free)) out.events.push('back')
    // H. Puño sostenido: salir del laboratorio (no depende de la pausa del puño breve)
    if (H.fistLong.update(fist, now, !!allow.exit)) out.events.push('exit')

    // G. Pulgar arriba: abrir el laboratorio
    const thumb = tracked.some((t) => t.pose === 'thumbUp' && t.speed < cfg.thumbUp.maxSpeed)
    if (H.thumbUp.update(thumb, now, !!allow.lab && free)) out.events.push('lab')

    // Después de cualquier acción, una pausa breve evita encadenar gestos
    if (out.events.length) this.blockUntil = now + cfg.lockout * 0.5

    out.progress = Object.fromEntries(Object.entries(H).map(([k, h]) => [k, h.progress]))
    out.pose = two ? 'bothPalms' : twoVictories ? 'bothVictory' : pointing ? 'point' : tracked.find((t) => t.pose !== 'none')?.pose ?? 'hand'
    this.output = out
    return out
  }
}
