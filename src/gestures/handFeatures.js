/**
 * Medidas de una mano a partir de los 21 puntos de MediaPipe.
 * Usa las coordenadas en metros (world) para que los valores no dependan de
 * la distancia a la cámara ni del giro de la mano.
 *
 *  0 muñeca · 1–4 pulgar · 5–8 índice · 9–12 mayor · 13–16 anular · 17–20 meñique
 */

const FINGERS = {
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** 1 = dedo estirado; cerca de 0.4 = cerrado. */
function extension(points, [a, b, c, d]) {
  const path = dist(points[a], points[b]) + dist(points[b], points[c]) + dist(points[c], points[d])
  return dist(points[a], points[d]) / path
}

export function measureHand(hand, aspect) {
  const w = hand.world
  const l = hand.landmarks
  const palm = dist(w[0], w[9]) || 1e-3

  const fingers = {}
  for (const [name, chain] of Object.entries(FINGERS)) fingers[name] = extension(w, chain)
  fingers.thumb = extension(w, [1, 2, 3, 4])

  // Normal de la palma: |z| cerca de 1 si la palma mira a la cámara
  const a = { x: w[5].x - w[0].x, y: w[5].y - w[0].y, z: w[5].z - w[0].z }
  const b = { x: w[17].x - w[0].x, y: w[17].y - w[0].y, z: w[17].z - w[0].z }
  const n = { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }
  const facing = Math.abs(n.z) / (Math.hypot(n.x, n.y, n.z) || 1)

  // Posiciones en la imagen, con x espejada para que coincida con la pantalla
  const mirror = (p) => ({ x: (1 - p.x) * aspect, y: p.y })
  const anchorIds = [0, 5, 9, 13, 17]
  const center = anchorIds.reduce(
    (sum, i) => ({ x: sum.x + (1 - l[i].x) / anchorIds.length, y: sum.y + l[i].y / anchorIds.length }),
    { x: 0, y: 0 },
  )
  const wrist = mirror(l[0])
  const knuckle = mirror(l[9])
  const imagePalm = Math.hypot(wrist.x - knuckle.x, wrist.y - knuckle.y) || 1e-3

  return {
    aspect,
    score: hand.score,
    handedness: hand.handedness,
    fingers,
    pinch: dist(w[4], w[8]) / palm,
    facing,
    center, // de 0 a 1 en la imagen (ya espejada)
    centerScaled: { x: center.x * aspect, y: center.y },
    indexTip: mirror(l[8]),
    imagePalm,
    // Cuánto queda la punta del pulgar por encima de los nudillos y las otras puntas,
    // en palmas: positivo solo si el pulgar es lo más alto de la mano (pulgar arriba)
    thumbTop: (Math.min(l[5].y, l[6].y, l[8].y, l[12].y, l[16].y, l[20].y) - l[4].y) / imagePalm,
  }
}

/**
 * Criterios de cada pose con los umbrales de config/settings.js.
 * Se devuelven por separado para que el diagnóstico muestre cuál falla.
 * Las zonas no se superponen: un dedo «a medio camino» no cuenta como
 * estirado ni como cerrado, así el índice no se confunde con la victoria.
 */
export function criteria(f, cfg) {
  const { extended, curled, thumbOut, pointMiddle, victoryFold, thumbFold, thumbTop } = cfg.finger
  const { index, middle, ring, pinky, thumb } = f.fingers
  const up = (v) => v > extended
  const down = (v) => v < curled
  const fold = (v) => v < thumbFold
  return {
    // Pulgar arriba: el único gesto con el pulgar estirado y los otros cuatro plegados
    thumbUp: { thumb: thumb > thumbOut, index: fold(index), middle: fold(middle), ring: fold(ring), pinky: fold(pinky), top: (f.thumbTop ?? -1) > thumbTop },
    point: { index: up(index), middle: middle < pointMiddle },
    // En la victoria el anular y el meñique suelen quedar a medio cerrar
    victory: { index: up(index), middle: up(middle), ring: ring < victoryFold, pinky: pinky < victoryFold },
    palm: { index: up(index), middle: up(middle), ring: up(ring), pinky: up(pinky) },
    fist: { index: down(index), middle: down(middle), ring: down(ring), pinky: down(pinky), thumb: thumb < thumbOut },
  }
}

const all = (checks) => Object.values(checks).every(Boolean)

/** Pose de la mano en esta lectura: 'fist' | 'thumbUp' | 'palm' | 'victory' | 'point' | 'none'. */
export function classify(f, cfg) {
  const c = criteria(f, cfg)
  if (all(c.fist)) return 'fist'
  if (all(c.thumbUp)) return 'thumbUp'
  if (all(c.palm)) return 'palm'
  if (all(c.victory)) return 'victory'
  if (all(c.point)) return 'point'
  return 'none'
}
