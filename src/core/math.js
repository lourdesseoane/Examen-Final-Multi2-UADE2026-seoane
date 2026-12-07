export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v))
export const lerp = (a, b, t) => a + (b - a) * t

export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** Suavizado que da el mismo resultado a 30, 60 o 144 cuadros por segundo. */
export const damp = (current, target, speed, dt) =>
  lerp(current, target, 1 - Math.exp(-speed * dt))

/** Arranca y frena con suavidad. */
export const easeInOut = (t) =>
  t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2

/** Azar con semilla: la composición es siempre la misma. */
export function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
