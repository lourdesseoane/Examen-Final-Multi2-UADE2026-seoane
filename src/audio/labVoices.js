/*
 * INSTRUMENTO GENERATIVO DEL LABORATORIO
 * Todos los sonidos se sintetizan acá con Web Audio: no hay archivos de audio.
 *
 * Identidad común (un mismo «instrumento»):
 *   · todas las alturas son armónicos de una sola nota grave (ROOT): nada suena a melodía,
 *     pero todo pertenece a la misma familia
 *   · senoidales con modulación de frecuencia (brillo de vidrio) y ruido filtrado (aire, materia)
 *   · una misma sala: reverberación generada por código y un eco suave compartidos
 *   · un filtro general que recorta graves excesivos y agudos estridentes, y un limitador
 *
 * Cada gesto tiene su generador (abajo) y sus parámetros en PARAMS para ajustarlos fácilmente.
 */

export const ROOT = 98 // Sol grave (Hz)

export const PARAMS = {
  master: 0.8, // volumen general de la capa generativa
  maxVoices: 8, // sonidos breves simultáneos como máximo (los más viejos se apagan con suavidad)
  room: { seconds: 3.4, wet: 0.9, echoTime: 0.31, echoFeedback: 0.3, lowCut: 45, highCut: 7200 },

  // A. Índice: textura continua de partículas que sigue a cada mano
  trail: {
    level: 0.13, // a velocidad máxima, una mano
    floor: 0.035, // mano quieta: casi desaparece
    speedRef: 14, // velocidad (unidades de la escena por segundo) que cuenta como «rápida»
    twoHands: 0.72, // con dos manos cada una baja un poco para no duplicar el volumen
    attack: 0.08, // segundos para crecer al moverse
    release: 0.35, // segundos para apagarse al quedarse quieta
    dust: 0.9, // partículas (destellos sueltos)
    air: 0.45, // soplo filtrado que se abre con la velocidad
    tone: 0.16, // zumbido armónico muy suave debajo
    harmonic: 4, // armónico de ROOT del zumbido
  },
  // B. Palma: golpe breve y una resonancia que se abre
  expand: { level: 0.55, impact: 0.42, bloom: 0.24, partials: [2, 3, 4, 5, 6], open: 3200, seconds: 3.6 },
  // C. Victoria: destello cristalino ascendente; un armónico distinto por forma
  shape: { level: 0.75, harmonics: [6, 7, 8, 9, 10.5, 12], rise: 1.06, ratio: 3.5, seconds: 1.3 },
  // D. Dos victorias: pulsos que giran en el espacio; un ritmo distinto por comportamiento
  behavior: {
    level: 0.85,
    patterns: [
      { name: 'flujo', count: 7, gap: 0.085, harmonic: 2, jitter: 0 },
      { name: 'órbita', count: 8, gap: 0.1, harmonic: 2, jitter: 0 },
      { name: 'enjambre', count: 12, gap: 0.05, harmonic: 3, jitter: 0.022 },
      { name: 'latido', count: 6, gap: 0.12, harmonic: 1.5, jitter: 0, pairs: 0.38 },
    ],
  },
  // E. Puño: absorción descendente; la dispersión posterior, una liberación pequeña
  absorb: { level: 0.5, from: 2600, to: 160, seconds: 0.62 },
  release: { level: 0.42, grains: 6 },
  // F. Pulgar arriba: gotas de cristal, sutiles
  chime: { level: 0.5, harmonics: [10, 12, 14, 15, 16, 18], stagger: [0.07, 0.11, 0.05] },
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))

/* ───────── Sala compartida ───────── */

/** Bus del instrumento: seco + reverberación + eco → filtros → limitador → volumen general. */
export function createBus(ctx, destination = ctx.destination) {
  const R = PARAMS.room
  const sum = ctx.createGain()
  const lowCut = ctx.createBiquadFilter()
  lowCut.type = 'highpass'
  lowCut.frequency.value = R.lowCut
  const highCut = ctx.createBiquadFilter()
  highCut.type = 'lowpass'
  highCut.frequency.value = R.highCut
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -16
  limiter.knee.value = 10
  limiter.ratio.value = 6
  limiter.attack.value = 0.004
  limiter.release.value = 0.25
  const master = ctx.createGain()
  master.gain.value = 0
  sum.connect(lowCut).connect(highCut).connect(limiter).connect(master).connect(destination)

  const dry = ctx.createGain()
  dry.connect(sum)
  // Reverberación: respuesta generada (ruido estéreo que decae y se oscurece)
  const verb = ctx.createGain()
  const convolver = ctx.createConvolver()
  convolver.buffer = roomImpulse(ctx, R.seconds)
  const wet = ctx.createGain()
  wet.gain.value = R.wet
  verb.connect(convolver).connect(wet).connect(sum)
  // Eco suave, cada vez más oscuro
  const echo = ctx.createGain()
  const delay = ctx.createDelay(1)
  delay.delayTime.value = R.echoTime
  const feedback = ctx.createGain()
  feedback.gain.value = R.echoFeedback
  const dark = ctx.createBiquadFilter()
  dark.type = 'lowpass'
  dark.frequency.value = 2400
  echo.connect(delay)
  delay.connect(dark).connect(feedback).connect(delay)
  const echoOut = ctx.createGain()
  echoOut.gain.value = 0.55
  dark.connect(echoOut)
  echoOut.connect(sum)
  echoOut.connect(verb)

  const voices = []
  const bus = {
    ctx,
    dry,
    verb,
    echo,
    master,
    voices,
    /** Registra un sonido breve; si hay demasiados, el más viejo se apaga suavemente. */
    add(voice) {
      voices.push(voice)
      while (voices.filter((v) => !v.dying).length > PARAMS.maxVoices) voices.find((v) => !v.dying).fade()
    },
    remove(voice) {
      const i = voices.indexOf(voice)
      if (i >= 0) voices.splice(i, 1)
    },
    /** Libera todo (al salir del laboratorio, después del fundido). */
    dispose() {
      for (const v of [...voices]) v.stopNow()
      for (const node of [sum, lowCut, highCut, limiter, master, dry, verb, convolver, wet, echo, delay, feedback, dark, echoOut]) node.disconnect()
    },
  }
  return bus
}

function roomImpulse(ctx, seconds) {
  const rate = ctx.sampleRate
  const length = Math.floor(rate * seconds)
  const buffer = ctx.createBuffer(2, length, rate)
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch)
    let lp = 0
    let seed = ch ? 91 : 17
    for (let i = 0; i < length; i++) {
      seed = (seed * 16807) % 2147483647
      const white = (seed / 2147483647) * 2 - 1
      const t = i / length
      // Cada vez más oscuro: el filtro se cierra a medida que decae
      lp += (white - lp) * (0.55 - 0.45 * t)
      const fadeIn = Math.min(1, i / (rate * 0.012))
      data[i] = lp * Math.pow(1 - t, 2.4) * Math.exp(-t * 2.2) * fadeIn * 0.6
    }
  }
  return buffer
}

/* ───────── Materiales compartidos ───────── */

const cache = new WeakMap()
function material(ctx) {
  let m = cache.get(ctx)
  if (m) return m
  const rate = ctx.sampleRate
  // Ruido blanco (2 s, en bucle)
  const noise = ctx.createBuffer(1, rate * 2, rate)
  const n = noise.getChannelData(0)
  let seed = 3
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < n.length; i++) n[i] = random() * 2 - 1
  // Polvo luminoso (3 s, en bucle): destellos diminutos en armónicos agudos de ROOT
  const dust = ctx.createBuffer(1, rate * 3, rate)
  const d = dust.getChannelData(0)
  for (let g = 0; g < 110; g++) {
    const freq = ROOT * (14 + Math.floor(random() * 24))
    const len = Math.floor(rate * (0.025 + random() * 0.045))
    const start = Math.floor(random() * (d.length - len))
    const amp = 0.15 + random() * 0.5
    for (let i = 0; i < len; i++) {
      const t = i / rate
      const env = Math.min(1, i / (rate * 0.002)) * Math.exp(-t * 70)
      d[start + i] += Math.sin(2 * Math.PI * freq * t) * env * amp
    }
  }
  m = { noise, dust }
  cache.set(ctx, m)
  return m
}

/* ───────── Voz: un sonido breve con su propio fundido y su liberación ───────── */

class Voice {
  constructor(bus, { pan = 0, dry = 1, verb = 0.3, echo = 0, level = 1 } = {}) {
    const { ctx } = bus
    this.bus = bus
    this.ctx = ctx
    this.nodes = []
    this.sources = []
    this.pending = 0
    this.dying = false
    this.out = this.node(ctx.createGain())
    this.out.gain.value = level
    const panner = this.node(ctx.createStereoPanner())
    panner.pan.value = clamp(pan, -1, 1)
    this.out.connect(panner)
    for (const [dest, amount] of [[bus.dry, dry], [bus.verb, verb], [bus.echo, echo]]) {
      if (amount <= 0) continue
      const g = this.node(ctx.createGain())
      g.gain.value = amount
      panner.connect(g).connect(dest)
    }
    bus.add(this)
  }
  node(n) {
    this.nodes.push(n)
    return n
  }
  #source(src, t0, t1) {
    this.sources.push(src)
    this.pending++
    src.onended = () => {
      if (--this.pending === 0) this.#release()
    }
    src.start(t0)
    src.stop(t1)
    return src
  }
  osc(type, freq, t0, t1) {
    const o = this.node(this.ctx.createOscillator())
    o.type = type
    o.frequency.setValueAtTime(freq, t0)
    return this.#source(o, t0, t1)
  }
  noise(t0, t1, offset = Math.random() * 1.5) {
    const s = this.node(this.ctx.createBufferSource())
    s.buffer = material(this.ctx).noise
    s.loop = true
    s.loopStart = 0
    s.loopEnd = s.buffer.duration
    this.sources.push(s)
    this.pending++
    s.onended = () => {
      if (--this.pending === 0) this.#release()
    }
    s.start(t0, offset)
    s.stop(t1)
    return s
  }
  gain(value = 0) {
    const g = this.node(this.ctx.createGain())
    g.gain.value = value
    return g
  }
  filter(type, freq, Q = 0.7) {
    const f = this.node(this.ctx.createBiquadFilter())
    f.type = type
    f.frequency.value = freq
    f.Q.value = Q
    return f
  }
  /** Sale sin clic: baja en 40 ms y se detiene. */
  fade() {
    if (this.dying) return
    this.dying = true
    const now = this.ctx.currentTime
    this.out.gain.cancelScheduledValues(now)
    this.out.gain.setValueAtTime(this.out.gain.value, now)
    this.out.gain.linearRampToValueAtTime(0, now + 0.04)
    for (const s of this.sources) {
      try { s.stop(now + 0.06) } catch { /* ya detenida */ }
    }
  }
  stopNow() {
    for (const s of this.sources) {
      s.onended = null
      try { s.stop() } catch { /* ya detenida */ }
    }
    this.#release()
  }
  #release() {
    for (const n of this.nodes) n.disconnect()
    this.nodes.length = 0
    this.sources.length = 0
    this.bus.remove(this)
  }
}

/** Envolvente sin clics: sube en `attack`, decae con constante `decay` y llega a 0 en `end`. */
function envelope(param, t0, { peak, attack, decay, end, hold = 0 }) {
  param.setValueAtTime(0, t0)
  param.linearRampToValueAtTime(peak, t0 + attack)
  param.setTargetAtTime(0, t0 + attack + hold, decay)
  param.setValueAtTime(peak * Math.exp(-(end - 0.03 - t0 - attack - hold) / decay), end - 0.03)
  param.linearRampToValueAtTime(0, end)
}

/* ───────── A. Índice: rastro continuo (uno por mano) ───────── */

/**
 * Textura que acompaña el movimiento de una mano. No dispara sonidos sueltos: tres capas
 * continuas (polvo, aire y un zumbido armónico) cuyo volumen y filtro siguen la velocidad.
 * hand = 0 / 1: cada mano con su propia variación (filtro, velocidad del polvo, armónico).
 */
export function createTrail(bus, hand = 0) {
  const { ctx } = bus
  const P = PARAMS.trail
  const { noise, dust } = material(ctx)
  const t = ctx.currentTime
  const variation = hand ? 1.22 : 1
  const out = ctx.createGain()
  out.gain.value = 0
  const panner = ctx.createStereoPanner()
  const send = ctx.createGain()
  send.gain.value = 0.55
  out.connect(panner)
  panner.connect(bus.dry)
  panner.connect(send).connect(bus.verb)

  const dustSrc = ctx.createBufferSource()
  dustSrc.buffer = dust
  dustSrc.loop = true
  const dustGain = ctx.createGain()
  dustGain.gain.value = P.dust
  dustSrc.connect(dustGain).connect(out)

  const airSrc = ctx.createBufferSource()
  airSrc.buffer = noise
  airSrc.loop = true
  const airFilter = ctx.createBiquadFilter()
  airFilter.type = 'bandpass'
  airFilter.Q.value = 3.5
  airFilter.frequency.value = 700 * variation
  const airGain = ctx.createGain()
  airGain.gain.value = P.air
  airSrc.connect(airFilter).connect(airGain).connect(out)

  const toneA = ctx.createOscillator()
  const toneB = ctx.createOscillator()
  const f = ROOT * (P.harmonic + hand) // la segunda mano, un armónico más arriba
  toneA.frequency.value = f
  toneB.frequency.value = f * 1.004 // batido lento: la textura respira
  const toneFilter = ctx.createBiquadFilter()
  toneFilter.type = 'lowpass'
  toneFilter.frequency.value = 300
  const toneGain = ctx.createGain()
  toneGain.gain.value = P.tone
  toneA.connect(toneFilter)
  toneB.connect(toneFilter)
  toneFilter.connect(toneGain).connect(out)

  dustSrc.start(t, hand * 1.3)
  airSrc.start(t, hand * 0.7)
  toneA.start(t)
  toneB.start(t)
  const sources = [dustSrc, airSrc, toneA, toneB]
  const nodes = [out, panner, send, dustGain, airFilter, airGain, toneFilter, toneGain, ...sources]

  return {
    /** speed: 0–1 · pan: −1 a 1 · scale: reparto entre manos · on: la mano está presente */
    set({ speed, pan, scale, on }) {
      const now = ctx.currentTime
      const s = clamp(speed)
      const target = on ? (P.floor + (1 - P.floor) * Math.pow(s, 0.8)) * P.level * scale : 0
      const rising = target > out.gain.value
      out.gain.setTargetAtTime(target, now, rising ? P.attack / 3 : P.release / 3)
      panner.pan.setTargetAtTime(clamp(pan, -0.85, 0.85), now, 0.08)
      dustSrc.playbackRate.setTargetAtTime((0.85 + s * 0.6) * (hand ? 1.12 : 1), now, 0.12)
      airFilter.frequency.setTargetAtTime((700 + s * 2200) * variation, now, 0.1)
      toneFilter.frequency.setTargetAtTime(300 + s * 900, now, 0.15)
      toneA.frequency.setTargetAtTime(f * (1 + s * 0.015), now, 0.2)
      toneB.frequency.setTargetAtTime(f * (1.004 + s * 0.02), now, 0.2)
    },
    get level() {
      return out.gain.value
    },
    stop() {
      const now = ctx.currentTime
      out.gain.cancelScheduledValues(now)
      out.gain.setTargetAtTime(0, now, 0.05)
      for (const s of sources) s.stop(now + 0.3)
      setTimeout(() => nodes.forEach((n) => n.disconnect()), 500)
    },
  }
}

/* ───────── B. Palma: expansión ───────── */

export function expand(bus, t0 = bus.ctx.currentTime) {
  const P = PARAMS.expand
  const end = t0 + P.seconds
  const v = new Voice(bus, { verb: 0.85, echo: 0.12, level: P.level })
  // Impacto: soplo que se cierra rápido + un golpe suave que cae
  const hit = v.gain()
  const hitFilter = v.filter('lowpass', 3000, 0.9)
  hitFilter.frequency.setValueAtTime(3000, t0)
  hitFilter.frequency.exponentialRampToValueAtTime(380, t0 + 0.28)
  v.noise(t0, t0 + 0.6).connect(hitFilter).connect(hit).connect(v.out)
  envelope(hit.gain, t0, { peak: P.impact, attack: 0.004, decay: 0.07, end: t0 + 0.6 })
  const thump = v.osc('sine', ROOT * 2, t0, t0 + 0.5)
  thump.frequency.exponentialRampToValueAtTime(ROOT * 1.15, t0 + 0.22)
  const thumpGain = v.gain()
  thump.connect(thumpGain).connect(v.out)
  envelope(thumpGain.gain, t0, { peak: P.impact * 0.75, attack: 0.006, decay: 0.09, end: t0 + 0.5 })
  // Resonancia que se abre: armónicos levemente desafinados a izquierda y derecha
  const bloom = v.gain()
  const open = v.filter('lowpass', 300, 1.2)
  open.frequency.setValueAtTime(300, t0)
  open.frequency.exponentialRampToValueAtTime(P.open, t0 + 1.1)
  open.frequency.setTargetAtTime(900, t0 + 1.1, 0.8)
  bloom.connect(open).connect(v.out)
  P.partials.forEach((h, i) => {
    for (const side of [-1, 1]) {
      const o = v.osc(i % 2 ? 'triangle' : 'sine', ROOT * h * (1 + side * 0.0025), t0, end)
      const g = v.gain(0.5 / (1 + i * 0.6))
      const pan = v.node(bus.ctx.createStereoPanner())
      pan.pan.value = side * (0.3 + i * 0.1)
      o.connect(g).connect(pan).connect(bloom)
    }
  })
  envelope(bloom.gain, t0, { peak: P.bloom, attack: 0.35, decay: 0.9, end })
}

/* ───────── C. Victoria: cambio de forma ───────── */

export function shape(bus, form, t0 = bus.ctx.currentTime) {
  const P = PARAMS.shape
  const end = t0 + P.seconds
  const f = ROOT * P.harmonics[form % P.harmonics.length]
  const v = new Voice(bus, { pan: (form % 3 - 1) * 0.25, verb: 0.45, echo: 0.35, level: P.level })
  // Vidrio: senoidal modulada por otra inarmónica cuyo brillo se apaga enseguida; sube un poco
  const carrier = v.osc('sine', f, t0, end)
  carrier.frequency.exponentialRampToValueAtTime(f * P.rise, t0 + 0.18)
  const mod = v.osc('sine', f * P.ratio, t0, end)
  mod.frequency.exponentialRampToValueAtTime(f * P.ratio * P.rise, t0 + 0.18)
  const depth = v.gain()
  depth.gain.setValueAtTime(f * 1.2, t0)
  depth.gain.setTargetAtTime(f * 0.05, t0, 0.08)
  mod.connect(depth).connect(carrier.frequency)
  const body = v.gain()
  carrier.connect(body).connect(v.out)
  envelope(body.gain, t0, { peak: 0.16, attack: 0.004, decay: 0.28, end })
  // Un segundo brillo, una octava arriba, más corto
  const upper = v.osc('sine', f * 2.01, t0, end)
  upper.frequency.exponentialRampToValueAtTime(f * 2.01 * P.rise, t0 + 0.14)
  const upperGain = v.gain()
  upper.connect(upperGain).connect(v.out)
  envelope(upperGain.gain, t0, { peak: 0.05, attack: 0.003, decay: 0.12, end })
}

/* ───────── D. Dos victorias: cambio de comportamiento ───────── */

export function behavior(bus, mode, t0 = bus.ctx.currentTime) {
  const P = PARAMS.behavior
  const pattern = P.patterns[mode % P.patterns.length]
  const { ctx } = bus
  const f = ROOT * pattern.harmonic
  // Una sola voz para toda la secuencia (así cuenta como un solo sonido)
  const v = new Voice(bus, { verb: 0.35, echo: 0.22, level: P.level * (pattern.count > 10 ? 0.7 : 1) })
  let t = t0
  for (let i = 0; i < pattern.count; i++) {
    // Ritmo: parejo, en pares (latido) o con pequeñas irregularidades (enjambre)
    if (i > 0) t += pattern.pairs ? (i % 2 ? pattern.gap : pattern.pairs) : pattern.gap + (Math.random() * 2 - 1) * pattern.jitter
    const k = (i + 0.5) / pattern.count
    const arc = Math.pow(Math.sin(k * Math.PI), 0.7)
    // El sonido gira alrededor: cada pulso, en otro punto del círculo
    const pan = v.node(ctx.createStereoPanner())
    pan.pan.value = Math.sin(k * Math.PI * 2) * 0.8
    pan.connect(v.out)
    const end = t + 0.18
    const o = v.osc('sawtooth', f * (1 + (Math.random() * 2 - 1) * pattern.jitter * 0.4), t, end)
    const band = v.filter('bandpass', 600 + k * 1300, 5)
    const g = v.gain()
    o.connect(band).connect(g).connect(pan)
    envelope(g.gain, t, { peak: 0.34 * arc + 0.06, attack: 0.004, decay: 0.035, end })
    // Un leve golpe de aire en cada pulso: le da cuerpo sin volverlo percusión
    const air = v.filter('highpass', 2500, 0.7)
    const airGain = v.gain()
    v.noise(t, t + 0.06).connect(air).connect(airGain).connect(pan)
    envelope(airGain.gain, t, { peak: 0.04 * arc, attack: 0.002, decay: 0.012, end: t + 0.06 })
  }
  return t - t0 // duración de la secuencia
}

/* ───────── E. Puño: contracción y dispersión ───────── */

export function absorb(bus, t0 = bus.ctx.currentTime) {
  const P = PARAMS.absorb
  const end = t0 + P.seconds + 0.35
  const v = new Voice(bus, { verb: 0.55, echo: 0.1, level: P.level })
  // Succión: ruido en una banda angosta que baja hacia el núcleo
  const band = v.filter('bandpass', P.from, 8)
  band.frequency.setValueAtTime(P.from, t0)
  band.frequency.exponentialRampToValueAtTime(P.to, t0 + P.seconds)
  const suck = v.gain()
  v.noise(t0, end).connect(band).connect(suck).connect(v.out)
  suck.gain.setValueAtTime(0, t0)
  suck.gain.linearRampToValueAtTime(0.55, t0 + P.seconds * 0.55)
  suck.gain.linearRampToValueAtTime(0, t0 + P.seconds + 0.1)
  // Descenso: un tono que cae con la compresión, con un poco de modulación (resonancia)
  const fall = v.osc('sine', ROOT * 6, t0, end)
  fall.frequency.exponentialRampToValueAtTime(ROOT, t0 + P.seconds)
  const mod = v.osc('sine', ROOT * 3, t0, end)
  mod.frequency.exponentialRampToValueAtTime(ROOT * 0.5, t0 + P.seconds)
  const depth = v.gain(ROOT * 1.5)
  mod.connect(depth).connect(fall.frequency)
  const tone = v.gain()
  const warm = v.filter('lowpass', 1400, 2)
  fall.connect(warm).connect(tone).connect(v.out)
  tone.gain.setValueAtTime(0, t0)
  tone.gain.linearRampToValueAtTime(0.2, t0 + P.seconds * 0.45)
  tone.gain.setTargetAtTime(0, t0 + P.seconds * 0.7, 0.08)
  tone.gain.setValueAtTime(0.0001, end - 0.03)
  tone.gain.linearRampToValueAtTime(0, end)
}

export function release(bus, t0 = bus.ctx.currentTime) {
  const P = PARAMS.release
  const v = new Voice(bus, { verb: 0.7, echo: 0.2, level: P.level })
  // Soplo que se abre
  const air = v.filter('highpass', 1800, 0.7)
  const airGain = v.gain()
  v.noise(t0, t0 + 0.7).connect(air).connect(airGain).connect(v.out)
  envelope(airGain.gain, t0, { peak: 0.16, attack: 0.012, decay: 0.15, end: t0 + 0.7 })
  // Partículas que salen despedidas: destellos breves repartidos en el espacio
  for (let i = 0; i < P.grains; i++) {
    const t = t0 + 0.02 + Math.random() * 0.33
    const f = ROOT * (10 + Math.floor(Math.random() * 14))
    const o = v.osc('sine', f, t, t + 0.16)
    const g = v.gain()
    const pan = v.node(bus.ctx.createStereoPanner())
    pan.pan.value = (Math.random() * 2 - 1) * 0.8
    o.connect(g).connect(pan).connect(v.out)
    envelope(g.gain, t, { peak: 0.06, attack: 0.002, decay: 0.035, end: t + 0.16 })
  }
}

/* ───────── F. Pulgar arriba: paleta y capa ───────── */

export function chime(bus, palette, layer, t0 = bus.ctx.currentTime) {
  const P = PARAMS.chime
  const H = P.harmonics
  const stagger = P.stagger[layer % P.stagger.length]
  // Tres gotas; la paleta elige qué armónicos suenan y la capa, cómo se espacian
  for (let i = 0; i < 3; i++) {
    const t = t0 + i * stagger
    const f = ROOT * H[(palette + i * 2) % H.length]
    const end = t + 1.6
    const v = new Voice(bus, { pan: (i - 1) * 0.4, verb: 0.5, echo: 0.4, level: P.level * (1 - i * 0.2) })
    const carrier = v.osc('sine', f, t, end)
    const mod = v.osc('sine', f * 2.76, t, end)
    const depth = v.gain()
    depth.gain.setValueAtTime(f * 0.4, t)
    depth.gain.setTargetAtTime(0, t, 0.03)
    mod.connect(depth).connect(carrier.frequency)
    const g = v.gain()
    carrier.connect(g).connect(v.out)
    envelope(g.gain, t, { peak: 0.12, attack: 0.002, decay: 0.35, end })
  }
}
