import * as THREE from 'three'
import { seeded } from '../../core/math.js'
import { lightMaterial, organicMaterial } from './shared.js'

/** Un núcleo que nunca repite su forma, rodeado de marcos vacíos: la galería. */
export function createEmociones(uniforms) {
  const group = new THREE.Group()

  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.7, 40),
    organicMaterial(uniforms, {
      height: /* glsl */ `
        vec3 q = d * 1.25 + vec3(uTime * .14, uTime * .1, -uTime * .12);
        float w = noise3(q + noise3(q * 1.6) * 1.5);
        float folds = sin(w * 13. + uTime * .5) * .5 + .5;
        return -.36 + (w - .5) * (.5 + .22 * uEnergy) + folds * .055;`,
      shade: /* glsl */ `
        float w = vHeight * 5. + dot(n, v) * 1.6;
        vec3 cool = mix(uMain, vec3(.2, .35, 1.), .55);
        vec3 tint = mix(uHot, cool, .5 + .5 * sin(w + uTime * .25));
        color = shadeSurface(n, v, uDeep, mix(uMain, tint, .6), uHot);
        color += tint * fresnel(n, v, 4.) * .6;`,
    }),
  )
  group.add(core)

  const random = seeded(7)
  const frames = []
  const sizes = [
    [0.62, 0.84],
    [0.9, 0.62],
    [0.5, 0.5],
    [0.56, 0.96],
    [0.78, 0.5],
    [0.42, 0.6],
  ]
  sizes.forEach(([w, h], i) => {
    const frameUniforms = {
      ...uniforms,
      uSize: { value: new THREE.Vector2(w, h) },
      uSeed: { value: random() * 20 },
    }
    const frame = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      lightMaterial(frameUniforms, {
        head: 'uniform vec2 uSize; uniform float uSeed;',
        shade: /* glsl */ `
          vec2 d = min(vUv, 1. - vUv) * uSize;
          float edge = 1. - smoothstep(.012, .026, min(d.x, d.y));
          float inner = smoothstep(.07, .09, min(d.x, d.y));
          float flow = fbm(vec3(vUv * 1.8, uSeed + uTime * .08));
          color = mix(uMain, uHot, smoothstep(.3, .7, flow));
          alpha = edge * (.7 + .3 * uEnergy) + inner * smoothstep(.32, .75, flow) * .34;`,
      }),
    )
    const pivot = new THREE.Group()
    const angle = (i / sizes.length) * Math.PI * 2 + random() * 0.5
    const radius = 1.12 + random() * 0.3
    frame.position.set(Math.cos(angle) * radius, (random() - 0.5) * 1.5, Math.sin(angle) * radius)
    frame.rotation.set((random() - 0.5) * 0.4, -angle + Math.PI / 2 + (random() - 0.5) * 0.7, (random() - 0.5) * 0.2)
    pivot.add(frame)
    group.add(pivot)
    frames.push({ frame, pivot, y: frame.position.y, phase: random() * 6 })
  })

  return {
    group,
    update(dt, time) {
      for (const { frame, pivot, y, phase } of frames) {
        pivot.rotation.y += dt * 0.07
        frame.position.y = y + Math.sin(time * 0.4 + phase) * 0.08
      }
    },
  }
}
