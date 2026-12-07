import * as THREE from 'three'
import { nodeColors } from '../config/palette.js'
import { reducedMotion } from '../config/settings.js'
import { damp } from '../core/math.js'
import { forms } from './forms/index.js'

const billboard = /* glsl */ `
  uniform float uSize;
  varying vec2 vP;
  void main(){
    vP = position.xy * 2.;
    vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.);
    mv.xy += position.xy * uSize;
    gl_Position = projectionMatrix * mv;
  }`

/** Un nodo de la red: figura, halo y anillo de foco, con su estado animado. */
export class NetworkNode {
  constructor(data, index, sharedUniforms) {
    this.data = data
    this.id = data.id
    this.index = index
    this.colors = nodeColors[data.id]
    this.home = new THREE.Vector3(...data.position)

    // Valores a los que tiende el nodo. Los cambia core/experience.js.
    this.target = { energy: 0, presence: 1, scale: 1, ring: 0 }
    this.progress = 0 // avance del puño (positivo) o de la palma (negativo)
    this.time = index * 13

    this.uniforms = {
      uTime: { value: this.time },
      uEnergy: { value: 0 },
      uPresence: { value: 1 },
      uMain: { value: new THREE.Color(this.colors.main) },
      uHot: { value: new THREE.Color(this.colors.hot) },
      uDeep: { value: new THREE.Color(this.colors.deep) },
      uPixels: sharedUniforms.uPixels,
    }

    this.group = new THREE.Group()
    this.group.position.copy(this.home)
    this.form = forms[data.form](this.uniforms)
    this.body = new THREE.Group()
    this.body.add(this.form.group)
    this.group.add(this.body)

    this.halo = this.#createHalo()
    this.ring = this.#createRing()
    this.group.add(this.halo, this.ring)
    this.scale = 1
  }

  get position() {
    return this.group.position
  }

  #createHalo() {
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms: { ...this.uniforms, uSize: { value: this.data.radius * 6.4 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: billboard,
        fragmentShader: /* glsl */ `
          uniform vec3 uMain; uniform float uEnergy; uniform float uPresence; uniform float uTime;
          varying vec2 vP;
          void main(){
            float d = length(vP);
            float soft = pow(max(1. - d, 0.), 2.6);
            float breathe = .92 + .08 * sin(uTime * .7);
            gl_FragColor = vec4(uMain, soft * breathe * (.3 + .2 * min(uEnergy, 1.2)) * uPresence);
          }`,
      }),
    )
    halo.renderOrder = -1
    halo.frustumCulled = false
    return halo
  }

  /** Anillo de foco. Se completa con el puño y se vacía con la palma. */
  #createRing() {
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms: {
          ...this.uniforms,
          uSize: { value: this.data.radius * 3.3 }, // anillo ceñido al nodo
          uRing: { value: 0 },
          uProgress: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        vertexShader: billboard,
        fragmentShader: /* glsl */ `
          uniform vec3 uMain; uniform vec3 uHot; uniform float uRing; uniform float uProgress;
          uniform float uTime; uniform float uPresence;
          varying vec2 vP;
          void main(){
            float d = length(vP);
            float w = max(fwidth(d), 1e-4);
            float radius = mix(.98, .84, uRing);
            float a = fract(atan(vP.x, vP.y) / 6.28318 + 1.);
            float thin = 1. - smoothstep(w * .6, w * 1.8, abs(d - radius));
            float gaps = smoothstep(.46, .44, abs(fract(a * 3. + uTime * .015) - .5));
            float thick = 1. - smoothstep(.012, .012 + w * 1.5, abs(d - radius));
            float filled = uProgress >= 0. ? step(a, uProgress) : step(a, 1. + uProgress);
            float doing = step(.001, abs(uProgress));
            float alpha = max(thin * gaps * .75 * (1. - doing * .6), thick * filled * doing);
            gl_FragColor = vec4(mix(uMain, uHot, .5 + .5 * doing), alpha * uRing * uPresence);
          }`,
      }),
    )
    ring.renderOrder = 5
    ring.frustumCulled = false
    return ring
  }

  update(dt, time) {
    const u = this.uniforms
    const still = reducedMotion.matches
    u.uEnergy.value = damp(u.uEnergy.value, this.target.energy, 3, dt)
    u.uPresence.value = damp(u.uPresence.value, this.target.presence, 2.6, dt)
    this.scale = damp(this.scale, this.target.scale, 2.2, dt)

    // El tiempo propio se acelera con la energía, sin saltos
    const step = dt * (1 + u.uEnergy.value * 0.9) * (still ? 0.15 : 1)
    this.time += step
    u.uTime.value = this.time
    this.form.update(step, this.time)

    // Deriva lenta: cada nodo flota con su propio ritmo
    const drift = still ? 0 : 1
    const k = this.index * 1.7
    this.group.position.set(
      this.home.x + Math.sin(time * 0.17 + k) * 0.22 * drift,
      this.home.y + Math.sin(time * 0.23 + k * 2.1) * 0.28 * drift,
      this.home.z + Math.cos(time * 0.13 + k) * 0.26 * drift,
    )
    const presence = u.uPresence.value
    this.body.scale.setScalar(this.data.radius * this.scale * (0.75 + 0.25 * presence))
    this.group.visible = presence > 0.015

    const ring = this.ring.material.uniforms
    ring.uRing.value = damp(ring.uRing.value, this.target.ring, 5, dt)
    ring.uProgress.value = this.progress
    this.ring.visible = ring.uRing.value > 0.01
  }
}
