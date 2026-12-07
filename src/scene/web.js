import * as THREE from 'three'
import { base } from '../config/palette.js'
import { web as settings } from '../config/settings.js'
import { damp, seeded } from '../core/math.js'

const SEGMENTS = 20

/**
 * Trama secundaria: ramas que salen de los nodos principales, se bifurcan,
 * se cruzan y siguen más allá, hacia puntos pequeños que no son interactivos.
 * Todo se dibuja en una sola llamada; el shader ubica cada tramo.
 */
export class Web {
  constructor(nodes, links = []) {
    this.nodes = nodes
    this.group = new THREE.Group()
    this.presence = 1
    const random = seeded(settings.seed)
    const { points, edges } = grow(nodes, random, links)
    this.points = points
    this.edges = edges

    this.uniforms = {
      uTime: { value: 0 },
      uPresence: { value: 1 },
      uFocus: { value: -1 },
      uFocusLevel: { value: 0 },
      uNodes: { value: nodes.map((n) => n.position.clone()) },
      uAspect: { value: 1 },
      uHeight: { value: 900 },
      uPixels: { value: 1000 },
      // Onda de energía (al abrir el laboratorio): origen y radio, e intensidad
      uWave: { value: new THREE.Vector4(0, 0, 0, -100) },
      uWaveAmp: { value: 0 },
    }
    this.lines = this.#createLines(random)
    this.dots = this.#createDots(random)
    this.group.add(this.lines, this.dots)
  }

  /* Cada extremo puede estar anclado a un nodo principal (que flota) o fijo en el espacio. */
  #createLines(random) {
    const count = this.edges.length * (SEGMENTS + 1) * 2
    const a = new Float32Array(count * 3)
    const b = new Float32Array(count * 3)
    const c = new Float32Array(count * 3)
    const link = new Float32Array(count * 2)
    const tside = new Float32Array(count * 2)
    const style = new Float32Array(count * 4)
    const colorA = new Float32Array(count * 3)
    const colorB = new Float32Array(count * 3)
    const owner = new Float32Array(count)
    const wavy = new Float32Array(count)
    const index = []
    const tmp = new THREE.Color()

    let v = 0
    this.edges.forEach((edge) => {
      const from = this.points[edge.from]
      const to = this.points[edge.to]
      const control = from.position.clone().lerp(to.position, 0.5).add(edge.bend)
      const pulse = random() < settings.pulseChance ? 1 : 0
      for (let i = 0; i <= SEGMENTS; i++) {
        for (const side of [-1, 1]) {
          a.set(from.anchor ? from.offset.toArray() : from.position.toArray(), v * 3)
          c.set(to.anchor ? to.offset.toArray() : to.position.toArray(), v * 3)
          b.set(control.toArray(), v * 3)
          link.set([from.anchor ? from.node : -1, to.anchor ? to.node : -1], v * 2)
          tside.set([i / SEGMENTS, side], v * 2)
          style.set([edge.width, edge.light, edge.speed * pulse, edge.seed], v * 4)
          colorA.set(tmp.set(from.color).toArray(), v * 3)
          colorB.set(tmp.set(to.color).toArray(), v * 3)
          owner[v] = edge.owner
          wavy[v] = edge.wavy ?? 0
          v++
        }
        if (i < SEGMENTS) {
          const s = v - 2
          index.push(s, s + 1, s + 2, s + 1, s + 3, s + 2)
        }
      }
    })

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(a, 3))
    geometry.setAttribute('aControl', new THREE.BufferAttribute(b, 3))
    geometry.setAttribute('aEnd', new THREE.BufferAttribute(c, 3))
    geometry.setAttribute('aLink', new THREE.BufferAttribute(link, 2))
    geometry.setAttribute('aT', new THREE.BufferAttribute(tside, 2))
    geometry.setAttribute('aStyle', new THREE.BufferAttribute(style, 4))
    geometry.setAttribute('aColorA', new THREE.BufferAttribute(colorA, 3))
    geometry.setAttribute('aColorB', new THREE.BufferAttribute(colorB, 3))
    geometry.setAttribute('aOwner', new THREE.BufferAttribute(owner, 1))
    geometry.setAttribute('aWavy', new THREE.BufferAttribute(wavy, 1))
    geometry.setIndex(index)

    const mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          uniform vec3 uNodes[5];
          uniform float uAspect, uHeight, uFocus, uFocusLevel, uWaveAmp;
          uniform vec4 uWave;
          attribute vec3 aControl, aEnd, aColorA, aColorB;
          attribute vec2 aLink, aT;
          attribute vec4 aStyle;
          attribute float aOwner, aWavy;
          varying float vT, vSide, vFade, vLight, vSpeed, vSeed, vWave;
          varying vec3 vColor;
          vec3 endpoint(vec3 p, float link){
            if (link < 0.) return p;
            int i = int(link + .5);
            // p guarda la salida desde el centro del nodo
            for (int k = 0; k < 5; k++) if (k == i) return uNodes[k] + p;
            return p;
          }
          // Curva suave; los tramos "ondulados" serpentean un poco alrededor de ella
          vec3 curve(vec3 a, vec3 b, vec3 c, float t){
            vec3 p = mix(mix(a, b, t), mix(b, c, t), t);
            if (aWavy > 0.) {
              vec3 ac = c - a;
              vec3 side = cross(ac, abs(ac.y) > .9 * length(ac) ? vec3(1., 0., 0.) : vec3(0., 1., 0.));
              side = length(side) > 1e-5 ? normalize(side) : vec3(1., 0., 0.);
              float wave = sin(t * aWavy * 6.2832 + aStyle.w * 40.) * sin(t * 3.14159);
              p += side * wave * length(ac) * .05;
            }
            return p;
          }
          void main(){
            vec3 A = endpoint(position, aLink.x);
            vec3 C = endpoint(aEnd, aLink.y);
            float t = aT.x;
            vec3 world = curve(A, aControl, C, t);
            // La onda ilumina la trama a medida que se aleja del origen
            vWave = uWaveAmp * exp(-pow((distance(world, uWave.xyz) - uWave.w) / 2.2, 2.));
            vec4 p = projectionMatrix * viewMatrix * vec4(world, 1.);
            vec4 q = projectionMatrix * viewMatrix * vec4(curve(A, aControl, C, min(t + .01, 1.) - (t > .99 ? .01 : 0.)), 1.);
            vec2 sp = p.xy / max(p.w, .01), sq = q.xy / max(q.w, .01);
            vec2 d = (sq - sp) * vec2(uAspect, 1.);
            if (t > .99) d = -d;
            d = length(d) > 1e-6 ? normalize(d) : vec2(1., 0.);
            vec2 n = vec2(-d.y / uAspect, d.x);
            float px = max(aStyle.x * projectionMatrix[1][1] / max(p.w, .01), 1.1 / uHeight);
            p.xy += n * aT.y * px * p.w;
            vT = t; vSide = aT.y; vSeed = aStyle.w; vSpeed = aStyle.z;
            float focus = uFocus >= 0. && abs(aOwner - uFocus) < .5 ? uFocusLevel : 0.;
            vLight = aStyle.y * (1. + focus * 1.6) * (uFocus >= 0. && focus == 0. ? mix(1., .55, uFocusLevel) : 1.);
            vColor = mix(aColorA, aColorB, t);
            // Lejos se apaga; muy cerca, también: así no compite con los nodos
            vFade = smoothstep(3., 12., p.w) * (1. - smoothstep(34., 66., p.w) * .75);
            gl_Position = p;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime, uPresence;
          varying float vT, vSide, vFade, vLight, vSpeed, vSeed, vWave;
          varying vec3 vColor;
          void main(){
            float profile = pow(max(1. - abs(vSide), 0.), 1.6);
            float ends = smoothstep(0., .04, vT) * (1. - smoothstep(.96, 1., vT));
            float light = vLight + vWave * 3.;
            if (vSpeed > 0.) {
              float head = fract(uTime * vSpeed + vSeed);
              float d = head - vT;
              light += step(0., d) * exp(-max(d, 0.) * 32.) * 1.4;
            }
            gl_FragColor = vec4(vColor * light, profile * ends * vFade * uPresence);
          }`,
      }),
    )
    mesh.frustumCulled = false
    return mesh
  }

  /* Puntos de la trama: los cruces y extremos, algunos con un pequeño brillo propio. */
  #createDots(random) {
    const free = this.points.filter((p) => !p.anchor)
    const position = new Float32Array(free.length * 3)
    const data = new Float32Array(free.length * 2)
    const color = new Float32Array(free.length * 3)
    const tmp = new THREE.Color()
    free.forEach((p, i) => {
      position.set(p.position.toArray(), i * 3)
      // Los cruces (puntos donde llegan varias líneas) se ven más grandes
      const junction = 1 + settings.junction * Math.min(Math.max((p.degree ?? 1) - 1, 0), 4)
      data.set([p.size * junction, random()], i * 2)
      color.set(tmp.set(p.color).toArray(), i * 3)
    })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('aData', new THREE.BufferAttribute(data, 2))
    geometry.setAttribute('aColor', new THREE.BufferAttribute(color, 3))
    const dots = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          uniform float uTime, uPixels;
          attribute vec2 aData;
          attribute vec3 aColor;
          varying vec3 vColor; varying float vAlpha;
          void main(){
            vec4 mv = modelViewMatrix * vec4(position, 1.);
            float dist = -mv.z;
            float twinkle = .7 + .3 * sin(uTime * (.5 + aData.y) + aData.y * 40.);
            gl_PointSize = clamp(aData.x * uPixels / max(dist, .1), 1.5, 30.);
            vColor = aColor;
            vAlpha = twinkle * smoothstep(.8, 4., dist) * (1. - smoothstep(34., 66., dist) * .8);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uPresence;
          varying vec3 vColor; varying float vAlpha;
          void main(){
            float d = length(gl_PointCoord - .5) * 2.;
            float core = 1. - smoothstep(.18, .32, d);
            float glow = pow(max(1. - d, 0.), 3.) * .45;
            gl_FragColor = vec4(mix(vColor, vec3(1.), core * .5), (core + glow) * vAlpha * uPresence);
          }`,
      }),
    )
    dots.frustumCulled = false
    return dots
  }

  /** Onda de energía que recorre la trama desde un punto. */
  wave(origin) {
    this.uniforms.uWave.value.set(origin.x, origin.y, origin.z, 0)
    this.uniforms.uWaveAmp.value = 1
  }

  update(dt, { focusIndex, presence, aspect, height, pixels, motion }) {
    const u = this.uniforms
    u.uTime.value += dt * motion
    u.uWave.value.w += dt * 22
    u.uWaveAmp.value = Math.max(0, u.uWaveAmp.value - dt * 0.45)
    this.presence = damp(this.presence, presence, 2.4, dt)
    u.uPresence.value = this.presence
    if (focusIndex >= 0) u.uFocus.value = focusIndex
    u.uFocusLevel.value = damp(u.uFocusLevel.value, focusIndex >= 0 ? 1 : 0, 3, dt)
    this.nodes.forEach((n, i) => u.uNodes.value[i].copy(n.position))
    u.uAspect.value = aspect
    u.uHeight.value = height
    u.uPixels.value = pixels
    this.group.visible = this.presence > 0.01
  }
}

/* ───────── Generación de la trama ───────── */

const randomUnit = (random) => {
  const z = random() * 2 - 1
  const a = random() * Math.PI * 2
  const r = Math.sqrt(1 - z * z)
  return new THREE.Vector3(Math.cos(a) * r, z, Math.sin(a) * r)
}

function grow(nodes, random, links) {
  const s = settings
  const points = []
  const edges = []
  const centroid = nodes.reduce((sum, n) => sum.add(n.home), new THREE.Vector3()).divideScalar(nodes.length)
  const neutral = new THREE.Color(base.dust)
  const tint = (node, amount) => '#' + neutral.clone().lerp(new THREE.Color(node.colors.main), amount).getHexString()

  const addPoint = (position, { node, size, color }) =>
    points.push({ position, node, size, color, anchor: false }) - 1

  // Salida desde la superficie de un nodo principal: el extremo flota con el nodo
  const anchorOf = (node, direction) => {
    const offset = direction.clone().multiplyScalar(node.data.radius * 1.05)
    return points.push({ position: node.home.clone().add(offset), offset, node: node.index, anchor: true, color: node.colors.main }) - 1
  }

  const addEdge = (from, to, owner, { straight = random() < s.straightChance, light, width } = {}) => {
    const A = points[from].position
    const C = points[to].position
    const length = A.distanceTo(C)
    const side = randomUnit(random).cross(C.clone().sub(A)).normalize()
    const bend = straight ? new THREE.Vector3() : side.multiplyScalar(length * (0.12 + random() * 0.3))
    // Tramos rectos, curvas suaves y algunos que ondulan de forma irregular
    const wavy = !straight && random() < s.wavyChance ? 1.5 + random() * 2.5 : 0
    edges.push({
      from,
      to,
      owner,
      bend,
      wavy,
      width: width ?? s.width[0] + Math.pow(random(), 2.2) * (s.width[1] - s.width[0]),
      light: light ?? s.light[0] + Math.pow(random(), 1.8) * (s.light[1] - s.light[0]),
      speed: s.speed[0] + random() * (s.speed[1] - s.speed[0]),
      seed: random(),
    })
  }

  // 1. Ramas que nacen en cada nodo y se alejan, bifurcándose
  const branch = (node, start, direction, steps, depth) => {
    let prev = start
    let position = points[start].position.clone()
    const dir = direction.clone()
    for (let k = 0; k < steps; k++) {
      dir.add(randomUnit(random).multiplyScalar(s.wander)).normalize()
      const length = s.step[0] + random() * (s.step[1] - s.step[0]) * (1 + depth * 0.3)
      position = position.clone().addScaledVector(dir, length)
      const away = k / steps
      const id = addPoint(position, {
        node: node.index,
        size: s.dot[0] + Math.pow(random(), 3) * (s.dot[1] - s.dot[0]),
        color: tint(node, 0.75 - away * 0.5 - depth * 0.15),
      })
      addEdge(prev, id, node.index, {
        light: (s.light[0] + random() * (s.light[1] - s.light[0])) * (1 - away * 0.45) * (depth ? 0.75 : 1),
      })
      if (depth < 2 && random() < s.forkChance) {
        const fork = dir.clone().add(randomUnit(random).multiplyScalar(1.1)).normalize()
        branch(node, id, fork, Math.max(1, steps - k - 1), depth + 1)
      }
      prev = id
    }
  }

  for (const node of nodes) {
    const out = node.home.clone().sub(centroid).normalize()
    const count = s.branches[0] + Math.floor(random() * (s.branches[1] - s.branches[0] + 1))
    for (let i = 0; i < count; i++) {
      const direction = out.clone().multiplyScalar(0.9).add(randomUnit(random)).normalize()
      branch(node, anchorOf(node, direction), direction, s.steps[0] + Math.floor(random() * (s.steps[1] - s.steps[0] + 1)), 0)
    }
  }

  // 2. Cruces entre ramas de distintos nodos
  const free = points.map((p, i) => i).filter((i) => !points[i].anchor)
  for (const i of free) {
    if (random() > s.crossChance) continue
    let best = -1
    let bestDistance = s.crossReach
    for (const j of free) {
      if (j === i || points[j].node === points[i].node) continue
      const d = points[i].position.distanceTo(points[j].position)
      if (d < bestDistance) [best, bestDistance] = [j, d]
    }
    if (best >= 0) addEdge(i, best, -1, { light: s.light[0] * 1.2 })
  }

  // 2b. Afluentes: ramas que desembocan a lo largo de las conexiones principales,
  // para que la trama y las conexiones entre nodos formen una sola red
  const byId = new Map(nodes.map((n) => [n.id, n]))
  for (const [fromId, toId] of links) {
    const a = byId.get(fromId)
    const b = byId.get(toId)
    if (!a || !b) continue
    const mix = new THREE.Color(a.colors.main).lerp(new THREE.Color(b.colors.main), 0.5)
    for (let k = 0; k < s.tributaries; k++) {
      const t = 0.2 + 0.6 * random()
      const at = a.home.clone().lerp(b.home, t).add(randomUnit(random).multiplyScalar(0.5))
      const id = addPoint(at, { node: -1, size: s.dot[0] * 1.2, color: '#' + mix.getHexString() })
      let best = -1
      let bestDistance = s.crossReach * 1.4
      for (const j of free) {
        const d = at.distanceTo(points[j].position)
        if (d < bestDistance && d > 1) [best, bestDistance] = [j, d]
      }
      if (best >= 0) addEdge(best, id, -1, { straight: false, light: s.light[0] * 1.1 })
    }
  }

  // 3. Puntos sueltos en el espacio, unidos a la trama más cercana
  for (let i = 0; i < s.strays; i++) {
    const p = new THREE.Vector3(
      (random() - 0.5) * s.extent[0],
      (random() - 0.5) * s.extent[1],
      (random() - 0.5) * s.extent[2] - 4,
    )
    const id = addPoint(p, { node: -1, size: s.dot[0] + random() * s.dot[0], color: base.dust })
    let best = -1
    let bestDistance = Infinity
    for (const j of free) {
      const d = p.distanceTo(points[j].position)
      if (d < bestDistance) [best, bestDistance] = [j, d]
    }
    if (best >= 0 && bestDistance < s.crossReach * 1.6) addEdge(id, best, -1, { light: s.light[0] * 0.6 })
  }

  // 4. Líneas largas y rectas que atraviesan todo, más allá de la red
  for (let i = 0; i < s.longLines; i++) {
    const node = nodes[Math.floor(random() * nodes.length)]
    const dir = randomUnit(random)
    dir.y *= 0.4
    dir.normalize()
    const through = node.home.clone().add(randomUnit(random).multiplyScalar(node.data.radius * 2.5))
    const reach = 14 + random() * 14
    const a = addPoint(through.clone().addScaledVector(dir, -reach), { node: -1, size: s.dot[0], color: base.dust })
    const b = addPoint(through.clone().addScaledVector(dir, reach), { node: -1, size: s.dot[0], color: base.dust })
    addEdge(a, b, node.index, { straight: true, width: s.width[0], light: s.light[0] * 0.5 })
  }

  // Cuántas líneas llegan a cada punto (los cruces se dibujan más grandes)
  for (const e of edges) {
    points[e.from].degree = (points[e.from].degree ?? 0) + 1
    points[e.to].degree = (points[e.to].degree ?? 0) + 1
  }
  return { points, edges }
}
