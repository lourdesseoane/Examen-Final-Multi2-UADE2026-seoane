import { clamp, damp } from '../core/math.js'
import { getAudioContext } from '../audio/audioContext.js'

/*
 * MÚSICA DEL LABORATORIO
 * Un solo elemento <audio> (nunca suenan dos canciones a la vez) conectado una
 * sola vez a un AnalyserNode del AudioContext compartido (audio/audioContext.js),
 * que se reanuda con cada pulsación de E (los navegadores exigen una acción del usuario).
 *
 * Cada cuadro se leen las frecuencias y se entregan bandas suavizadas (0–1):
 *   bass   graves      → respiración del núcleo
 *   mid    medios      → deformación y movimiento de las formas
 *   high   agudos      → destellos, vibración y pequeñas ráfagas (spark cuenta los golpes)
 *   level  intensidad  → energía y amplitud general
 * Al pausar, la influencia (gain) baja de a poco hasta cero.
 */

const ARTIST = 'Tame Impala'
const ALBUM = 'Currents'
// Archivos de public/audio/, mapeados por su nombre real
const TRACKS = ['Disciples', 'Gossip', 'Nangs'].map((title) => ({
  title,
  src: `${import.meta.env.BASE_URL}audio/${encodeURIComponent(title)}.mp3`,
}))

// Rangos de cada banda en Hz
const BANDS = { bass: [30, 160], mid: [300, 2500], high: [4000, 14000] }

export class LabMusic {
  constructor() {
    this.tracks = TRACKS
    this.artist = ARTIST
    this.album = ALBUM
    this.index = 0
    this.open = false
    this.audio = new Audio()
    this.audio.preload = 'none'
    this.audio.addEventListener('ended', () => this.step(1))
    for (const type of ['play', 'pause', 'playing', 'waiting', 'error']) {
      this.audio.addEventListener(type, () => this.#emit())
    }
    this.context = null
    this.analyser = null
    this.data = null
    this.listeners = new Set()
    this.beforePlay = null // lo define el sonido general (audio/soundscape.js)

    // Lo que lee el laboratorio cada cuadro
    this.bands = { bass: 0, mid: 0, high: 0, level: 0, spark: 0, gain: 0 }
    // Estado interno del análisis: valor suavizado y rangos adaptativos por banda
    this.stats = Object.fromEntries(Object.keys(BANDS).map((k) => [k, { value: 0, floor: 0, peak: 0.1 }]))
    this.highSlow = 0
    this.sparkWait = 0
  }

  get track() {
    return this.tracks[this.index]
  }

  get playing() {
    return !this.audio.paused && !this.audio.ended
  }

  subscribe(fn) {
    this.listeners.add(fn)
    fn(this)
  }

  #emit() {
    for (const fn of this.listeners) fn(this)
  }

  /** E: la primera vez muestra la tarjeta y reproduce; la segunda pausa y la oculta. */
  toggle() {
    if (this.open) this.close()
    else {
      this.open = true
      this.#play()
      this.#emit()
    }
  }

  close() {
    if (!this.open) return
    this.open = false
    this.audio.pause()
    this.#emit()
  }

  /** Anterior (-1) o siguiente (+1), en ciclo; la nueva canción empieza sola. */
  step(direction) {
    const n = this.tracks.length
    this.index = (this.index + direction + n) % n
    this.audio.src = this.track.src
    if (this.open) this.#play()
    this.#emit()
  }

  /** Grafo de audio: se arma una sola vez y se reutiliza siempre. */
  #connect() {
    if (this.context) return
    // El mismo contexto que usa el sonido general de la experiencia
    this.context = getAudioContext()
    if (!this.context) return
    this.analyser = this.context.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.6
    this.context.createMediaElementSource(this.audio).connect(this.analyser)
    this.analyser.connect(this.context.destination)
    this.data = new Uint8Array(this.analyser.frequencyBinCount)
    const hz = this.context.sampleRate / this.analyser.fftSize
    this.ranges = Object.fromEntries(
      Object.entries(BANDS).map(([k, [a, b]]) => [k, [Math.max(1, Math.round(a / hz)), Math.round(b / hz)]]),
    )
    this.ranges.level = [Math.round(30 / hz), Math.round(14000 / hz)]
  }

  #play() {
    this.#connect()
    if (!this.audio.src) this.audio.src = this.track.src
    this.context?.resume().catch(() => {})
    const go = () => {
      if (!this.open) return // se apagó mientras esperaba
      // Si se cambia de canción rápido, el play anterior se cancela (AbortError): no es un error
      this.audio.play().catch((error) => {
        if (error.name !== 'AbortError') this.#emit()
      })
    }
    // beforePlay (opcional): espera a que el loop general termine de apagarse
    const gate = this.beforePlay?.()
    if (gate) gate.then(go)
    else go()
  }

  #average([a, b]) {
    let sum = 0
    for (let i = a; i <= b; i++) sum += this.data[i]
    return sum / ((b - a + 1) * 255)
  }

  /** Cada cuadro: análisis en tiempo real y suavizado. */
  update(dt) {
    const b = this.bands
    const live = this.playing && this.analyser
    b.gain = damp(b.gain, live ? 1 : 0, live ? 2.5 : 0.9, dt)
    if (live) this.analyser.getByteFrequencyData(this.data)

    for (const [name, st] of Object.entries(this.stats)) {
      let target = 0
      if (live) {
        const raw = this.#average(this.ranges[name])
        // Rango adaptativo: el piso sube despacio y el pico baja despacio,
        // así cada canción usa todo el recorrido sin saturar
        st.floor = raw < st.floor ? damp(st.floor, raw, 6, dt) : damp(st.floor, raw, 0.35, dt)
        st.peak = Math.max(raw, st.peak - dt * 0.06, st.floor + 0.06)
        target = clamp((raw - st.floor) / (st.peak - st.floor))
      }
      // Sube rápido (ataque) y baja más lento (liberación)
      st.value = damp(st.value, target, target > st.value ? 16 : 5, dt)
      b[name] = st.value * b.gain
    }

    // Intensidad general: absoluta (los pasajes suaves quedan tranquilos)
    const level = live ? clamp(this.#average(this.ranges.level) * 2.2) : 0
    b.level = damp(b.level, level * b.gain, level > b.level ? 6 : 2, dt)

    // Golpes en los agudos: cuando superan con claridad su promedio reciente
    this.sparkWait = Math.max(0, this.sparkWait - dt)
    const high = this.stats.high.value
    this.highSlow = damp(this.highSlow, high, 3, dt)
    if (live && this.sparkWait === 0 && high > 0.45 && high - this.highSlow > 0.18) {
      b.spark++
      this.sparkWait = 0.14
    }
  }
}
