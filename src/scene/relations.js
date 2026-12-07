import * as THREE from 'three'
import { damp } from '../core/math.js'

const SEGMENTS = 80

/**
 * Líneas de las conexiones interactivas. Se distinguen de la trama decorativa
 * por cuentas de luz que fluyen de un nodo al otro, y por un nudo en el medio
 * (el marcador que se selecciona, en ui/relations.js).
 */
export class RelationLines {
  constructor(relations, nodesById) {
    this.group = new THREE.Group()
    const position = []
    const index = []
    for (let i = 0; i <= SEGMENTS; i++) {
      const s = position.length / 3
      position.push(i / SEGMENTS, -1, 0, i / SEGMENTS, 1, 0)
      if (i < SEGMENTS) index.push(s, s + 1, s + 2, s + 1, s + 3, s + 2)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setIndex(index)

    this.items = relations.map((relation, i) => {
      const from = nodesById.get(relation.from)
      const to = nodesById.get(relation.to)
      const uniforms = {
        uA: { value: new THREE.Vector3() },
        uB: { value: new THREE.Vector3() },
        uC: { value: new THREE.Vector3() },
        uColorA: { value: new THREE.Color(from.colors.hot) },
        uColorB: { value: new THREE.Color(to.colors.hot) },
        uTime: { value: i * 3.7 },
        uState: { value: 0 }, // 0 reposo · 0.5 cursor encima · 1 seleccionada
        uPresence: { value: 1 },
        uAspect: { value: 1 },
        uHeight: { value: 900 },
      }
      const mesh = new THREE.Mesh(geometry, this.#material(uniforms))
      mesh.frustumCulled = false
      this.group.add(mesh)
      // Curvatura perpendicular a la línea, con un poco de altura para despegarse de la trama
      const dir = to.home.clone().sub(from.home).normalize()
      const side = new THREE.Vector3(0, 1, 0).cross(dir).normalize().multiplyScalar(relation.bend)
      side.y += Math.abs(relation.bend) * 0.35
      return { relation, from, to, uniforms, mesh, side, state: 0, mid: new THREE.Vector3() }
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
        uniform vec3 uA, uB, uC; uniform float uAspect, uHeight, uState;
        varying float vT; varying float vSide; varying float vFade;
        vec3 curve(float t){ return mix(mix(uA, uB, t), mix(uB, uC, t), t); }
        void main(){
          float t = position.x;
          vec4 a = projectionMatrix * viewMatrix * vec4(curve(t), 1.);
          vec4 b = projectionMatrix * viewMatrix * vec4(curve(min(t + .01, 1.) - (t > .99 ? .01 : 0.)), 1.);
          vec2 sa = a.xy / max(a.w, .01), sb = b.xy / max(b.w, .01);
          vec2 d = (sb - sa) * vec2(uAspect, 1.);
          if (t > .99) d = -d;
          d = length(d) > 1e-6 ? normalize(d) : vec2(1., 0.);
          vec2 n = vec2(-d.y / uAspect, d.x);
          float px = max((.05 + .03 * uState) * projectionMatrix[1][1] / max(a.w, .01), 2. / uHeight);
          a.xy += n * position.y * px * a.w;
          vT = t; vSide = position.y;
          vFade = smoothstep(2., 8., a.w);
          gl_Position = a;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorA, uColorB; uniform float uTime, uState, uPresence;
        varying float vT; varying float vSide; varying float vFade;
        void main(){
          float across = 1. - abs(vSide);
          // Hilo fino continuo y cuentas de luz que viajan de un nodo al otro
          float thread = smoothstep(.55, .95, across) * (.22 + .3 * uState);
          float f = fract(vT * 22. - uTime * .35);
          float bead = (1. - smoothstep(0., .22, abs(f - .5))) * pow(max(across, 0.), 1.5);
          float ends = smoothstep(0., .06, vT) * (1. - smoothstep(.94, 1., vT));
          vec3 c = mix(uColorA, uColorB, vT);
          float light = thread + bead * (.45 + 1.1 * uState);
          gl_FragColor = vec4(c * light * 1.3, ends * vFade * uPresence);
        }`,
    })
  }

  /** Punto medio de la curva (donde va el marcador), en coordenadas de la escena. */
  midpoint(index) {
    return this.items[index].mid
  }

  /** selectedId: relación seleccionada · hoverId: bajo el cursor · presence: 0 a 1 */
  update(dt, { selectedId, hoverId, presence, aspect, height, motion }) {
    for (const item of this.items) {
      const u = item.uniforms
      const id = item.relation.id
      const target = id === selectedId ? 1 : id === hoverId ? 0.5 : 0
      item.state = damp(item.state, target, 5, dt)
      u.uState.value = item.state
      u.uPresence.value = damp(u.uPresence.value, presence, 2.6, dt)
      u.uTime.value += dt * motion * (1 + item.state)
      u.uA.value.copy(item.from.position)
      u.uC.value.copy(item.to.position)
      u.uB.value.copy(item.from.position).lerp(item.to.position, 0.5).add(item.side)
      // Punto medio de una curva cuadrática: A/4 + B/2 + C/4
      item.mid.copy(u.uA.value).multiplyScalar(0.25).addScaledVector(u.uB.value, 0.5).addScaledVector(u.uC.value, 0.25)
      u.uAspect.value = aspect
      u.uHeight.value = height
      item.mesh.visible = u.uPresence.value > 0.01
    }
  }
}
