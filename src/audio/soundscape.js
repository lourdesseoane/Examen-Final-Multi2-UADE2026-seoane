import { whenAudioReady } from './audioContext.js'

/*
 * SONIDO GENERAL DE LA EXPERIENCIA
 * Escucha los cambios de estado de la experiencia (los mismos para mouse, teclado
 * y gestos) y decide qué suena. No cambia ninguna lógica de navegación.
 *
 *   ambiente   «loop fondo.mp3»: empieza al entrar a la red y suena en loop sin cortes,
 *              también en el laboratorio. Solo se desvanece (y queda en pausa) cuando
 *              se enciende la música del laboratorio con E; al apagarla, retoma donde quedó.
 *              No pasa por el analizador: no genera ninguna reacción visual.
 *   selección  «seleccion.wav»: elegir un nodo, una tarjeta o una conexión,
 *              abrir y cerrar tarjetas y reflexiones, y entrar al laboratorio
 *   entrada    un sonido propio al entrar a cada nodo (se apaga si se sale antes)
 *
 * Jerarquía de volumen: los efectos se escuchan claros sobre el ambiente, que queda
 * moderado; la música del laboratorio no pasa por acá y conserva su volumen.
 */

const file = (name) => `${import.meta.env.BASE_URL}audio/${encodeURIComponent(name)}`

const AMBIENT = { src: file('loop fondo.mp3'), gain: 0.28 }
const SELECT = { src: file('seleccion.wav'), gain: 0.42 }
// Ganancias igualadas: los archivos tienen niveles distintos (TP1 y TP2 son ~9 dB más bajos)
const ENTRY = {
  tp1: { src: file('tp1 seleccion.mp3'), gain: 1.8 },
  tp2: { src: file('tp2 seleccion.mp3'), gain: 1.8 },
  tp3: { src: file('tp3 seleccion.mp3'), gain: 1.15 },
  ultimas: { src: file('ultimas seleccion.wav'), gain: 0.62 },
}
const NODE_SOUND = { cocina: 'tp1', mapping: 'tp2', emociones: 'tp3', herramientas: 'ultimas', reflexion: 'ultimas' }

const FADE_IN = 2.5 // s, al empezar o al volver del laboratorio
const FADE_OUT = 0.9 // s, al encender la música del laboratorio (la música espera a que termine)
const REPEAT = 0.35 // s: dentro de este margen, un mismo efecto no se repite

export class Soundscape {
  constructor(experience, music) {
    this.experience = experience
    this.music = music
    this.buffers = new Map() // src → AudioBuffer
    this.loading = new Map() // src → Promise
    this.ambient = { wanted: false, source: null, gain: null, offset: 0, startedAt: 0, stopTimer: 0 }
    this.entry = null // { source, gain } del sonido de entrada que está sonando
    this.lastSelect = { time: -1, key: null }
    this.log = [] // registro breve, para las pruebas
    this.prev = { ...experience.state }
    this.started = false // la navegación ya empezó (desde ahí el ambiente acompaña siempre)
    this.quiet = [] // la música del laboratorio espera acá a que el loop se apague

    whenAudioReady((ctx) => this.#setup(ctx))
    experience.subscribe((state) => this.#onState(state))
    // Música del laboratorio: al encenderla el loop baja y se detiene antes de que suene;
    // al apagarla (o al salir del laboratorio) el loop vuelve
    music.beforePlay = () => this.#silenceAmbient()
    music.subscribe(() => this.#wantAmbient())
  }

  /**
   * La portada de bienvenida se atravesó (clic o gesto): el loop empieza ahí y sigue
   * hacia la presentación. Llamarlo más de una vez no hace nada.
   */
  begin() {
    if (this.started) return
    this.started = true
    this.#wantAmbient()
  }

  /** Ambiente: desde que empieza la navegación, salvo mientras la música del laboratorio está encendida. */
  #wantAmbient() {
    if (this.experience.state.mode !== 'intro') this.started = true
    const wanted = this.started && !this.music.open
    if (wanted !== this.ambient.wanted) {
      this.ambient.wanted = wanted
      this.#syncAmbient()
    }
  }

  /** Promesa que se cumple cuando el loop ya no suena (o null si no estaba sonando). */
  #silenceAmbient() {
    this.#wantAmbient()
    if (!this.ambient.source) return null
    return new Promise((resolve) => this.quiet.push(resolve))
  }

  #releaseQuiet() {
    const waiting = this.quiet
    this.quiet = []
    for (const resolve of waiting) resolve()
  }

  /* ───────── Carga ───────── */

  #setup(ctx) {
    this.ctx = ctx
    // Primero el ambiente; después los efectos, de a uno, sin competir con el resto
    this.#load(AMBIENT.src).then(() => this.#syncAmbient())
    this.#load(SELECT.src).then(() => Promise.all(Object.values(ENTRY).map((e) => this.#load(e.src))))
    this.#syncAmbient()
  }

  #load(src) {
    if (!this.loading.has(src)) {
      const task = fetch(src)
        .then((r) => {
          if (!r.ok) throw new Error(`${r.status} ${src}`)
          return r.arrayBuffer()
        })
        .then((data) => this.ctx.decodeAudioData(data))
        .then((buffer) => {
          this.buffers.set(src, buffer)
          return buffer
        })
        .catch((error) => {
          console.warn('No se pudo cargar el sonido', src, error)
          return null
        })
      this.loading.set(src, task)
    }
    return this.loading.get(src)
  }

  /* ───────── Estado de la experiencia → sonido ───────── */

  #onState(s) {
    const p = this.prev
    this.prev = { ...s }

    this.#wantAmbient()

    const inside = (m) => m === 'node' || m === 'panel'
    // Al salir del nodo, su sonido de entrada se apaga (no sigue sonando afuera)
    if (inside(p.mode) && !inside(s.mode)) this.#stopEntry(0.5)

    if (s.mode !== p.mode) {
      if (s.mode === 'node' && p.mode === 'network') return this.#playEntry(s.nodeId)
      // Entrada al laboratorio (pulgar arriba, clic en el acceso o tecla L): una sola vez
      if (s.mode === 'lab') return this.#select('lab')
      // Abrir o cerrar una tarjeta, y abrir o cerrar la reflexión de una conexión
      if (s.mode === 'panel' || p.mode === 'panel') return this.#select(`card:${s.nodeId ?? p.nodeId}:${s.panel}`, s.mode === 'panel')
      if (s.mode === 'relation' || p.mode === 'relation') return this.#select(`relation:${s.relationId}`, s.mode === 'relation')
      return
    }
    // Dentro del mismo nivel: elegir otra tarjeta, otro nodo u otra conexión
    if (s.mode === 'panel' && s.panel !== p.panel) return this.#select(`card:${s.nodeId}:${s.panel}`, true)
    if (s.mode === 'node' && s.panel >= 0 && s.panel !== p.panel) return this.#select(`pick:${s.nodeId}:${s.panel}`)
    if (s.mode === 'network') {
      if (s.relationId && s.relationId !== p.relationId) return this.#select(`relation:${s.relationId}`)
      if (s.focusId && s.focusId !== p.focusId) return this.#select(`node:${s.focusId}`)
    }
  }

  /* ───────── Efectos ───────── */

  #play(src, gain) {
    const buffer = this.buffers.get(src)
    const ctx = this.ctx
    if (!buffer || !ctx) return null
    if (ctx.state !== 'running') ctx.resume().catch(() => {})
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const node = ctx.createGain()
    node.gain.setValueAtTime(gain, ctx.currentTime)
    source.connect(node).connect(ctx.destination)
    source.start()
    source.addEventListener('ended', () => node.disconnect())
    return { source, gain: node }
  }

  /**
   * Selección: una vez por acción. Si una acción genera varios cambios seguidos
   * (por ejemplo, un clic que primero elige la tarjeta y enseguida la abre), suena una vez.
   */
  #select(key, opening = false) {
    const now = this.ctx?.currentTime ?? performance.now() / 1000
    const last = this.lastSelect
    const sameCard = opening && last.key === key.replace('card:', 'pick:') && now - last.time < 0.8
    if (now - last.time < REPEAT || sameCard) return
    this.lastSelect = { time: now, key }
    if (this.#play(SELECT.src, SELECT.gain)) this.#record(`selección ${key}`)
  }

  #playEntry(nodeId) {
    const entry = ENTRY[NODE_SOUND[nodeId]]
    if (!entry) return
    this.#stopEntry(0.15)
    this.entry = this.#play(entry.src, entry.gain)
    if (this.entry) this.#record(`entrada ${nodeId} (${NODE_SOUND[nodeId]})`)
  }

  #stopEntry(fade) {
    const entry = this.entry
    if (!entry) return
    this.entry = null
    const t = this.ctx.currentTime
    entry.gain.gain.cancelScheduledValues(t)
    entry.gain.gain.setValueAtTime(entry.gain.gain.value, t)
    entry.gain.gain.linearRampToValueAtTime(0, t + fade)
    try {
      entry.source.stop(t + fade + 0.02)
    } catch {
      // ya había terminado
    }
  }

  /* ───────── Ambiente ───────── */

  /** Arranca o desvanece el loop según lo que pida el estado. */
  #syncAmbient() {
    const a = this.ambient
    if (!this.ctx) return
    const buffer = this.buffers.get(AMBIENT.src)
    if (a.wanted && !a.source && buffer) this.#startAmbient(buffer)
    else if (a.wanted && a.source && a.stopTimer) {
      // Se volvió a pedir mientras se desvanecía: sube de nuevo sin reiniciar
      clearTimeout(a.stopTimer)
      a.stopTimer = 0
      this.#ramp(a.gain, AMBIENT.gain, FADE_IN)
      this.#record('ambiente: vuelve')
      this.#releaseQuiet() // la música que esperaba ya se apagó: no va a sonar
    } else if (!a.wanted && a.source && !a.stopTimer) {
      this.#ramp(a.gain, 0, FADE_OUT)
      this.#record('ambiente: se desvanece')
      a.stopTimer = setTimeout(() => this.#pauseAmbient(), FADE_OUT * 1000 + 60)
    }
  }

  #startAmbient(buffer) {
    const a = this.ambient
    // Sin silencios en los bordes: el loop salta del final al principio sin pausa
    if (!a.bounds) a.bounds = trim(buffer)
    const { start, end } = a.bounds
    const ctx = this.ctx
    if (ctx.state !== 'running') ctx.resume().catch(() => {})
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, ctx.currentTime)
    gain.gain.linearRampToValueAtTime(AMBIENT.gain, ctx.currentTime + FADE_IN)
    gain.connect(ctx.destination)
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.loopStart = start
    source.loopEnd = end
    source.connect(gain)
    // Desde el punto donde quedó (la primera vez, desde el principio)
    const offset = Math.min(Math.max(a.offset, start), end - 0.01)
    source.start(0, offset)
    a.source = source
    a.gain = gain
    a.startedAt = this.ctx.currentTime - (offset - start)
    a.offset = offset
    this.#record(`ambiente: suena desde ${offset.toFixed(1)} s`)
  }

  /** Posición actual del loop, en segundos dentro del archivo. */
  get ambientPosition() {
    const a = this.ambient
    if (!a.source || !a.bounds) return a.offset
    const { start, end } = a.bounds
    return start + ((this.ctx.currentTime - a.startedAt) % (end - start))
  }

  #pauseAmbient() {
    const a = this.ambient
    a.stopTimer = 0
    if (a.source) {
      a.offset = this.ambientPosition // al volver, sigue desde acá
      a.source.stop()
      a.gain.disconnect()
      a.source = null
      a.gain = null
      this.#record(`ambiente: en pausa en ${a.offset.toFixed(1)} s`)
    }
    // Recién ahora puede empezar la música del laboratorio
    this.#releaseQuiet()
  }

  #ramp(node, value, seconds) {
    const t = this.ctx.currentTime
    node.gain.cancelScheduledValues(t)
    node.gain.setValueAtTime(node.gain.value, t)
    node.gain.linearRampToValueAtTime(value, t + seconds)
  }

  #record(text) {
    this.log.push({ t: +performance.now().toFixed(0), text })
    if (this.log.length > 60) this.log.shift()
  }
}

/** Límites del sonido real (sin el silencio del principio y del final). */
function trim(buffer) {
  const data = buffer.getChannelData(0)
  const limit = 0.001
  let a = 0
  while (a < data.length && Math.abs(data[a]) < limit) a++
  let b = data.length - 1
  while (b > a && Math.abs(data[b]) < limit) b--
  return { start: a / buffer.sampleRate, end: (b + 1) / buffer.sampleRate }
}
