import * as THREE from 'three'
import { seeded } from '../../core/math.js'
import { nodeUniforms } from '../glsl.js'
import { solidMaterial } from './shared.js'

/** Una espiral de ideas y su reflejo, unidas por un punto central. */
export function createReflexion(uniforms) {
  const group = new THREE.Group()
  const random = seeded(53)

  const count = 5200
  const seeds = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    // x: avance en la espiral, y: brazo, z: dispersión, w: tamaño
    seeds.set([Math.pow(random(), 0.75), Math.floor(random() * 3), random() * 2 - 1, random()], i * 4)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))

  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        ${nodeUniforms}
        uniform float uPixels;
        attribute vec4 aSeed;
        varying float vT; varying float vGlow;
        void main(){
          float t = aSeed.x;
          float mirror = aSeed.w > .5 ? 1. : -1.;
          float wobble = aSeed.z * (.06 + .16 * t);
          float a = aSeed.y * 2.0944 + t * 5.2 * mirror + uTime * (.22 - .1 * t) * mirror + wobble * 1.6;
          float r = mix(.1, 1.45, t) + wobble * .5;
          float y = mirror * (pow(t, 1.6) * .85 + .03) + wobble * .5;
          vec3 p = vec3(cos(a) * r, y, sin(a) * r);
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          vT = t;
          vGlow = (mirror > 0. ? 1. : .5) * (.55 + .45 * sin(uTime * .9 + aSeed.z * 30.));
          float size = mix(.012, .034, fract(aSeed.w * 7.31)) * (1. + .3 * uEnergy);
          gl_PointSize = max(size * uPixels / -mv.z, 1.);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${nodeUniforms}
        varying float vT; varying float vGlow;
        void main(){
          float d = length(gl_PointCoord - .5);
          float a = smoothstep(.5, .1, d);
          vec3 c = mix(uHot, uMain, smoothstep(0., .6, vT));
          gl_FragColor = vec4(c, a * vGlow * uPresence * (1. - vT * .45));
        }`,
    }),
  )
  points.frustumCulled = false
  group.add(points)

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.27, 48, 32),
    solidMaterial(uniforms, {
      shade: /* glsl */ `
        vec3 r = reflect(-v, n);
        float horizon = smoothstep(-.05, .05, r.y);
        color = mix(uDeep * .5, uHot, horizon * smoothstep(1., .0, r.y));
        color += uMain * fresnel(n, v, 2.) * (1. + .5 * uEnergy);`,
    }),
  )
  group.add(core)
  group.rotation.set(0.42, 0, -0.3)

  return { group, update() {} }
}
