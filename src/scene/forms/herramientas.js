import * as THREE from 'three'
import { lightMaterial, solidMaterial } from './shared.js'

/** Estructura modular: barras y uniones, con anillos graduados que la miden. */
export function createHerramientas(uniforms) {
  const group = new THREE.Group()
  const lattice = new THREE.Group()
  group.add(lattice)

  // Vértices y aristas únicos de un icosaedro subdividido
  const source = new THREE.IcosahedronGeometry(0.86, 1).getAttribute('position')
  const points = []
  const indexOf = (i) => {
    const p = new THREE.Vector3().fromBufferAttribute(source, i)
    const found = points.findIndex((q) => q.distanceToSquared(p) < 1e-5)
    return found >= 0 ? found : points.push(p) - 1
  }
  const edges = new Map()
  for (let i = 0; i < source.count; i += 3) {
    const t = [indexOf(i), indexOf(i + 1), indexOf(i + 2)]
    for (let k = 0; k < 3; k++) {
      const pair = [t[k], t[(k + 1) % 3]].sort((a, b) => a - b)
      edges.set(pair.join('-'), pair)
    }
  }

  const dummy = new THREE.Object3D()
  const up = new THREE.Vector3(0, 1, 0)
  const barMaterial = solidMaterial(uniforms, {
    instanced: true,
    shade: /* glsl */ `
      color = shadeSurface(n, v, uDeep, uMain, uHot);
      float pulse = smoothstep(.94, 1., sin(vPos.y * 3.2 + vPos.x * 1.7 - uTime * 1.3) * .5 + .5);
      color += uHot * pulse * (.5 + .7 * uEnergy);`,
  })

  const bars = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.014, 0.014, 1, 6),
    barMaterial,
    edges.size,
  )
  ;[...edges.values()].forEach(([a, b], i) => {
    const dir = points[b].clone().sub(points[a])
    dummy.position.copy(points[a]).addScaledVector(dir, 0.5)
    dummy.scale.set(1, dir.length(), 1)
    dummy.quaternion.setFromUnitVectors(up, dir.normalize())
    dummy.updateMatrix()
    bars.setMatrixAt(i, dummy.matrix)
  })

  const joints = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    solidMaterial(uniforms, {
      instanced: true,
      shade: /* glsl */ `
        color = shadeSurface(n, v, uDeep, uMain, uHot);
        float on = step(.62, fract(sin(vId * 12.9898) * 43758.5453));
        float blink = .5 + .5 * sin(uTime * 1.1 + vId * 1.7);
        color += uHot * on * blink * .7;`,
    }),
    points.length,
  )
  points.forEach((p, i) => {
    dummy.position.copy(p)
    dummy.scale.setScalar(i % 3 === 0 ? 0.13 : 0.075)
    dummy.quaternion.setFromUnitVectors(up, p.clone().normalize())
    dummy.updateMatrix()
    joints.setMatrixAt(i, dummy.matrix)
  })
  bars.frustumCulled = joints.frustumCulled = false
  lattice.add(bars, joints)

  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.34),
    solidMaterial(uniforms, {
      shade: /* glsl */ `
        color = shadeSurface(n, v, uDeep, uMain, uHot) * 1.15 + uMain * (.2 + .25 * uEnergy);`,
    }),
  )
  group.add(core)

  // Anillos con marcas, como un instrumento de medición
  const rings = [
    [1.14, 0.1, 72, [1.25, 0.2, 0]],
    [1.3, 0.06, 120, [0.5, 0.9, 0.3]],
    [1.46, 0.13, 48, [1.9, -0.5, 0.2]],
  ].map(([radius, width, ticks, rotation], i) => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius, radius + width, 160, 1),
      lightMaterial(
        {
          ...uniforms,
          uRing: { value: new THREE.Vector3(radius, width, ticks) },
        },
        {
          head: 'uniform vec3 uRing;',
          shade: /* glsl */ `
            float r = (length(vPos.xy) - uRing.x) / uRing.y;
            float a = atan(vPos.y, vPos.x) / 6.28318 + .5;
            float tick = 1. - smoothstep(.1, .2, abs(fract(a * uRing.z) - .5));
            float major = step(.5, fract(a * uRing.z / 8.) * 8. - 7. + .5);
            float line = 1. - smoothstep(.08, .2, r);
            float arc = smoothstep(.02, .06, a) * (1. - smoothstep(.8, .84, a));
            alpha = arc * (line * .85 + tick * step(r, mix(.5, 1., major)) * .55) * (.7 + .5 * uEnergy);
            color = mix(uMain, uHot, line * .5);`,
        },
      ),
    )
    ring.rotation.set(...rotation)
    group.add(ring)
    return { ring, speed: [0.18, -0.12, 0.08][i] }
  })

  return {
    group,
    update(dt) {
      lattice.rotation.y += dt * 0.1
      lattice.rotation.x += dt * 0.03
      core.rotation.y -= dt * 0.4
      for (const { ring, speed } of rings) ring.rotateZ(dt * speed)
    },
  }
}
