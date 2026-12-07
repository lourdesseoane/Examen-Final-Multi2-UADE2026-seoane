/** Fragmentos GLSL compartidos por los materiales. */

// Ruido de valor 3D: liviano y suficiente para formas orgánicas.
export const noise = /* glsl */ `
float hash13(vec3 p){
  p = fract(p * .1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p){
  float v = 0., a = .5;
  for (int i = 0; i < 4; i++) { v += a * noise3(p); p = p * 2.03 + 17.1; a *= .5; }
  return v;
}
`

// Uniformes que comparten todas las piezas de un mismo nodo.
export const nodeUniforms = /* glsl */ `
uniform float uTime;
uniform float uEnergy;
uniform float uPresence;
uniform vec3 uMain;
uniform vec3 uHot;
uniform vec3 uDeep;
`

// Borde luminoso (efecto Fresnel). clamp evita potencias de números negativos,
// que en algunas placas producen NaN y apagan toda la imagen al pasar por el bloom.
export const lighting = /* glsl */ `
float fresnel(vec3 n, vec3 v, float p){
  return pow(1. - clamp(dot(n, v), 0., 1.), p);
}

// Luz principal fría desde arriba, rebote del color del nodo y borde luminoso.
vec3 shadeSurface(vec3 n, vec3 v, vec3 deep, vec3 mainC, vec3 hot){
  vec3 key = normalize(vec3(-.45, .8, .55));
  float diff = max(dot(n, key), 0.);
  float wrap = max(dot(n, key) * .5 + .5, 0.);
  float spec = pow(clamp(dot(n, normalize(key + v)), 0., 1.), 48.);
  float rim = fresnel(n, v, 2.6);
  vec3 c = mix(deep * .55, mainC * .62, wrap * wrap);
  c += mainC * diff * .28;
  c += mix(mainC, hot, .55) * rim * .85;
  c += hot * spec * .5;
  return c;
}
`
