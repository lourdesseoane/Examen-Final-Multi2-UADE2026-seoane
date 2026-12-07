import * as THREE from 'three'
import { noise, nodeUniforms, lighting } from '../glsl.js'

/** Material sólido iluminado. `shade` debe asignar `color` a partir de n, v y vPos. */
export function solidMaterial(uniforms, { head = '', shade, instanced = false, side } = {}) {
  return new THREE.ShaderMaterial({
    uniforms,
    side: side ?? THREE.FrontSide,
    vertexShader: /* glsl */ `
      varying vec3 vNormalW; varying vec3 vPosW; varying vec3 vPos; varying vec2 vUv; varying float vId;
      void main(){
        vUv = uv;
        vec4 p = vec4(position, 1.);
        vec3 n = normal;
        vId = 0.;
        ${
          instanced
            ? `#ifdef USE_INSTANCING
                p = instanceMatrix * p;
                mat3 im = mat3(instanceMatrix);
                n = im * (n / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])));
                vId = float(gl_InstanceID);
              #endif`
            : ''
        }
        vPos = p.xyz;
        vec4 w = modelMatrix * p;
        vPosW = w.xyz;
        vNormalW = normalize(mat3(modelMatrix) * n);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${nodeUniforms} ${noise} ${lighting}
      varying vec3 vNormalW; varying vec3 vPosW; varying vec3 vPos; varying vec2 vUv; varying float vId;
      ${head}
      void main(){
        vec3 n = normalize(vNormalW) * (gl_FrontFacing ? 1. : -1.);
        vec3 v = normalize(cameraPosition - vPosW);
        vec3 color = vec3(0.);
        ${shade}
        gl_FragColor = vec4(color * uPresence, 1.);
      }`,
  })
}

/**
 * Cuerpo orgánico: una esfera deformada en el vértice, con las normales
 * recalculadas para que la luz siga la deformación.
 * `height` es una expresión GLSL que devuelve el relieve en la dirección d.
 */
export function organicMaterial(uniforms, { height, shade }) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      ${nodeUniforms} ${noise}
      varying vec3 vNormalW; varying vec3 vPosW; varying vec3 vDir; varying float vHeight;
      float relief(vec3 d){ ${height} }
      vec3 surf(vec3 d){ return d * (1. + relief(d)); }
      void main(){
        vec3 d = normalize(position);
        vec3 t = normalize(cross(d, abs(d.y) < .95 ? vec3(0,1,0) : vec3(1,0,0)));
        vec3 b = cross(d, t);
        float e = .02;
        vec3 p = surf(d);
        vec3 pt = surf(normalize(d + t * e));
        vec3 pb = surf(normalize(d + b * e));
        vec3 n = normalize(cross(pt - p, pb - p));
        if (dot(n, d) < 0.) n = -n;
        vDir = d;
        vHeight = relief(d);
        vec4 w = modelMatrix * vec4(p, 1.);
        vPosW = w.xyz;
        vNormalW = normalize(mat3(modelMatrix) * n);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${nodeUniforms} ${noise} ${lighting}
      varying vec3 vNormalW; varying vec3 vPosW; varying vec3 vDir; varying float vHeight;
      void main(){
        vec3 n = normalize(vNormalW);
        vec3 v = normalize(cameraPosition - vPosW);
        vec3 color = vec3(0.);
        ${shade}
        gl_FragColor = vec4(color * uPresence, 1.);
      }`,
  })
}

/** Material aditivo para piezas de luz. `shade` debe asignar `color` y `alpha`. */
export function lightMaterial(uniforms, { shade, head = '' }) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vPos;
      void main(){
        vUv = uv; vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      ${nodeUniforms} ${noise}
      varying vec2 vUv; varying vec3 vPos;
      ${head}
      void main(){
        vec3 color = uMain; float alpha = 1.;
        ${shade}
        gl_FragColor = vec4(color, alpha * uPresence);
      }`,
  })
}
