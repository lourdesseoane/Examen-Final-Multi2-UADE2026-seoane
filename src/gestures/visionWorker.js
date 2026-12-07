/**
 * Seguimiento corporal en un proceso aparte, para no frenar la animación.
 * Una sola cámara y un solo proceso. Dos motores posibles (config/settings.js):
 *   holistic    Holistic Landmarker: cara, cuerpo y manos en un modelo.
 *   manos-cara  Hand Landmarker + Face Landmarker sobre el mismo cuadro, uno
 *               después del otro. Más rápido, sin datos del cuerpo.
 * Las imágenes nunca salen de este navegador: se devuelven solo coordenadas.
 */
import loaderUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import binaryUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'

/*
 * MediaPipe envía por su cuenta métricas de uso a un servidor de Google.
 * Este proceso solo puede pedir archivos a este mismo sitio: cualquier otro
 * pedido se rechaza antes de salir.
 */
const ownOrigin = self.location.origin
const nativeFetch = self.fetch.bind(self)
self.fetch = (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, self.location.href)
  if (url.origin !== ownOrigin) {
    self.postMessage({ type: 'blocked', url: url.origin })
    return Promise.reject(new TypeError('Pedido externo bloqueado'))
  }
  return nativeFetch(input, init)
}
self.XMLHttpRequest = undefined

// En un worker de módulo MediaPipe carga su código con import(). Un módulo ya
// cargado no se vuelve a ejecutar, así que la segunda tarea no encontraría
// ModuleFactory: se la vuelve a asignar desde lo que exporta el módulo.
self.import = async (url) => {
  const module = await import(/* @vite-ignore */ url)
  if (module.default) self.ModuleFactory = module.default
  return module
}

// Puntos de la cara que se usan (de 478): alcanza para la posición y el giro de la cabeza
const FACE_POINTS = {
  nose: 1,
  forehead: 10,
  chin: 152,
  leftEye: 33, // comisura externa del ojo izquierdo de la imagen
  rightEye: 263,
  leftCheek: 234,
  rightCheek: 454,
}

let detect = null // (bitmap, time) → { hands, face, pose }
let closeAll = () => {}
let busy = false

/** Crea una tarea con la placa de video si se pidió y es posible; si no, con el procesador. */
async function build(Task, fileset, options, model, delegate) {
  const modelAssetPath = new URL(model, self.location.href).href
  if (delegate === 'GPU') {
    try {
      const instance = await Task.createFromOptions(fileset, {
        ...options,
        canvas: new OffscreenCanvas(1, 1),
        baseOptions: { modelAssetPath, delegate: 'GPU' },
      })
      return { instance, delegate: 'GPU' }
    } catch {
      // Sin placa de video compatible: se sigue con el procesador
    }
  }
  const instance = await Task.createFromOptions(fileset, { ...options, baseOptions: { modelAssetPath, delegate: 'CPU' } })
  return { instance, delegate: 'CPU' }
}

/** Holistic a veces entrega la misma mano como izquierda y derecha: se descarta la copia. */
function dedupe(hands) {
  if (hands.length < 2) return hands
  const [a, b] = hands
  const d = Math.hypot(a.landmarks[0].x - b.landmarks[0].x, a.landmarks[0].y - b.landmarks[0].y)
  return d < 0.04 ? [a] : hands
}

async function create(options) {
  const vision = await import('@mediapipe/tasks-vision')
  const fileset = {
    wasmLoaderPath: new URL(loaderUrl, self.location.href).href,
    wasmBinaryPath: new URL(binaryUrl, self.location.href).href,
  }
  const { confidence: c, models, delegate } = options

  if (options.engine === 'holistic') {
    const { instance, delegate: used } = await build(
      vision.HolisticLandmarker,
      fileset,
      {
        runningMode: 'VIDEO',
        minFaceDetectionConfidence: c.face,
        minFacePresenceConfidence: c.face,
        minPoseDetectionConfidence: c.pose,
        minPosePresenceConfidence: c.pose,
        minHandLandmarksConfidence: c.hands,
        outputFaceBlendshapes: false,
        outputPoseSegmentationMasks: false,
      },
      models.holistic,
      delegate,
    )
    detect = (bitmap, time) => {
      const r = instance.detectForVideo(bitmap, time)
      // Holistic nombra las manos según el cuerpo de la persona, no según la imagen
      const hands = []
      if (r.leftHandLandmarks?.[0]?.length) {
        hands.push({ landmarks: r.leftHandLandmarks[0], world: r.leftHandWorldLandmarks[0], handedness: 'Left', score: 1 })
      }
      if (r.rightHandLandmarks?.[0]?.length) {
        hands.push({ landmarks: r.rightHandLandmarks[0], world: r.rightHandWorldLandmarks[0], handedness: 'Right', score: 1 })
      }
      const pose = r.poseLandmarks?.[0]
      return {
        hands: dedupe(hands),
        face: pick(r.faceLandmarks?.[0], FACE_POINTS),
        pose: pose ? pick(pose, { nose: 0, leftShoulder: 11, rightShoulder: 12 }) : null,
      }
    }
    closeAll = () => instance.close()
    return used
  }

  // Manos y cara: dos tareas livianas sobre el mismo cuadro
  const hands = await build(
    vision.HandLandmarker,
    fileset,
    { runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: c.hands, minHandPresenceConfidence: c.hands, minTrackingConfidence: c.hands },
    models.hands,
    delegate,
  )
  const face = await build(
    vision.FaceLandmarker,
    fileset,
    { runningMode: 'VIDEO', numFaces: 1, minFaceDetectionConfidence: c.face, minFacePresenceConfidence: c.face, minTrackingConfidence: c.face, outputFaceBlendshapes: false },
    models.face,
    delegate,
  )
  detect = (bitmap, time) => {
    const h = hands.instance.detectForVideo(bitmap, time)
    const f = face.instance.detectForVideo(bitmap, time)
    return {
      hands: h.landmarks.map((landmarks, i) => ({
        landmarks,
        world: h.worldLandmarks[i],
        handedness: h.handedness[i]?.[0]?.categoryName ?? '',
        score: h.handedness[i]?.[0]?.score ?? 0,
      })),
      face: pick(f.faceLandmarks?.[0], FACE_POINTS),
      pose: null,
    }
  }
  closeAll = () => {
    hands.instance.close()
    face.instance.close()
  }
  return hands.delegate === face.delegate ? hands.delegate : `${hands.delegate}+${face.delegate}`
}

function pick(landmarks, points) {
  if (!landmarks) return null
  const out = {}
  for (const [name, i] of Object.entries(points)) {
    const p = landmarks[i]
    out[name] = { x: p.x, y: p.y, z: p.z }
  }
  return out
}

self.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    try {
      const delegate = await create(data.options)
      self.postMessage({ type: 'ready', delegate, engine: data.options.engine })
    } catch (error) {
      self.postMessage({ type: 'error', message: String(error?.message ?? error) })
    }
    return
  }

  if (data.type === 'frame') {
    const { bitmap, time } = data
    if (!detect || busy) {
      bitmap.close()
      self.postMessage({ type: 'skipped' })
      return
    }
    busy = true
    const started = performance.now()
    try {
      const result = detect(bitmap, time)
      self.postMessage({
        type: 'result',
        time,
        width: bitmap.width,
        height: bitmap.height,
        ms: performance.now() - started,
        ...result,
      })
    } catch (error) {
      self.postMessage({ type: 'error', message: String(error?.message ?? error) })
    } finally {
      bitmap.close()
      busy = false
    }
  }

  if (data.type === 'close') {
    closeAll()
    detect = null
    self.close()
  }
}
