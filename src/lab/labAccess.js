import * as THREE from 'three'
import { damp } from '../core/math.js'
import { el } from '../ui/dom.js'

const billboard = /* glsl */ `
  uniform float uSize;
  varying vec2 vP;
  void main(){
    vP = position.xy * 2.;
    vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.);
    mv.xy += position.xy * uSize;
    gl_Position = projectionMatrix * mv;
  }`

/**
 * Punto de acceso al laboratorio dentro de la red: una pequeña estrella
 * prismática, distinta de los cinco nodos. Se carga de luz al abrir el
 * laboratorio (pulgar arriba, clic en su nombre o tecla L).
 */
export class LabAccess {
  constructor(position, root, onOpen) {
    this.position = new THREE.Vector3(...position)
    this.group = new THREE.Group()
    this.group.position.copy(this.position)
    this.charge = 0 // 0 reposo → 1 abriendo
    this.targetCharge = 0
    this.presence = 1
    this.uniforms = {
      uTime: { value: 0 },
      uCharge: { value: 0 },
      uPresence: { value: 1 },
      uSize: { value: 4.2 },
    }

    // Estrella: dos tetraedros cruzados, con un brillo que recorre el espectro
    const star = new THREE.Group()
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          vP = position;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uCharge, uPresence;
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        vec3 spectrum(float t){ return .55 + .45 * cos(6.2832 * (t + vec3(0., .33, .67))); }
        void main(){
          float rim = pow(1. - clamp(abs(dot(normalize(vN), vV)), 0., 1.), 1.6);
          vec3 c = spectrum(dot(vP, vec3(.6, .9, .3)) * .5 + uTime * .12);
          gl_FragColor = vec4(c * (.35 + rim * 1.1 + uCharge * 1.6), (.45 + rim) * uPresence);
        }`,
    })
    for (const flip of [1, -1]) {
      const mesh = new THREE.Mesh(new THREE.TetrahedronGeometry(0.62), material)
      mesh.rotation.set(flip > 0 ? 0 : Math.PI, flip > 0 ? 0 : Math.PI / 2, 0)
      star.add(mesh)
    }
    this.star = star
    this.group.add(star)

    // Halo con los colores del laboratorio
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: billboard,
        fragmentShader: /* glsl */ `
          uniform float uTime, uCharge, uPresence;
          varying vec2 vP;
          void main(){
            float d = length(vP);
            float a = atan(vP.y, vP.x);
            vec3 c = .55 + .45 * cos(6.2832 * (a / 6.2832 + uTime * .08 + vec3(0., .33, .67)));
            float soft = pow(max(1. - d, 0.), 3.) * (.35 + uCharge * 1.4);
            float ring = exp(-pow((d - .45 - uCharge * .3) * 16., 2.)) * (.25 + uCharge);
            gl_FragColor = vec4(c, (soft + ring) * uPresence);
          }`,
      }),
    )
    halo.frustumCulled = false
    this.group.add(halo)

    // Nombre: botón real (mouse y teclado). El índice no lo activa: se abre con el pulgar arriba
    this.button = el(
      'button',
      { type: 'button', class: 'lab-access', 'data-no-dwell': true, 'aria-label': 'Abrir el laboratorio de experimentación' },
      el('span', { class: 'lab-access-name' }, 'Laboratorio'),
      el('span', { class: 'lab-access-hint' }, 'pulgar arriba · L'),
    )
    this.button.addEventListener('click', () => onOpen())
    root.append(this.button)
    this.v = new THREE.Vector3()
  }

  update(dt, stage, mode) {
    const show = mode === 'network' || mode === 'intro'
    this.presence = damp(this.presence, show || this.targetCharge ? (mode === 'intro' ? 0.6 : 1) : 0, 2.4, dt)
    this.charge = damp(this.charge, this.targetCharge, 2.2, dt)
    this.uniforms.uTime.value += dt
    this.uniforms.uCharge.value = this.charge
    this.uniforms.uPresence.value = this.presence
    this.group.visible = this.presence > 0.01
    this.star.rotation.y += dt * (0.5 + this.charge * 4)
    this.star.rotation.x += dt * (0.2 + this.charge * 2)
    this.group.scale.setScalar(1 + this.charge * 0.6 + Math.sin(this.uniforms.uTime.value * 1.6) * 0.05)

    const s = stage.project(this.position, this.v)
    const visible = mode === 'network' && s.depth > 1 && this.presence > 0.3
    this.button.style.visibility = visible ? 'visible' : 'hidden'
    this.button.style.opacity = visible ? '1' : '0'
    if (visible) this.button.style.transform = `translate3d(${s.x.toFixed(1)}px, ${(s.y + 26).toFixed(1)}px, 0) translateX(-50%)`
    return s
  }
}
