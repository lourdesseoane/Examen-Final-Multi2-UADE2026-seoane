import * as THREE from 'three'
import { base } from '../config/palette.js'
import { damp, seeded } from '../core/math.js'
import { noise } from './glsl.js'

/** Fondo con nebulosa, polvo en suspensión y espacio interior de los nodos. */
export class Atmosphere {
  constructor(sharedUniforms) {
    this.group = new THREE.Group()
    this.tint = { color: new THREE.Color(base.petrol), amount: 0 }
    this.reveal = 0
    this.targetReveal = 0
    this.energy = 0.4

    this.uniforms = {
      uTime: { value: 0 },
      uAbyss: { value: new THREE.Color(base.abyss) },
      uPetrol: { value: new THREE.Color(base.petrol) },
      uViolet: { value: new THREE.Color(base.violet) },
      uDust: { value: new THREE.Color(base.dust) },
      uTint: { value: new THREE.Color(base.petrol) },
      uTintAmount: { value: 0 },
      uPixels: sharedUniforms.uPixels,
    }

    this.sky = this.#createSky()
    this.dust = this.#createDust()
    this.chamber = this.#createChamber()
    this.group.add(this.sky, this.dust, this.chamber)
  }

  #createSky() {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(80, 48, 32),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main(){
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          }`,
        fragmentShader: /* glsl */ `
          ${noise}
          uniform float uTime, uTintAmount;
          uniform vec3 uAbyss, uPetrol, uViolet, uTint;
          varying vec3 vDir;
          void main(){
            vec3 d = normalize(vDir);
            vec3 q = d * 2.1 + vec3(0., uTime * .008, uTime * .005);
            float warp = fbm(q + fbm(q * 1.4) * 1.3);
            float petrol = smoothstep(.34, .78, warp) * smoothstep(1., -.5, d.y * .9 + d.x * .35);
            float violet = smoothstep(.36, .8, fbm(q * 1.25 + 8.)) * smoothstep(-.85, .75, d.y * .6 + d.x * .8);
            vec3 c = uAbyss;
            c += uPetrol * petrol * .95;
            c += uViolet * violet * .85;
            vec3 tinted = uAbyss * .6 + uTint * (.1 + smoothstep(.25, .8, warp) * .85);
            c = mix(c, tinted, uTintAmount);
            gl_FragColor = vec4(c, 1.);
          }`,
      }),
    )
    sky.renderOrder = -10
    sky.frustumCulled = false
    return sky
  }

  #createDust() {
    const count = 2600
    const random = seeded(3)
    const position = new Float32Array(count * 3)
    const seed = new Float32Array(count * 2)
    for (let i = 0; i < count; i++) {
      position.set(
        [(random() - 0.5) * 58, (random() - 0.5) * 38, (random() - 0.5) * 62],
        i * 3,
      )
      seed.set([random(), random()], i * 2)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2))
    const dust = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          uniform float uTime, uPixels;
          attribute vec2 aSeed;
          varying float vAlpha;
          void main(){
            vec3 p = position;
            float k = aSeed.x * 6.283;
            p += vec3(sin(uTime * .11 + k), sin(uTime * .09 + k * 2.), cos(uTime * .1 + k)) * .9;
            vec4 mv = viewMatrix * vec4(p, 1.);
            float dist = -mv.z;
            float size = mix(.018, .075, pow(aSeed.y, 4.));
            gl_PointSize = clamp(size * uPixels / max(dist, .1), 1., 22.);
            float twinkle = .6 + .4 * sin(uTime * (.4 + aSeed.x) + k * 3.);
            // Se apaga muy cerca de la cámara y en la distancia
            vAlpha = twinkle * smoothstep(1.5, 5., dist) * (1. - smoothstep(22., 52., dist)) * mix(.3, .85, aSeed.y);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uDust, uTint; uniform float uTintAmount;
          varying float vAlpha;
          void main(){
            float d = length(gl_PointCoord - .5);
            vec3 c = mix(uDust, uTint * 3. + .12, uTintAmount * .8);
            gl_FragColor = vec4(c, smoothstep(.5, .0, d) * vAlpha);
          }`,
      }),
    )
    dust.frustumCulled = false
    return dust
  }

  /** Envolvente que crece desde el nodo al entrar. Cada nodo tiene su trama. */
  #createChamber() {
    this.chamberUniforms = {
      uTime: this.uniforms.uTime,
      uReveal: { value: 0 },
      uKind: { value: 0 },
      uEnergy: { value: 0 },
      uForward: { value: new THREE.Vector3(0, 0, -1) },
      uMain: { value: new THREE.Color() },
      uHot: { value: new THREE.Color() },
    }
    const chamber = new THREE.Mesh(
      new THREE.IcosahedronGeometry(17, 24),
      new THREE.ShaderMaterial({
        uniforms: this.chamberUniforms,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main(){
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          }`,
        fragmentShader: /* glsl */ `
          ${noise}
          uniform float uTime, uReveal, uEnergy; uniform int uKind;
          uniform vec3 uForward, uMain, uHot;
          varying vec3 vDir;

          float iso(float v, float n){
            float f = abs(fract(v * n) - .5);
            float w = max(fwidth(v * n), 1e-4);
            return smoothstep(.5 - w * 1.6, .5, f);
          }
          void main(){
            vec3 d = normalize(vDir);
            float t = uTime * (.05 + .07 * uEnergy);
            float lines = 0., glow = 0.;

            if (uKind == 0) {            // cocina: vapor que asciende
              float f = fbm(d * 2.2 - vec3(0., t * 1.4, 0.));
              lines = iso(f, 9.) * .55; glow = smoothstep(.45, .8, f);
            } else if (uKind == 1) {     // mapping: grilla proyectada
              vec2 g = vec2(atan(d.x, -d.z) * 3.82, asin(clamp(d.y, -1., 1.)) * 3.82);
              lines = max(iso(g.x + .5, 1.), iso(g.y + .5, 1.)) * .55;
              vec2 cell = floor(g);
              float on = step(.8, hash13(vec3(cell, floor(t * 5. + hash13(vec3(cell, 1.)) * 4.))));
              glow = on * .5;
            } else if (uKind == 2) {     // emociones: color que se derrama y ondas que laten
              // Manchas de color que se funden entre sí (ruido deformado, sin curvas de nivel)
              vec3 q = d * 1.4 + vec3(t * .6, -t * .35, t * .45);
              float w = fbm(q);
              float wash = fbm(d * 2.1 + vec3(w * 2.2, -w * 1.6, w * 1.3) - t * .3);
              glow = smoothstep(.36, .72, wash);
              // Ondas que se expanden desde tres centros que derivan frente a la cámara:
              // deformadas y entrecortadas, como ondas sobre tinta (no círculos perfectos)
              vec3 side = normalize(cross(uForward, vec3(0., 1., 0.)));
              vec3 up = cross(side, uForward);
              float wobble = (noise3(d * 3.2 + t * .8) - .5) * .16;
              float breaks = smoothstep(.3, .65, noise3(d * 5.5 - t * .5));
              for (int i = 0; i < 3; i++) {
                float k = float(i);
                vec3 o = normalize(uForward + side * sin(t * .8 + k * 2.4) * .75 + up * cos(t * .6 + k * 1.9) * .45);
                float a = acos(clamp(dot(d, o), -1., 1.));
                lines = max(lines, iso(a + wobble - t * 1.5 - k * .07, 4.) * exp(-a * 2.2));
              }
              lines *= .85 * breaks;
            } else if (uKind == 3) {     // herramientas: trama de puntos
              vec2 g = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1., 1.))) * 14.;
              float wave = fbm(d * 2. + t);
              float r = length(fract(g) - .5);
              float size = .02 + smoothstep(.45, .75, wave) * .09;
              lines = (1. - smoothstep(size, size + .03, r)) * smoothstep(1., .7, abs(d.y)) * .75;
              glow = wave * .2;
            } else if (uKind == 4) {     // reflexión: órbitas y su espejo
              float a = acos(clamp(dot(d, normalize(vec3(.25, .9, -.35))), -1., 1.));
              lines = iso(a + noise3(d * 1.6 + t) * .12, 8.) * .6;
              glow = pow(max(1. - abs(d.y), 0.), 8.) * .35;
            } else {                     // laboratorio: caleidoscopio que gira lentamente
              vec2 g = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1., 1.)));
              // El ángulo se pliega en seis gajos espejados
              float fold = abs(mod(g.x * 6. / 3.14159 + t * .8, 2.) - 1.);
              float k = fbm(vec3(fold * 1.6, g.y * 2.4, t * 3.));
              float bands = sin(k * 14. + fold * 4. + t * 5.) * .5 + .5;
              lines = iso(k + fold * .35, 5.) * .4;
              glow = pow(bands, 4.) * .45;
            }

            // Se revela desde el nodo hacia los costados
            float ang = acos(clamp(dot(d, uForward), -1., 1.)) / 3.14159;
            float edge = uReveal * 1.35;
            float mask = smoothstep(edge, edge - .3, ang);
            float front = exp(-pow((ang - edge + .12) * 14., 2.)) * (1. - uReveal) * smoothstep(0., .1, uReveal);
            // El laboratorio y TP3 mezclan sus dos colores; los demás usan solo el principal
            vec3 c = mix(uMain, uHot, (uKind == 5 || uKind == 2) ? glow : 0.) * (lines * .34 + glow * .16) * (1. + .35 * uEnergy);
            c *= mask;
            c += mix(uMain, uHot, .5) * front * (.3 + lines);
            gl_FragColor = vec4(c, smoothstep(0., .08, uReveal));
          }`,
      }),
    )
    chamber.visible = false
    chamber.frustumCulled = false
    chamber.renderOrder = -5
    return chamber
  }

  /** Prepara el interior de un nodo. `forward` apunta desde la cámara al nodo. */
  openChamber(node, kind, forward) {
    const u = this.chamberUniforms
    this.chamber.position.copy(node.home)
    u.uKind.value = kind
    u.uForward.value.copy(forward)
    u.uMain.value.set(node.colors.main)
    u.uHot.value.set(node.colors.hot)
    this.chamberHotTarget = null
    this.reveal = 0
    this.targetReveal = 1
  }

  closeChamber() {
    this.targetReveal = 0
  }

  /** Tiñe el ambiente. amount 0 = paleta base, 1 = color pleno. */
  setTint(color, amount) {
    if (color) this.tint.color.set(color)
    this.tint.amount = amount
  }

  /** Cambia solo el color de la trama interior. */
  setChamberColor(color) {
    this.chamberTarget = color ? new THREE.Color(color) : null
  }

  /** Colores principal y secundario de la trama interior (laboratorio). */
  setChamberColors(main, hot) {
    this.chamberTarget = new THREE.Color(main)
    this.chamberHotTarget = new THREE.Color(hot)
  }

  update(dt, camera, motion) {
    const u = this.uniforms
    u.uTime.value += dt * motion
    const k = 1 - Math.exp(-1.5 * dt)
    u.uTint.value.lerp(this.tint.color, k)
    u.uTintAmount.value = damp(u.uTintAmount.value, this.tint.amount, 1.6, dt)
    this.sky.position.copy(camera.position)

    const c = this.chamberUniforms
    if (this.chamberTarget) c.uMain.value.lerp(this.chamberTarget, k)
    if (this.chamberHotTarget) c.uHot.value.lerp(this.chamberHotTarget, k)
    this.reveal = damp(this.reveal, this.targetReveal, this.targetReveal ? 1.15 : 3, dt)
    c.uReveal.value = this.reveal
    c.uEnergy.value = damp(c.uEnergy.value, this.energy, 1.5, dt)
    this.chamber.visible = this.reveal > 0.01
  }
}
