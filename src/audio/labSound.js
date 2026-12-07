import { getAudioContext } from './audioContext.js'
import { PARAMS, createBus, createTrail, expand, shape, behavior, absorb, release, chime } from './labVoices.js'

/*
 * SONIDOS GENERATIVOS DEL LABORATORIO
 * Escucha lo que pasa en el laboratorio (no cambia nada de él) y responde con el
 * instrumento de labVoices.js:
 *
 *   índice (cada mano)   textura continua que sigue la velocidad de esa mano
 *   palma                expansión          (la onda expansiva)
 *   victoria             cambio de forma
 *   dos victorias        cambio de comportamiento
 *   puño                 absorción y, al dispersarse la materia, una liberación
 *   pulgar arriba        cambio de paleta y capa
 *
 * Suena solo dentro del laboratorio, ya abierto, y con la música (E) apagada: con la
 * música encendida toda la capa se silencia con un fundido corto y no se acumula nada.
 * Usa el AudioContext compartido; al salir se apaga con suavidad y libera los recursos.
 */

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))

export class LabSound {
  constructor(experience, music) {
    this.experience = experience
    this.music = music
    this.bus = null
    this.trails = []
    this.speeds = [0, 0]
    this.snap = null
    this.quiet = true
    this.log = [] // registro breve, para las pruebas
  }

  /** Cada cuadro, después de actualizar la experiencia. */
  update(dt) {
    const xp = this.experience
    if (xp.state.mode !== 'lab') {
      if (this.bus) this.#leave()
      this.snap = null
      return
    }
    const ctx = getAudioContext()
    if (!ctx) return
    if (!this.bus) this.#enter(ctx)
    const lab = xp.lab

    // Silencio mientras se abre el laboratorio y mientras suena la música (E)
    const quiet = !xp.labReady || this.music.open
    if (quiet !== this.quiet) {
      this.quiet = quiet
      const now = ctx.currentTime
      this.bus.master.gain.cancelScheduledValues(now)
      this.bus.master.gain.setTargetAtTime(quiet ? 0 : PARAMS.master, now, quiet ? 0.06 : 0.45)
      if (quiet) for (const v of [...this.bus.voices]) v.fade() // nada queda sonando debajo de la música
      this.#note(quiet ? 'silencio' : 'activo')
    }

    // A. Índice: una textura por mano, según su velocidad
    const cursors = lab.cursors
    const active = cursors.filter((c) => c.active).length
    cursors.forEach((c, i) => {
      const speed = c.active ? c.velocity.length() : 0
      // Velocidad suavizada: las lecturas de la mano llegan a saltos
      this.speeds[i] += (speed - this.speeds[i]) * (1 - Math.exp(-6 * dt))
      this.trails[i].set({
        speed: clamp(this.speeds[i] / PARAMS.trail.speedRef),
        pan: (c.screen.x / Math.max(1, window.innerWidth)) * 2 - 1,
        scale: active > 1 ? PARAMS.trail.twoHands : 1,
        on: c.active && !quiet,
      })
    })

    // B–F. Cambios efectivos del laboratorio (uno por acción, nunca mientras se sostiene)
    const now = { form: lab.form, mode: lab.mode, palette: lab.paletteIndex, layer: lab.layer, pulse: lab.pulseLevel, contract: lab.contractLevel, dispersed: !!lab.dispersed }
    const s = this.snap
    this.snap = now
    if (!s || quiet) return
    const b = this.bus
    if (now.pulse > s.pulse + 0.02) this.#play('expansión', () => expand(b))
    if (now.form !== s.form) this.#play(`forma ${now.form}`, () => shape(b, now.form))
    if (now.mode !== s.mode) this.#play(`comportamiento ${now.mode}`, () => behavior(b, now.mode))
    if (now.contract > s.contract + 0.02) this.#play('absorción', () => absorb(b))
    if (now.dispersed && !s.dispersed) this.#play('liberación', () => release(b))
    if (now.palette !== s.palette) this.#play(`paleta ${now.palette}`, () => chime(b, now.palette, now.layer))
  }

  get voices() {
    return this.bus?.voices.length ?? 0
  }

  #enter(ctx) {
    this.bus = createBus(ctx)
    this.trails = [createTrail(this.bus, 0), createTrail(this.bus, 1)]
    this.speeds = [0, 0]
    this.quiet = true
    this.snap = null
    this.#note('entra')
  }

  /** Al salir: fundido corto (no tapa los efectos de salida) y liberación de todo. */
  #leave() {
    const bus = this.bus
    const trails = this.trails
    this.bus = null
    this.trails = []
    const now = bus.ctx.currentTime
    bus.master.gain.cancelScheduledValues(now)
    bus.master.gain.setTargetAtTime(0, now, 0.12)
    for (const t of trails) t.stop()
    setTimeout(() => bus.dispose(), 1200)
    this.#note('sale')
  }

  #play(name, fn) {
    fn()
    this.#note(name)
  }

  #note(name) {
    this.log.push({ t: Math.round(performance.now()), name })
    if (this.log.length > 60) this.log.shift()
  }
}
