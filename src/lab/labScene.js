import * as THREE from 'three'
import { labPalettes } from '../config/palette.js'
import { lab as settings, reducedMotion } from '../config/settings.js'
import { clamp, damp, seeded } from '../core/math.js'
import { noise } from '../scene/glsl.js'

/*
 * LABORATORIO DE EXPERIMENTACIÓN
 * Un campo de partículas generativo que responde a los gestos en tiempo real.
 * Cada gesto tiene un comportamiento propio:
 *   índice         las partículas cercanas giran alrededor del cursor y lo siguen
 *   palma          onda expansiva: la materia se dispara hacia afuera y el núcleo se infla
 *   victoria       cambia la forma que buscan las partículas (y la gira)
 *   dos victorias  cambia el comportamiento de toda la composición
 *   puño           contracción hacia el centro y, al soltar, dispersión
 *   pulgar arriba  nueva paleta y nueva capa (enlaces, constelación o anillos)
 */

export const FORMS = ['esfera', 'toro', 'espiral', 'hélice doble', 'flor', 'retícula']
export const MODES = ['flujo', 'órbita', 'enjambre', 'latido']
export const LAYERS = ['enlaces', 'constelación', 'anillos']

const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const TAU = Math.PI * 2

/** Lugar que busca la partícula i en cada forma (coordenadas locales, radio ≈ 4.5). */
function formation(form, i, n, s, out) {
  const [u, v, w] = s
  switch (form) {
    case 0: {
      const y = 1 - (2 * (i + 0.5)) / n
      const r = Math.sqrt(1 - y * y)
      const a = i * GOLDEN
      const R = 4.2 + (w - 0.5) * 0.5
      return out.set(Math.cos(a) * r * R, y * R, Math.sin(a) * r * R)
    }
    case 1: {
      const a = u * TAU
      const b = v * TAU
      const r = 1.25 + (w - 0.5) * 0.3
      return out.set((3.4 + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (3.4 + r * Math.cos(b)) * Math.sin(a))
    }
    case 2: {
      const arm = Math.floor(w * 3)
      const t = Math.pow(u, 0.8)
      const a = (arm * TAU) / 3 + t * 7 + (v - 0.5) * 0.5
      const r = 0.3 + t * 5
      return out.set(Math.cos(a) * r, (v - 0.5) * 0.8 * (1 - t), Math.sin(a) * r)
    }
    case 3: {
      const a = u * 13 + (w > 0.5 ? Math.PI : 0)
      const x = (u - 0.5) * 10
      const rung = v < 0.12 ? (v / 0.12) * 2 - 1 : 1
      return out.set(x, Math.cos(a) * 1.7 * rung, Math.sin(a) * 1.7 * rung)
    }
    case 4: {
      const a = u * TAU
      const r = 4.6 * Math.cos(5 * a) * (0.35 + 0.65 * Math.sqrt(v))
      return out.set(Math.cos(a) * r, Math.sin(a) * r, (w - 0.5) * 1.4 * (1 - Math.abs(r) / 4.6))
    }
    default: {
      const g = 6
      const ix = Math.floor(u * g)
      const iy = Math.floor(v * g)
      const iz = Math.floor(w * 3)
      const step = 1.45
      return out.set((ix - (g - 1) / 2) * step, (iy - (g - 1) / 2) * step, (iz - 1) * step)
    }
  }
}

export class LabScene {
  constructor(center, sharedUniforms) {
    this.center = center.clone()
    this.group = new THREE.Group()
    this.group.position.copy(this.center)
    this.group.visible = false
    this.presence = 0
    this.targetPresence = 0
    this.time = 0

    // Estado que cambian los gestos
    this.form = 0
    this.mode = 0
    this.layer = 0
    this.paletteIndex = 0
    this.rotation = 0
    this.spin = 0 // giro extra después de cambiar de forma
    this.pulseLevel = 0 // palma: onda expansiva
    this.contractLevel = 0 // puño: contracción (y dispersión al terminar)
    this.flash = 0 // destello del núcleo con cada gesto
    // Un cursor por mano: el primero es el de siempre (mouse o índice); el segundo,
    // el índice de la otra mano cuando se usan las dos
    const makeCursor = () => ({ active: false, screen: new THREE.Vector2(), local: new THREE.Vector3(), velocity: new THREE.Vector3(), seen: 0, trail: [] })
    this.cursors = [makeCursor(), makeCursor()]
    this.cursor = this.cursors[0]
    // Capa de audio (la llena LabMusic): se suma a todo lo anterior, nunca lo reemplaza
    this.audio = { bass: 0, mid: 0, high: 0, level: 0, spark: 0, gain: 0 }
    this.sound = { bass: 0, mid: 0, high: 0, level: 0 }
    this.lastSpark = 0
    this.drift = 0 // fase que avanza con los medios

    this.colors = labPalettes[0].colors.map((c) => new THREE.Color(c))
    this.colorTargets = this.colors.map((c) => c.clone())

    this.#createParticles(sharedUniforms)
    this.#createLinks()
    this.#createCore()
    this.#createRings()
    this.#createTrail(sharedUniforms)
    this.#createShock()

    this.raycaster = new THREE.Raycaster()
    this.plane = new THREE.Plane()
    this.tmp = new THREE.Vector3()
    this.tmp2 = new THREE.Vector3()
    this.ndc = new THREE.Vector2()
  }

  /* ───────── Construcción ───────── */

  #createParticles(sharedUniforms) {
    const n = settings.particles
    const random = seeded(77)
    this.seeds = Array.from({ length: n }, () => [random(), random(), random()])
    this.pos = new Float32Array(n * 3)
    this.vel = new Float32Array(n * 3)
    const tone = new Float32Array(n)
    const size = new Float32Array(n)
    this.speed = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const p = formation(0, i, n, this.seeds[i], this.tmp ?? new THREE.Vector3())
      this.pos.set([p.x * 0.2, p.y * 0.2, p.z * 0.2], i * 3)
      tone[i] = this.seeds[i][2] * 4
      size[i] = 0.04 + Math.pow(random(), 3) * 0.12
    }
    const geometry = new THREE.BufferGeometry()
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)
    this.speedAttr = new THREE.BufferAttribute(this.speed, 1).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('position', this.posAttr)
    geometry.setAttribute('aTone', new THREE.BufferAttribute(tone, 1))
    geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
    geometry.setAttribute('aSpeed', this.speedAttr)

    this.uniforms = {
      uColors: { value: this.colors },
      uPresence: { value: 0 },
      uTime: { value: 0 },
      uPixels: sharedUniforms.uPixels,
      uBeat: { value: 0 },
      uSpark: { value: 0 }, // agudos: algunas partículas centellean
      uEnergy: { value: 0 }, // intensidad general de la música
    }
    this.points = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          uniform vec3 uColors[4];
          uniform float uPixels, uBeat, uSpark, uEnergy;
          attribute float aTone, aSize, aSpeed;
          varying vec3 vColor; varying float vGlow;
          vec3 tone(float t){
            float k = mod(t, 4.);
            int i = int(floor(k));
            float f = fract(k);
            vec3 a = uColors[0], b = uColors[1];
            if (i == 1) { a = uColors[1]; b = uColors[2]; }
            else if (i == 2) { a = uColors[2]; b = uColors[3]; }
            else if (i == 3) { a = uColors[3]; b = uColors[0]; }
            return mix(a, b, smoothstep(.2, .8, f));
          }
          void main(){
            vec4 mv = modelViewMatrix * vec4(position, 1.);
            float speed = clamp(aSpeed / 6., 0., 1.);
            vColor = tone(aTone + speed * 1.5);
            // Las partículas rápidas brillan más: dejan una sensación de rastro
            vGlow = .45 + speed * 1.4 + uBeat * .3;
            // Música: una de cada cinco partículas centellea con los agudos; la intensidad aviva todo
            float pick = fract(aTone * 13.37 + aSize * 71.3);
            vGlow += uSpark * smoothstep(.78, .95, pick) * 1.6;
            vGlow *= 1. + uEnergy * .35;
            gl_PointSize = clamp(aSize * (1. + speed * .8) * uPixels / max(-mv.z, .1), 1., 34.);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uPresence;
          varying vec3 vColor; varying float vGlow;
          void main(){
            float d = length(gl_PointCoord - .5) * 2.;
            float core = 1. - smoothstep(.0, .45, d);
            float halo = pow(max(1. - d, 0.), 2.5) * .5;
            gl_FragColor = vec4(vColor * vGlow, (core + halo) * uPresence);
          }`,
      }),
    )
    this.points.frustumCulled = false
    this.group.add(this.points)
  }

  /** Líneas que unen las partículas cercanas: se conectan y se separan solas. */
  #createLinks() {
    const max = settings.maxLinks
    this.linkPos = new Float32Array(max * 6)
    this.linkCol = new Float32Array(max * 6)
    const geometry = new THREE.BufferGeometry()
    this.linkPosAttr = new THREE.BufferAttribute(this.linkPos, 3).setUsage(THREE.DynamicDrawUsage)
    this.linkColAttr = new THREE.BufferAttribute(this.linkCol, 3).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('position', this.linkPosAttr)
    geometry.setAttribute('color', this.linkColAttr)
    geometry.setDrawRange(0, 0)
    this.links = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    )
    this.links.frustumCulled = false
    this.group.add(this.links)
  }

  /** Núcleo orgánico: se infla con la palma, se encoge con el puño. */
  #createCore() {
    this.coreUniforms = {
      uTime: this.uniforms.uTime,
      uColors: this.uniforms.uColors,
      uPresence: this.uniforms.uPresence,
      uPulse: { value: 0 },
      uContract: { value: 0 },
      uFlash: { value: 0 },
      uForm: { value: 0 },
      uWarp: { value: 0 }, // medios: más deformación
      uDrift: { value: 0 }, // medios: la superficie fluye más rápido
    }
    this.core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 24),
      new THREE.ShaderMaterial({
        uniforms: this.coreUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          ${noise}
          uniform float uTime, uPulse, uContract, uForm, uWarp, uDrift;
          varying vec3 vN; varying vec3 vV; varying float vH;
          void main(){
            vec3 d = normalize(position);
            float k = 1.6 + uForm * .35;
            float h = noise3(d * k + vec3(uTime * .35 + uDrift, -uTime * .27, uTime * .2 - uDrift * .6));
            h += .5 * noise3(d * k * 2.3 - uTime * .5 - uDrift);
            vH = h;
            float r = (1. + (h - .7) * (.55 + uPulse * .8 + uWarp * .7)) * (1. + uPulse * .9) * (1. - uContract * .55);
            vec4 mv = modelViewMatrix * vec4(d * r, 1.);
            vN = normalize(normalMatrix * d);
            vV = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColors[4]; uniform float uPresence, uFlash, uTime;
          varying vec3 vN; varying vec3 vV; varying float vH;
          void main(){
            float rim = pow(1. - clamp(dot(normalize(vN), vV), 0., 1.), 2.2);
            float bands = .5 + .5 * sin(vH * 9. + uTime * .8);
            vec3 c = mix(uColors[0], uColors[1], bands);
            c = mix(c, uColors[2], rim);
            gl_FragColor = vec4(c * (rim * 1.4 + .18 + uFlash * .8), (rim + .12) * uPresence);
          }`,
      }),
    )
    this.core.scale.setScalar(1.3)
    this.group.add(this.core)
  }

  /** Capa de anillos (tercera capa del pulgar arriba). */
  #createRings() {
    this.rings = new THREE.Group()
    this.ringMaterials = []
    for (let i = 0; i < 4; i++) {
      const points = []
      for (let k = 0; k <= 128; k++) {
        const a = (k / 128) * TAU
        const r = 5 + i * 0.9 + Math.sin(a * (3 + i)) * 0.25
        points.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a * 2) * 0.3, Math.sin(a) * r))
      }
      const material = new THREE.LineBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
      this.ringMaterials.push(material)
      const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material)
      ring.rotation.set(i * 0.5, i * 0.9, i * 0.3)
      this.rings.add(ring)
    }
    this.group.add(this.rings)
  }

  /** Estela del cursor: puntos de luz que se apagan detrás de la mano. */
  #createTrail(sharedUniforms) {
    // Lugar para la estela de cada mano (la segunda mitad solo se usa con dos manos)
    const k = settings.trail * this.cursors.length
    this.trail = this.cursors[0].trail
    this.trailPos = new Float32Array(k * 3)
    this.trailAge = new Float32Array(k).fill(1)
    const geometry = new THREE.BufferGeometry()
    this.trailPosAttr = new THREE.BufferAttribute(this.trailPos, 3).setUsage(THREE.DynamicDrawUsage)
    this.trailAgeAttr = new THREE.BufferAttribute(this.trailAge, 1).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('position', this.trailPosAttr)
    geometry.setAttribute('aAge', this.trailAgeAttr)
    this.trailPoints = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { uColors: this.uniforms.uColors, uPresence: this.uniforms.uPresence, uPixels: sharedUniforms.uPixels },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          uniform float uPixels; uniform vec3 uColors[4];
          attribute float aAge;
          varying float vA; varying vec3 vC;
          void main(){
            vec4 mv = modelViewMatrix * vec4(position, 1.);
            vA = 1. - aAge;
            vC = mix(uColors[2], uColors[0], aAge);
            gl_PointSize = clamp((.32 * vA + .05) * uPixels / max(-mv.z, .1), 1., 48.);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uPresence;
          varying float vA; varying vec3 vC;
          void main(){
            float d = length(gl_PointCoord - .5) * 2.;
            gl_FragColor = vec4(vC * 1.4, pow(max(1. - d, 0.), 2.) * vA * uPresence);
          }`,
      }),
    )
    this.trailPoints.frustumCulled = false
    this.group.add(this.trailPoints)
  }

  /** Anillo de la onda expansiva (palma) o de la contracción (puño). */
  #createShock() {
    this.shockUniforms = { uRadius: { value: 0 }, uAlpha: { value: 0 }, uColors: this.uniforms.uColors }
    this.shock = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms: this.shockUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          uniform float uRadius;
          varying vec2 vP;
          void main(){
            vP = position.xy * 2.;
            vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.);
            mv.xy += position.xy * max(uRadius, .01) * 2.4;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uAlpha; uniform vec3 uColors[4];
          varying vec2 vP;
          void main(){
            float d = length(vP);
            float ring = exp(-pow((d - .82) * 18., 2.));
            gl_FragColor = vec4(mix(uColors[1], uColors[3], d), ring * uAlpha);
          }`,
      }),
    )
    this.shock.frustumCulled = false
    this.group.add(this.shock)
  }

  /* ───────── Gestos ───────── */

  /**
   * Cursor en píxeles de pantalla; active = la mano está apuntando (o el mouse se mueve).
   * index 1: el índice de la segunda mano.
   */
  setPointer(x, y, active, index = 0) {
    const c = this.cursors[index]
    c.screen.set(x, y)
    if (active) c.seen = performance.now()
  }

  /** Palma: onda expansiva desde el centro. */
  pulse() {
    this.pulseLevel = 1
    this.flash = 1
    this.shockUniforms.uRadius.value = 0.5
    this.shockUniforms.uAlpha.value = 1
    this.shockDir = 1
    const n = settings.particles
    for (let i = 0; i < n; i++) {
      const o = i * 3
      const x = this.pos[o]
      const y = this.pos[o + 1]
      const z = this.pos[o + 2]
      const d = Math.hypot(x, y, z) || 1
      const k = (9 * (1.2 - Math.min(d / 8, 1))) / d
      this.vel[o] += x * k
      this.vel[o + 1] += y * k
      this.vel[o + 2] += z * k
    }
  }

  /** Victoria: la composición busca otra forma, con un giro. */
  morph() {
    this.form = (this.form + 1) % FORMS.length
    this.spin = 2.2
    this.flash = 0.7
  }

  /** Dos victorias: cambia el comportamiento de toda la composición. */
  transform() {
    this.mode = (this.mode + 1) % MODES.length
    this.flash = 1
    // Una sacudida que reorganiza todo
    for (let i = 0; i < settings.particles; i++) {
      const s = this.seeds[i]
      this.vel[i * 3] += (s[0] - 0.5) * 8
      this.vel[i * 3 + 1] += (s[1] - 0.5) * 8
      this.vel[i * 3 + 2] += (s[2] - 0.5) * 8
    }
  }

  /** Puño: contracción hacia el centro; al terminar, la materia se dispersa. */
  contract() {
    this.contractLevel = 1
    this.dispersed = false
    this.flash = 0.6
    this.shockUniforms.uRadius.value = 8
    this.shockUniforms.uAlpha.value = 0.9
    this.shockDir = -1
  }

  /** Pulgar arriba: siguiente paleta y siguiente capa. */
  palette() {
    this.paletteIndex = (this.paletteIndex + 1) % labPalettes.length
    this.layer = (this.layer + 1) % LAYERS.length
    labPalettes[this.paletteIndex].colors.forEach((c, i) => this.colorTargets[i].set(c))
    this.flash = 0.8
  }

  get space() {
    return labPalettes[this.paletteIndex].space
  }

  get description() {
    return { form: FORMS[this.form], mode: MODES[this.mode], layer: LAYERS[this.layer], palette: labPalettes[this.paletteIndex].name }
  }

  /* ───────── Cuadro a cuadro ───────── */

  #updateCursor(camera, stage, dt, c = this.cursor) {
    const wasActive = c.active
    c.active = performance.now() - c.seen < 400
    if (!c.active) return
    // Rayo desde la cámara al cursor, contra el plano que pasa por el centro
    this.ndc.set((c.screen.x / stage.width) * 2 - 1, -(c.screen.y / stage.height) * 2 + 1)
    this.raycaster.setFromCamera(this.ndc, camera)
    camera.getWorldDirection(this.tmp)
    this.plane.setFromNormalAndCoplanarPoint(this.tmp, this.center)
    if (!this.raycaster.ray.intersectPlane(this.plane, this.tmp2)) return
    const local = this.tmp2.sub(this.center)
    if (wasActive) c.velocity.copy(local).sub(c.local).divideScalar(Math.max(dt, 1e-3))
    else c.velocity.set(0, 0, 0)
    c.local.copy(local)
  }

  update(dt, camera, stage) {
    dt = Math.min(dt, 1 / 20)
    this.presence = damp(this.presence, this.targetPresence, this.targetPresence ? 1.4 : 3, dt)
    this.group.visible = this.presence > 0.01
    if (!this.group.visible) return
    const still = reducedMotion.matches ? 0.3 : 1
    this.time += dt * still
    const t = this.time
    this.uniforms.uTime.value = t
    this.uniforms.uPresence.value = this.presence

    // Colores: transición suave hacia la paleta elegida
    const kc = 1 - Math.exp(-2.2 * dt)
    this.colors.forEach((c, i) => c.lerp(this.colorTargets[i], kc))

    for (const c of this.cursors) this.#updateCursor(camera, stage, dt, c)

    // Música: las bandas ya llegan suavizadas y escaladas por su influencia (gain)
    const a = this.audio
    const sound = { bass: a.bass * still, mid: a.mid * still, high: a.high * still, level: a.level * still }
    this.sound = sound
    this.drift += dt * sound.mid * 1.4
    if (a.spark !== this.lastSpark) {
      // Golpe en los agudos: destello breve y una pequeña ráfaga de partículas
      this.lastSpark = a.spark
      if (a.gain > 0.3) {
        this.flash = Math.max(this.flash, 0.28 + sound.high * 0.3)
        this.#burst(a.spark, 2.5 + sound.level * 3)
      }
    }

    this.spin = damp(this.spin, 0, 1.6, dt)
    const spinSpeed = (this.mode === 1 ? 0.9 : 0.12) + this.spin + sound.mid * 0.25 + sound.level * 0.2
    this.rotation += dt * spinSpeed * still
    this.pulseLevel = damp(this.pulseLevel, 0, 1.8, dt)
    this.flash = damp(this.flash, 0, 2.5, dt)
    if (this.contractLevel > 0) {
      this.contractLevel = Math.max(0, this.contractLevel - dt * 1.1)
      if (this.contractLevel < 0.35 && !this.dispersed) this.#disperse()
    }
    const beat = this.mode === 3 ? Math.max(0, Math.sin(t * 2.6)) ** 3 : 0
    this.uniforms.uBeat.value = beat

    this.#simulate(dt, t, beat)
    this.#updateLinks()
    this.#updateTrail(dt)

    // Núcleo y anillos
    const cu = this.coreUniforms
    // Graves: el núcleo respira (se expande con cada golpe y vuelve a contraerse)
    cu.uPulse.value = this.pulseLevel + beat * 0.25 + sound.bass * 0.45
    cu.uContract.value = Math.sin(clamp(this.contractLevel) * Math.PI) * (this.contractLevel > 0.35 ? 1 : 0.4)
    cu.uFlash.value = this.flash
    cu.uForm.value = this.form
    cu.uWarp.value = sound.mid * (0.6 + sound.level * 0.6)
    cu.uDrift.value = this.drift
    this.core.scale.setScalar(1.3 * (1 + sound.bass * 0.16))
    this.uniforms.uSpark.value = sound.high
    this.uniforms.uEnergy.value = sound.level
    this.core.rotation.y += dt * (0.2 + sound.level * 0.3)
    const ringsOn = this.layer === 2 ? 1 : 0
    this.ringMaterials.forEach((m, i) => {
      m.opacity = damp(m.opacity, ringsOn * 0.55 * this.presence, 2, dt)
      m.color.copy(this.colors[i % 4])
    })
    this.rings.rotation.y += dt * 0.15
    this.rings.rotation.x = Math.sin(t * 0.2) * 0.3

    // Onda de la palma (se expande) o del puño (se cierra)
    const su = this.shockUniforms
    su.uRadius.value = Math.max(0, su.uRadius.value + dt * (this.shockDir ?? 1) * 9)
    su.uAlpha.value = damp(su.uAlpha.value, 0, 1.6, dt) * this.presence
  }

  /** Ráfaga chica: una de cada catorce partículas sale despedida desde donde está. */
  #burst(seed, strength) {
    const n = settings.particles
    const offset = (seed * 5) % 14
    for (let i = offset; i < n; i += 14) {
      const o = i * 3
      const s = this.seeds[i]
      const d = Math.hypot(this.pos[o], this.pos[o + 1], this.pos[o + 2]) || 1
      const k = (strength * (0.6 + s[1] * 0.8)) / d
      this.vel[o] += this.pos[o] * k
      this.vel[o + 1] += this.pos[o + 1] * k
      this.vel[o + 2] += this.pos[o + 2] * k
    }
  }

  #disperse() {
    this.dispersed = true
    for (let i = 0; i < settings.particles; i++) {
      const s = this.seeds[i]
      const a = s[0] * TAU
      const b = Math.acos(2 * s[1] - 1)
      const k = 6 + s[2] * 8
      this.vel[i * 3] += Math.sin(b) * Math.cos(a) * k
      this.vel[i * 3 + 1] += Math.cos(b) * k
      this.vel[i * 3 + 2] += Math.sin(b) * Math.sin(a) * k
    }
  }

  #simulate(dt, t, beat) {
    const n = settings.particles
    const { pos, vel, seeds } = this
    const target = this.tmp
    const c = this.cursor
    const c2 = this.cursors[1]
    const R = settings.cursorRadius
    const cr2 = R * R
    // Dos manos a la vez: además de su propio remolino, la materia que queda entre
    // ellas se tensa hacia la línea que las une y fluye de una mano a la otra
    const bridge = c.active && c2.active
    let bx = 0, by = 0, bz = 0, blen2 = 0, bpull = 0
    if (bridge) {
      bx = c2.local.x - c.local.x
      by = c2.local.y - c.local.y
      bz = c2.local.z - c.local.z
      blen2 = bx * bx + by * by + bz * bz
      // Cuanto más separadas, más tensión (con las manos juntas manda cada remolino)
      bpull = clamp((Math.sqrt(blen2) - R * 0.6) / (R * 2.4))
    }
    const br2 = (R * 1.6) ** 2
    const cosR = Math.cos(this.rotation)
    const sinR = Math.sin(this.rotation)
    const tilt = Math.sin(this.rotation * 0.3) * 0.4
    const cosT = Math.cos(tilt)
    const sinT = Math.sin(tilt)
    const mode = this.mode
    const pull = mode === 1 ? 2.4 : mode === 2 ? 1.1 : 1.6
    const drag = mode === 2 ? 1.1 : 1.8
    const contracting = this.contractLevel > 0.35
    const damping = Math.exp(-drag * dt)
    // Música: graves = la forma respira; medios = ondula; agudos = vibra
    const { bass, mid, high, level } = this.sound
    const breath = 1 + bass * 0.16
    const warp = mid * (2.2 + level * 2.4)
    const shake = high * (1.6 + level * 1.6)
    const drift = this.drift

    for (let i = 0; i < n; i++) {
      const o = i * 3
      const s = seeds[i]
      formation(this.form, i, n, s, target)
      // Giro de la forma
      let x = target.x * cosR - target.z * sinR
      let z = target.x * sinR + target.z * cosR
      let y = target.y * cosT - z * sinT
      z = target.y * sinT + z * cosT
      if (mode === 2) {
        // Enjambre: grupos que siguen atractores propios
        const g = Math.floor(s[2] * 5)
        x += Math.sin(t * 0.7 + g * 1.3) * 2.4
        y += Math.cos(t * 0.55 + g * 2.1) * 1.6
        z += Math.sin(t * 0.6 + g * 3.7) * 2.4
      } else if (mode === 3) {
        // Latido: ondas que viajan del centro hacia afuera
        const r = Math.hypot(x, y, z)
        const k = 1 + 0.28 * Math.sin(t * 2.6 - r * 0.9) + beat * 0.15
        x *= k
        y *= k
        z *= k
      }
      if (contracting) {
        x *= 0.12
        y *= 0.12
        z *= 0.12
      }
      x *= breath
      y *= breath
      z *= breath

      const px = pos[o]
      const py = pos[o + 1]
      const pz = pos[o + 2]
      let ax = (x - px) * pull
      let ay = (y - py) * pull
      let az = (z - pz) * pull

      if (mode === 0) {
        // Flujo: un campo que ondula y desvía las partículas
        ax += Math.sin(py * 0.9 + t * 0.6 + s[0] * 6) * 1.6
        ay += Math.sin(pz * 0.8 + t * 0.5 + s[1] * 6) * 1.6
        az += Math.sin(px * 0.7 + t * 0.7 + s[2] * 6) * 1.6
      } else if (mode === 1) {
        // Órbita: velocidad tangencial alrededor del eje vertical
        ax += -pz * 0.9
        az += px * 0.9
      }
      if (warp > 0.01) {
        // Medios: una ondulación que recorre la forma y la deforma
        ax += Math.sin(py * 0.8 + drift * 2.3 + s[0] * 4) * warp
        ay += Math.sin(pz * 0.7 - drift * 1.9 + s[1] * 4) * warp
        az += Math.sin(px * 0.9 + drift * 2.6 + s[2] * 4) * warp
      }
      if (shake > 0.01) {
        // Agudos: vibración fina, distinta para cada partícula
        ax += Math.sin(t * 41 + s[0] * 90) * shake
        ay += Math.sin(t * 37 + s[1] * 90) * shake
        az += Math.sin(t * 43 + s[2] * 90) * shake
      }

      // Cursor: las partículas cercanas giran a su alrededor y lo acompañan
      if (c.active) {
        const dx = px - c.local.x
        const dy = py - c.local.y
        const dz = pz - c.local.z
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 < cr2) {
          const f = 1 - d2 / cr2
          ax += (-dy * 7 - dx * 3) * f + c.velocity.x * f * 1.2
          ay += (dx * 7 - dy * 3) * f + c.velocity.y * f * 1.2
          az += -dz * 3 * f + c.velocity.z * f * 1.2
        }
      }
      // Segunda mano: su propio remolino (gira al revés) y su propio movimiento
      if (c2.active) {
        const dx = px - c2.local.x
        const dy = py - c2.local.y
        const dz = pz - c2.local.z
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 < cr2) {
          const f = 1 - d2 / cr2
          ax += (dy * 7 - dx * 3) * f + c2.velocity.x * f * 1.2
          ay += (-dx * 7 - dy * 3) * f + c2.velocity.y * f * 1.2
          az += -dz * 3 * f + c2.velocity.z * f * 1.2
        }
      }
      if (bpull > 0 && blen2 > 1e-4) {
        // Punto más cercano sobre el tramo entre las dos manos
        const k = clamp(((px - c.local.x) * bx + (py - c.local.y) * by + (pz - c.local.z) * bz) / blen2)
        const qx = c.local.x + bx * k - px
        const qy = c.local.y + by * k - py
        const qz = c.local.z + bz * k - pz
        const q2 = qx * qx + qy * qy + qz * qz
        if (q2 < br2) {
          const fall = 1 - q2 / br2
          const f = fall * fall * bpull
          // La mitad de la materia viaja hacia una mano y la otra mitad hacia la otra
          const flow = ((s[0] < 0.5 ? 1 : -1) * 3) / Math.sqrt(blen2)
          ax += qx * 3 * f + bx * flow * f
          ay += qy * 3 * f + by * flow * f
          az += qz * 3 * f + bz * flow * f
        }
      }

      vel[o] = (vel[o] + ax * dt) * damping
      vel[o + 1] = (vel[o + 1] + ay * dt) * damping
      vel[o + 2] = (vel[o + 2] + az * dt) * damping
      pos[o] = px + vel[o] * dt
      pos[o + 1] = py + vel[o + 1] * dt
      pos[o + 2] = pz + vel[o + 2] * dt
      this.speed[i] = Math.hypot(vel[o], vel[o + 1], vel[o + 2])
    }
    this.posAttr.needsUpdate = true
    this.speedAttr.needsUpdate = true
  }

  #updateLinks() {
    const layer = this.layer
    // Capa "anillos": sin enlaces. "Constelación": menos puntos, enlaces más largos
    const anchors = layer === 1 ? Math.floor(settings.anchors * 0.6) : layer === 2 ? 0 : settings.anchors
    const reach = settings.linkDistance * (layer === 1 ? 1.9 : 1) * (this.mode === 2 ? 1.2 : 1)
    const r2 = reach * reach
    const { pos, linkPos, linkCol } = this
    const step = Math.floor(settings.particles / Math.max(anchors, 1))
    let count = 0
    for (let a = 0; a < anchors && count < settings.maxLinks; a++) {
      const i = a * step * 3
      for (let b = a + 1; b < anchors && count < settings.maxLinks; b++) {
        const j = b * step * 3
        const dx = pos[i] - pos[j]
        const dy = pos[i + 1] - pos[j + 1]
        const dz = pos[i + 2] - pos[j + 2]
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 > r2) continue
        const f = (1 - Math.sqrt(d2) / reach) * 0.8 * this.presence * (1 + this.sound.level * 0.5)
        const ca = this.colors[a % 4]
        const cb = this.colors[b % 4]
        const o = count * 6
        linkPos[o] = pos[i]
        linkPos[o + 1] = pos[i + 1]
        linkPos[o + 2] = pos[i + 2]
        linkPos[o + 3] = pos[j]
        linkPos[o + 4] = pos[j + 1]
        linkPos[o + 5] = pos[j + 2]
        linkCol[o] = ca.r * f
        linkCol[o + 1] = ca.g * f
        linkCol[o + 2] = ca.b * f
        linkCol[o + 3] = cb.r * f
        linkCol[o + 4] = cb.g * f
        linkCol[o + 5] = cb.b * f
        count++
      }
    }
    this.links.geometry.setDrawRange(0, count * 2)
    this.linkPosAttr.needsUpdate = true
    this.linkColAttr.needsUpdate = true
    this.linkCount = count
  }

  #updateTrail(dt) {
    const k = settings.trail
    this.cursors.forEach((c, n) => {
      const trail = c.trail
      if (c.active) {
        trail.unshift({ p: c.local.clone(), age: 0 })
        if (trail.length > k) trail.length = k
      }
      for (const point of trail) point.age += dt * 1.4
      while (trail.length && trail[trail.length - 1].age >= 1) trail.pop()
      for (let i = 0; i < k; i++) {
        const point = trail[i]
        const j = n * k + i
        if (point) {
          this.trailPos.set([point.p.x, point.p.y, point.p.z], j * 3)
          this.trailAge[j] = clamp(point.age)
        } else this.trailAge[j] = 1
      }
    })
    this.trailPosAttr.needsUpdate = true
    this.trailAgeAttr.needsUpdate = true
  }
}
