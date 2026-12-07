import * as THREE from 'three'
import { seeded } from '../../core/math.js'
import { nodeUniforms } from '../glsl.js'
import { organicMaterial } from './shared.js'

/** Materia en ebullición: un cuerpo que burbujea y suelta gotas que suben. */
export function createCocina(uniforms) {
  const group = new THREE.Group()

  const body = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.84, 40),
    organicMaterial(uniforms, {
      height: /* glsl */ `
        vec3 q = d * 2.1 - vec3(0., uTime * .32, 0.);
        float big = noise3(q);
        float boil = pow(noise3(d * 4.4 - vec3(0., uTime * .7, 0.)), 2.);
        return -.16 + (big - .3) * .34 + boil * (.24 + .16 * uEnergy);`,
      shade: /* glsl */ `
        float heat = smoothstep(-.1, .26, vHeight);
        color = shadeSurface(n, v, uDeep, uMain, uHot);
        color = mix(color * .55, color + uHot * .35, heat);
        float seam = smoothstep(.035, 0., abs(vHeight + .035));
        color += uHot * seam * (.5 + .5 * uEnergy);`,
    }),
  )
  group.add(body)

  // Burbujas: suben en espiral y desaparecen. Todo el movimiento ocurre en la GPU.
  const count = 34
  const random = seeded(11)
  const geometry = new THREE.IcosahedronGeometry(1, 4)
  const seeds = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    seeds.set([random(), random(), random(), random()], i * 4)
  }
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4))

  const bubbles = new THREE.InstancedMesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${nodeUniforms}
        attribute vec4 aSeed;
        varying vec3 vN; varying vec3 vV; varying float vLife;
        void main(){
          float life = fract(aSeed.x + uTime * (.05 + .06 * aSeed.y));
          float a = aSeed.z * 6.283 + life * 2.4;
          float r = mix(.45, 1.05, aSeed.w) * (1. + life * .35);
          vec3 c = vec3(cos(a) * r, mix(-.7, 2., life), sin(a) * r);
          float s = (.035 + .13 * aSeed.y * aSeed.y) * smoothstep(0., .25, life) * (1. - smoothstep(.82, 1., life));
          vec4 mv = modelViewMatrix * vec4(position * s + c, 1.);
          vN = normalize(normalMatrix * position);
          vV = normalize(-mv.xyz);
          vLife = life;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${nodeUniforms}
        varying vec3 vN; varying vec3 vV; varying float vLife;
        void main(){
          float rim = pow(1. - clamp(dot(normalize(vN), vV), 0., 1.), 1.8);
          float glint = pow(clamp(dot(normalize(vN), normalize(vec3(-.5, .7, .6))), 0., 1.), 28.);
          vec3 c = mix(uMain, uHot, vLife) * (rim * .9 + .08) + uHot * glint;
          gl_FragColor = vec4(c, uPresence);
        }`,
    }),
    count,
  )
  const identity = new THREE.Matrix4()
  for (let i = 0; i < count; i++) bubbles.setMatrixAt(i, identity)
  bubbles.frustumCulled = false
  group.add(bubbles)

  return {
    group,
    update(dt) {
      body.rotation.y += dt * 0.12
    },
  }
}
