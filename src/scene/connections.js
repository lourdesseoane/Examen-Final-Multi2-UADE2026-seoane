import * as THREE from 'three'
import { damp, seeded } from '../core/math.js'
import { noise } from './glsl.js'

const SEGMENTS = 96
const STRANDS = 4

/** Geometría común: varias cintas que el shader ubica sobre la curva. */
function createStrands() {
  const position = []
  const strand = []
  const index = []
  for (let s = 0; s < STRANDS; s++) {
    for (let i = 0; i <= SEGMENTS; i++) {
      const start = position.length / 3
      position.push(i / SEGMENTS, -1, 0, i / SEGMENTS, 1, 0)
      strand.push(s, s)
      if (i < SEGMENTS) index.push(start, start + 1, start + 2, start + 1, start + 3, start + 2)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('aStrand', new THREE.Float32BufferAttribute(strand, 1))
  geometry.setIndex(index)
  return geometry
}

/** Conexiones: haces de filamentos curvos por los que viajan pulsos de luz. */
export class Connections {
  constructor(links, nodesById) {
    this.group = new THREE.Group()
    const geometry = createStrands()
    const random = seeded(91)

    this.items = links.map(([fromId, toId, weight, bend]) => {
      const from = nodesById.get(fromId)
      const to = nodesById.get(toId)
      const direction = to.home.clone().sub(from.home).normalize()
      const side = new THREE.Vector3(random() - 0.5, 1, random() - 0.5)
        .cross(direction)
        .normalize()
      const uniforms = {
        uA: { value: new THREE.Vector3() },
        uB: { value: new THREE.Vector3() },
        uC: { value: new THREE.Vector3() },
        uColorA: { value: new THREE.Color(from.colors.main) },
        uColorB: { value: new THREE.Color(to.colors.main) },
        uGlow: { value: weight * 0.5 },
        uTime: { value: 0 },
        uSeed: { value: random() * 40 },
        uAspect: { value: 1 },
        uHeight: { value: 900 },
      }
      const mesh = new THREE.Mesh(geometry, this.#material(uniforms))
      mesh.frustumCulled = false
      this.group.add(mesh)
      return { from, to, weight, uniforms, mesh, offset: side.multiplyScalar(bend), time: random() * 20 }
    })
  }

  #material(uniforms) {
    return new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${noise}
        uniform vec3 uA, uB, uC; uniform float uTime, uSeed, uAspect, uHeight, uGlow;
        attribute float aStrand;
        varying float vT; varying float vSide; varying float vStrand; varying float vFade;
        vec3 curve(float t){
          vec3 p = mix(mix(uA, uB, t), mix(uB, uC, t), t);
          float body = sin(t * 3.14159);
          float k = uSeed + aStrand * 9.3;
          vec3 wander = vec3(
            noise3(vec3(t * 2.6, k, uTime * .12)),
            noise3(vec3(t * 2.6, k + 5., uTime * .12)),
            noise3(vec3(t * 2.6, k + 11., uTime * .12))) - .5;
          return p + wander * body * (.35 + aStrand * .42);
        }
        void main(){
          float t = position.x;
          vec4 a = projectionMatrix * viewMatrix * vec4(curve(t), 1.);
          vec4 b = projectionMatrix * viewMatrix * vec4(curve(t + .004), 1.);
          vec2 sa = a.xy / max(a.w, .01), sb = b.xy / max(b.w, .01);
          vec2 d = (sb - sa) * vec2(uAspect, 1.);
          d = length(d) > 1e-6 ? normalize(d) : vec2(1., 0.);
          vec2 n = vec2(-d.y / uAspect, d.x);
          // Grosor en perspectiva, con un mínimo en píxeles para que no parpadee
          float world = (aStrand < .5 ? .05 : .022) * (1. + uGlow * .5);
          float px = max(world * projectionMatrix[1][1] / max(a.w, .01), 1.7 / uHeight);
          a.xy += n * position.y * px * a.w;
          vT = t; vSide = position.y; vStrand = aStrand;
          vFade = smoothstep(.4, 3., a.w) * mix(1., .4, smoothstep(22., 46., a.w));
          gl_Position = a;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorA, uColorB; uniform float uGlow, uTime, uSeed;
        varying float vT; varying float vSide; varying float vStrand; varying float vFade;
        float pulse(float offset, float speed, float tail){
          float p = fract(uTime * speed + offset + uSeed);
          float d = p - vT;
          // max() evita exp() de números enormes, que en algunas placas da NaN
          return step(0., d) * exp(-max(d, 0.) * tail);
        }
        void main(){
          float profile = pow(max(1. - abs(vSide), 0.), 1.4);
          float ends = smoothstep(0., .07, vT) * (1. - smoothstep(.93, 1., vT));
          vec3 c = mix(uColorA, uColorB, smoothstep(.15, .85, vT));
          float light = (vStrand < .5 ? .5 : .22);
          light += pulse(vStrand * .37, .07 + vStrand * .017, 26.) * (vStrand < 1.5 ? 1.5 : .6);
          c = mix(c, vec3(1.), pulse(vStrand * .37, .07 + vStrand * .017, 90.) * .5);
          gl_FragColor = vec4(c * light * (.35 + uGlow * 1.2), profile * ends * vFade * smoothstep(0., .12, uGlow));
        }`,
    })
  }

  /**
   * focusId: nodo enfocado; sus conexiones se intensifican.
   * presence: 1 en la red, 0 dentro de un nodo.
   */
  update(dt, { focusId, presence, aspect, height, motion }) {
    for (const item of this.items) {
      const { from, to, uniforms: u } = item
      const active = focusId && (from.id === focusId || to.id === focusId)
      const level = active ? 1.15 : focusId ? item.weight * 0.3 : item.weight * 0.5
      u.uGlow.value = damp(u.uGlow.value, level * presence, 3, dt)
      item.time += dt * (active ? 2 : 1) * motion
      u.uTime.value = item.time
      u.uA.value.copy(from.position)
      u.uC.value.copy(to.position)
      u.uB.value.copy(from.position).lerp(to.position, 0.5).add(item.offset)
      u.uAspect.value = aspect
      u.uHeight.value = height
      item.mesh.visible = u.uGlow.value > 0.01
    }
  }
}
