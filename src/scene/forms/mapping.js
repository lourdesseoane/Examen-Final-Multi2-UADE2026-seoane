import * as THREE from 'three'
import { seeded } from '../../core/math.js'
import { lightMaterial, solidMaterial } from './shared.js'

/** Arquitectura en miniatura sobre la que un haz proyecta patrones de luz. */
export function createMapping(uniforms) {
  const group = new THREE.Group()
  const volume = new THREE.Group()
  group.add(volume)

  const random = seeded(29)
  const boxes = []
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      const height = 0.5 + random() * 1.15
      boxes.push([x * 0.46, height / 2 - 0.8, z * 0.46, 0.43, height, 0.43])
    }
  }
  // Volúmenes que sobresalen y rompen la grilla
  boxes.push([0.72, -0.15, 0.2, 0.3, 0.34, 0.8])
  boxes.push([-0.3, 0.3, 0.74, 0.7, 0.28, 0.28])
  boxes.push([0.12, 0.98, -0.22, 0.24, 0.24, 0.24])

  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    solidMaterial(uniforms, {
      instanced: true,
      head: /* glsl */ `
        float lineAt(float x, float w){
          float f = abs(fract(x) - .5);
          return smoothstep(w, w * .35, .5 - f);
        }`,
      shade: /* glsl */ `
        color = shadeSurface(n, v, uDeep * .7, uMain * .5, uHot) * .6;

        // La luz llega en diagonal, como desde un proyector
        vec3 dir = normalize(vec3(-.6, -.25, -.75));
        vec3 right = normalize(cross(dir, vec3(0., 1., 0.)));
        vec2 p = vec2(dot(vPos, right), dot(vPos, cross(right, dir)));

        float phase = uTime * .16;
        float scene = fract(phase) ;
        float which = mod(floor(phase), 3.);
        float bars = step(.5, fract(p.x * 3. + p.y * 1.4 - uTime * .35));
        float grid = max(lineAt(p.x * 5., .1), lineAt(p.y * 5. + uTime * .25, .1));
        float rings = step(.55, fract(length(p - vec2(.1, .1)) * 4. - uTime * .5));
        float pattern = which < .5 ? bars : (which < 1.5 ? grid : rings);

        // Barrido que cambia de un patrón a otro
        float sweep = smoothstep(.0, .1, scene) * (1. - smoothstep(.9, 1., scene));
        float lit = smoothstep(-.25, .35, dot(normalize(vNormalW), vec3(.45, .4, .75)));
        color += mix(uMain, uHot, pattern * .5) * pattern * lit * sweep * (.75 + .4 * uEnergy);

        // Aristas de grosor constante
        vec2 e = min(vUv, 1. - vUv) / max(fwidth(vUv), vec2(1e-5));
        float edge = 1. - smoothstep(.6, 1.9, min(e.x, e.y));
        color += uHot * edge * (.35 + .4 * uEnergy);`,
    }),
    boxes.length,
  )
  const matrix = new THREE.Matrix4()
  boxes.forEach(([x, y, z, w, h, d], i) => {
    matrix.makeScale(w, h, d).setPosition(x, y, z)
    mesh.setMatrixAt(i, matrix)
  })
  mesh.frustumCulled = false
  volume.add(mesh)

  // Haz del proyector
  const length = 2.5
  const beamGeometry = new THREE.ConeGeometry(1.05, length, 4, 1, true)
  beamGeometry.rotateY(Math.PI / 4)
  beamGeometry.translate(0, -length / 2, 0)
  const beam = new THREE.Mesh(
    beamGeometry,
    lightMaterial(uniforms, {
      shade: /* glsl */ `
        float k = clamp(vUv.y, 0., 1.);
        float streak = .65 + .35 * noise3(vec3(vUv.x * 34., uTime * .3, 0.));
        color = mix(uMain, uHot, k);
        alpha = pow(k, 2.2) * .11 * streak * (.7 + .5 * uEnergy);`,
    }),
  )
  const source = new THREE.Vector3(1.15, 1.25, 1.75)
  beam.position.copy(source)
  beam.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, -1, 0),
    source.clone().negate().normalize(),
  )
  group.add(beam)

  group.rotation.set(0.16, 0.5, -0.05)
  return {
    group,
    update(dt, time) {
      group.rotation.y = 0.5 + Math.sin(time * 0.14) * 0.35
    },
  }
}
