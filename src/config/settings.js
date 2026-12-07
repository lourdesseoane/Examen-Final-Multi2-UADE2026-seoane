/** Cámara 3D y navegación. Distancias en unidades de la escena, tiempos en segundos. */
export const camera = {
  fov: 45,
  near: 0.1,
  far: 160,

  // Vista lejana de la pantalla de inicio
  introDistance: 42,
  introYaw: -0.36,
  introPitch: 0.15,

  // Exploración de la red
  farDistance: 33, // zoom mínimo
  nearDistance: 5.2, // zoom máximo, medido en radios del nodo enfocado
  startZoom: 0.12,
  approachZoom: 0.62, // zoom al hacer clic en un nodo
  yawLimit: 1.25,
  pitchLimit: 0.6,
  damping: 4.2, // más alto = responde más rápido
  parallax: 0.07, // cuánto acompaña la vista al puntero

  // Duración de las transiciones
  toNetwork: 2.6,
  toNode: 2.8,
  toPanel: 1.25,
}

/**
 * TRAMA SECUNDARIA (scene/web.js)
 * Cambiando "seed" se obtiene otra composición con las mismas reglas.
 * Los rangos [mín, máx] se recorren al azar para que ninguna línea sea igual.
 */
export const web = {
  seed: 41,
  branches: [5, 8], // ramas que salen de cada nodo
  steps: [4, 8], // tramos por rama
  step: [1.8, 3.6], // largo de cada tramo
  wander: 0.45, // cuánto se desvía una rama en cada tramo
  forkChance: 0.42, // probabilidad de bifurcarse
  straightChance: 0.4, // proporción de tramos rectos
  wavyChance: 0.22, // proporción de tramos que ondulan (el resto son curvas suaves)
  crossChance: 0.5, // probabilidad de cruzarse con una rama de otro nodo
  crossReach: 8, // distancia máxima para esos cruces
  tributaries: 4, // ramas que desembocan en cada conexión principal
  strays: 70, // puntos sueltos en el espacio
  extent: [76, 40, 60], // volumen donde aparecen esos puntos
  longLines: 12, // líneas largas que atraviesan la red y siguen más allá
  width: [0.011, 0.045], // grosor
  light: [0.38, 1.1], // brillo (las conexiones principales y los nodos siguen siendo más intensos)
  speed: [0.03, 0.12], // velocidad de los pulsos
  pulseChance: 0.5, // proporción de líneas con pulsos de luz
  dot: [0.09, 0.26], // tamaño de los puntos
  junction: 0.35, // cuánto crece un punto por cada línea que llega a él
  intro: 0.4, // presencia de la trama detrás de la presentación inicial
}

/** Calidad visual y rendimiento. */
export const quality = {
  maxPixelRatio: 1.75,
  minPixelRatio: 0.8,
  bloomStrength: 0.5,
  bloomRadius: 0.72,
  bloomThreshold: 0.42,
  grain: 0.035,
  vignette: 0.32,
}

/**
 * SEGUIMIENTO CORPORAL (gestures/visionWorker.js)
 *  engine    'holistic'   Holistic Landmarker: cara, cuerpo y manos (lo pedido)
 *            'manos-cara' Hand + Face Landmarker: más rápido, sin cuerpo
 *  delegate  'CPU' | 'GPU'. En las pruebas con Intel Iris Xe, Holistic fue más
 *            rápido con CPU (≈100 ms por cuadro) y manos-cara con GPU (≈70 ms).
 * Se puede cambiar en vivo desde el modo de diagnóstico (tecla D).
 */
export const vision = {
  engine: 'holistic',
  delegate: 'CPU',
  camera: { width: 640, height: 480, fps: 30 },
  confidence: { face: 0.5, pose: 0.5, hands: 0.5 },
  models: {
    holistic: 'models/holistic_landmarker.task',
    hands: 'models/hand_landmarker.task',
    face: 'models/face_landmarker.task',
  },
}

/**
 * PERSPECTIVA CON LA CABEZA (gestures/headTracker.js)
 * La cabeza solo cambia el punto de vista: nunca mueve el cursor ni selecciona.
 */
export const head = {
  enabled: true, // valor inicial del interruptor «Cabeza»
  calibrate: 600, // ms para tomar la posición neutral al detectar la cara
  lostAfter: 700, // ms en que se sostiene la última posición si se pierde la cara
  recenterAfter: 4000, // si la cara vuelve después de tanto tiempo, se recalibra
  // Se suman dos lecturas: el giro de la cabeza y el desplazamiento del rostro
  turn: { yaw: 0.2, pitch: 0.12 }, // giro que equivale al máximo (fracción del ancho / alto de la cara)
  move: { x: 0.16, y: 0.12 }, // desplazamiento que equivale al máximo (fracción de la imagen)
  mix: { turn: 0.7, move: 0.55 }, // peso de cada lectura
  roll: 0.32, // inclinación (radianes) que equivale al máximo
  deadzone: 0.03, // movimientos menores (fracción del máximo) se ignoran
  prefilter: 9, // primera etapa del suavizado: quita el temblor entre lecturas
  smoothing: 2.4, // segunda etapa: movimiento continuo (más bajo = más suave)
  /*
   * INTENSIDAD (scene/cameraRig.js → #applyHead). La cabeza nunca acerca ni aleja.
   *  yaw, pitch  giro máximo de la mirada (radianes; 0.3 ≈ 17°): corre el campo de visión
   *  shift, lift traslación máxima del ojo: produce la paralaje entre planos.
   *              En la red se multiplica por la distancia de la cámara (0.1 = 10 %)
   *  roll        inclinación máxima (radianes)
   */
  network: { yaw: 0.28, pitch: 0.17, shift: 0.16, lift: 0.09, roll: 0.06 },
  node: { yaw: 0.28, pitch: 0.16, shift: 1.3, lift: 0.8, roll: 0.05 },
  panel: { yaw: 0.03, pitch: 0.02, shift: 0.15, lift: 0.1, roll: 0 }, // al leer, casi quieto
}

/**
 * GESTOS
 * "Extensión" mide cuán estirado está un dedo: 1 = recto, cerca de 0.4 = cerrado.
 * Las distancias se miden en "palmas" (muñeca a base del dedo mayor), así que
 * los umbrales no dependen de lo lejos que esté la persona de la cámara.
 * Todos los tiempos están en milisegundos.
 * Con la tecla D (en desarrollo) se abre el diagnóstico para ajustarlos en vivo.
 */
export const gestures = {
  // Cuánto se tolera perder la mano antes de darla por ausente
  lostHandGrace: 280,
  // Pausa general después de confirmar un gesto
  lockout: 700,

  finger: {
    extended: 0.86, // por encima: dedo estirado
    curled: 0.7, // por debajo: dedo cerrado
    pointMiddle: 0.75, // en el índice, el dedo medio tiene que estar por debajo de esto
    victoryFold: 0.8, // en la victoria, anular y meñique por debajo de esto (en fotos: 0.60–0.77)
    // Pulgar arriba: cuatro dedos plegados (en fotos: 0.22–0.78) y el pulgar estirado y
    // por encima del resto de la mano (en fotos: +0.52 y +0.83; el puño da -0.29)
    thumbFold: 0.82,
    thumbTop: 0.25,
    thumbOut: 0.92, // pulgar por encima de esto: no es puño (por ejemplo, pulgar arriba)
  },

  // Una pose tiene que mantenerse este tiempo para contar (evita lecturas sueltas)
  stable: 130,

  // A. Índice: cursor y selección por permanencia
  pointer: {
    // Zona de la imagen que se proyecta a toda la pantalla (evita estirar el brazo)
    rangeX: 0.5,
    rangeY: 0.46,
    centerY: 0.5,
    smoothing: [3, 16], // respuesta con movimientos lentos / rápidos (suaviza el temblor)
    magnet: 30, // px de tolerancia alrededor de los elementos seleccionables
    nodeMagnet: 0.08, // tolerancia extra para los nodos (fracción del lado menor)
  },
  dwell: {
    time: 900, // ms sobre un elemento para seleccionarlo
    tolerance: 220, // ms que se tolera salir del elemento sin perder el avance
    maxSpeed: 900, // px/s: si el cursor viaja más rápido, no se cuenta como permanencia
  },

  /*
   * Gestos que se confirman manteniéndolos:
   *  hold      ms que hay que sostener la pose
   *  tolerance ms que se tolera perder la pose sin reiniciar el conteo
   *  rearm     ms con la pose suelta para poder repetirlo
   *  cooldown  ms mínimos entre dos activaciones
   *  maxSpeed  palmas por segundo: con la mano en movimiento no cuenta
   */
  // B. Una palma abierta: entrar al nodo o abrir el panel seleccionado
  palm: { hold: 450, tolerance: 120, rearm: 300, cooldown: 800, maxSpeed: 1.8 },
  // C. Dos palmas abiertas: ingresar a la red desde el inicio
  bothPalms: { hold: 700, tolerance: 150, rearm: 400, cooldown: 1500, maxSpeed: 2.2 },
  // D. Victoria: siguiente contenido
  victory: { hold: 300, tolerance: 120, rearm: 250, cooldown: 600, maxSpeed: 2.5 },
  // E. Puño: volver un nivel
  fist: { hold: 350, tolerance: 120, rearm: 300, cooldown: 900, maxSpeed: 4 },
  // F. Dos manos en victoria: retroceder (acción conjunta, como las dos palmas)
  bothVictory: { hold: 450, tolerance: 150, rearm: 350, cooldown: 900, maxSpeed: 2.5 },
  // G. Pulgar arriba: abrir el laboratorio (en el laboratorio, variación de paleta)
  thumbUp: { hold: 450, tolerance: 120, rearm: 350, cooldown: 1000, maxSpeed: 2 },
  // H. Puño sostenido: salir del laboratorio (el puño breve contrae la composición)
  fistLong: { hold: 1600, tolerance: 150, rearm: 400, cooldown: 1200, maxSpeed: 4 },
}

/** LABORATORIO (lab/). Punto de acceso en la red y comportamiento de los patrones. */
export const lab = {
  access: [-4.5, 7.6, -3], // lugar del punto de acceso dentro de la red
  distance: 15, // distancia de la cámara al centro del laboratorio
  particles: 4200,
  anchors: 220, // partículas que pueden unirse con líneas
  linkDistance: 1.5, // distancia máxima para unir dos partículas
  maxLinks: 700,
  cursorRadius: 3.2, // alcance del cursor sobre las partículas
  trail: 56, // puntos de la estela del cursor
}

/** true si la persona pidió menos movimiento en su sistema. */
export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
