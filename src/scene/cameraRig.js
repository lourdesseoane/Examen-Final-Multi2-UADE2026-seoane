import * as THREE from 'three'
import { camera as settings, head as headSettings, reducedMotion } from '../config/settings.js'
import { clamp, damp, easeInOut, lerp, smoothstep } from '../core/math.js'

const UP = new THREE.Vector3(0, 1, 0)
const createPose = () => ({ position: new THREE.Vector3(), quaternion: new THREE.Quaternion() })

/**
 * Cámara. En cada cuadro calcula la posición ideal según el modo:
 *   intro    vista lejana de la red
 *   network  órbita y zoom alrededor de la red o del nodo enfocado
 *   node     interior de un nodo, con giro limitado
 *   panel    de frente a un panel
 * Al cambiar de modo parte del lugar actual, así que se puede interrumpir sin saltos.
 */
export class CameraRig {
  constructor(camera) {
    this.camera = camera
    this.mode = 'intro'
    this.center = new THREE.Vector3(-0.8, -0.1, -3)
    this.focus = null // Vector3 del nodo enfocado
    this.focusRadius = 1.6 // radio del nodo enfocado: define cuánto se puede acercar
    this.pivot = this.center.clone()
    this.fit = 1 // aleja la cámara en pantallas angostas

    // Valores pedidos y valores suavizados
    this.want = { yaw: settings.introYaw, pitch: settings.introPitch, zoom: 0, lookX: 0, lookY: 0, pan: 0 }
    this.now = { ...this.want }
    this.pointer = { x: 0, y: 0 }
    this.parallax = { x: 0, y: 0 }
    // Punto de vista según la cabeza (gestures/headTracker.js), ya suavizado
    this.head = { x: 0, y: 0, roll: 0 }
    this.rollQ = new THREE.Quaternion()
    this.zAxis = new THREE.Vector3(0, 0, 1)

    this.chamber = null // { position, quaternion, yawLimit, pitchLimit, pan, dolly }
    this.panelPose = createPose()

    this.pose = createPose()
    this.from = createPose()
    this.travel = null
    this.warp = 0
    this.matrix = new THREE.Matrix4()
    this.v = new THREE.Vector3()
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ')
    this.q = new THREE.Quaternion()

    this.#solve()
    camera.position.copy(this.pose.position)
    camera.quaternion.copy(this.pose.quaternion)
  }

  get travelling() {
    return this.travel !== null
  }

  /** Cambia de modo y viaja hasta el nuevo encuadre. */
  go(mode, duration, { arc = 0, warp = 0 } = {}) {
    this.mode = mode
    this.from.position.copy(this.camera.position)
    this.from.quaternion.copy(this.camera.quaternion)
    if (reducedMotion.matches) {
      this.travel = { time: 0, duration: Math.min(duration, 0.5), arc: 0, warp: 0 }
    } else {
      this.travel = { time: 0, duration, arc, warp }
    }
  }

  /** Giro: mueve la órbita en la red, o la mirada dentro de un nodo. */
  rotate(dx, dy) {
    const w = this.want
    if (this.mode === 'network') {
      w.yaw = clamp(w.yaw - dx, -settings.yawLimit, settings.yawLimit)
      w.pitch = clamp(w.pitch + dy, -settings.pitchLimit, settings.pitchLimit)
    } else if (this.mode === 'node' && this.chamber) {
      w.lookX = clamp(w.lookX + dx * 0.7, -this.chamber.yawLimit, this.chamber.yawLimit)
      if (this.chamber.pan > 0) this.pan(dy * 4)
      else w.lookY = clamp(w.lookY + dy * 0.7, -this.chamber.pitchLimit, this.chamber.pitchLimit)
    }
  }

  /** Recorrido vertical de los paneles en pantallas angostas. */
  pan(amount) {
    if (!this.chamber) return
    this.want.pan = clamp(this.want.pan + amount, 0, this.chamber.pan)
  }

  zoom(amount) {
    this.want.zoom = clamp(this.want.zoom + amount)
  }

  resetLook() {
    this.want.lookX = this.want.lookY = this.want.pan = 0
  }

  /** Calcula en this.pose el encuadre ideal del modo actual. */
  #solve() {
    const { position, quaternion } = this.pose
    const n = this.now

    if (this.mode === 'panel') {
      position.copy(this.panelPose.position)
      quaternion.copy(this.panelPose.quaternion)
      // Al leer, la cabeza mueve muy poco la vista: el texto sigue de frente
      this.#applyHead(headSettings.panel, 1)
      return
    }

    if (this.mode === 'node') {
      const c = this.chamber
      this.euler.set(n.lookY + this.parallax.y * 0.5, -n.lookX - this.parallax.x * 0.5, 0)
      quaternion.copy(c.quaternion).multiply(this.q.setFromEuler(this.euler))
      // La paralaje del mouse separa los planos de los paneles
      this.v.set(this.parallax.x * 4, this.parallax.y * 3 - n.pan, -n.zoom * c.dolly)
      position.copy(c.position).add(this.v.applyQuaternion(c.quaternion))
      this.#applyHead(headSettings.node, 1)
      return
    }

    const intro = this.mode === 'intro'
    const near = intro ? 0 : smoothstep(0.1, 0.75, n.zoom)
    const distance = intro
      ? settings.introDistance * this.fit
      : lerp(
          settings.farDistance * this.fit,
          settings.nearDistance * (this.radius ?? this.focusRadius) * Math.sqrt(this.fit),
          1 - (1 - n.zoom) ** 1.5,
        )
    const yaw = n.yaw + this.parallax.x * lerp(1.6, 0.8, near)
    const pitch = n.pitch + this.parallax.y * lerp(1.3, 0.7, near)
    position.set(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    )
    position.multiplyScalar(distance).add(this.pivot)
    this.matrix.lookAt(position, this.pivot, UP)
    quaternion.setFromRotationMatrix(this.matrix)
    // En la red el desplazamiento acompaña la distancia: lejos, la paralaje es mayor
    this.#applyHead(headSettings.network, distance)
  }

  /**
   * PUNTO DE VISTA CON LA CABEZA
   * Dos efectos en el mismo sentido que la cabeza:
   *  1. la mirada gira (yaw, pitch): el campo de visión se corre y deja ver lo
   *     que estaba fuera del cuadro;
   *  2. el ojo se traslada (shift, lift): lo cercano se desplaza más que lo
   *     lejano, así se percibe la profundidad (paralaje).
   * Más una inclinación leve (roll). Nunca acerca ni aleja la vista.
   * `scale` multiplica la traslación (en la red, la distancia de la cámara).
   */
  #applyHead(k, scale) {
    const h = this.head
    if (!h.x && !h.y && !h.roll) return
    const { position, quaternion } = this.pose
    this.v.set(h.x * k.shift * scale, h.y * k.lift * scale, 0).applyQuaternion(quaternion)
    position.add(this.v)
    // Girar sobre el eje vertical en negativo = mirar hacia la derecha
    this.euler.set(h.y * k.pitch, -h.x * k.yaw, -h.roll * k.roll)
    quaternion.multiply(this.q.setFromEuler(this.euler))
  }

  update(dt) {
    const speed = settings.damping
    for (const key in this.now) this.now[key] = damp(this.now[key], this.want[key], speed, dt)
    this.radius = damp(this.radius ?? this.focusRadius, this.focusRadius, 2, dt)

    const strength = reducedMotion.matches ? 0 : settings.parallax
    this.parallax.x = damp(this.parallax.x, this.pointer.x * strength, 2.6, dt)
    this.parallax.y = damp(this.parallax.y, this.pointer.y * strength, 2.6, dt)

    // Cuanto más cerca, más se centra la órbita en el nodo enfocado
    const pull = this.mode === 'network' && this.focus ? 0.12 + 0.88 * smoothstep(0.1, 0.62, this.now.zoom) : 0
    this.v.copy(this.center)
    if (this.focus) this.v.lerp(this.focus, pull)
    this.pivot.lerp(this.v, 1 - Math.exp(-2.6 * dt))

    this.#solve()

    this.warp = 0
    if (!this.travel) {
      this.camera.position.copy(this.pose.position)
      this.camera.quaternion.copy(this.pose.quaternion)
      return
    }

    const trip = this.travel
    trip.time += dt
    const t = clamp(trip.time / trip.duration)
    const k = easeInOut(t)
    this.camera.position.lerpVectors(this.from.position, this.pose.position, k)
    this.camera.position.y += Math.sin(k * Math.PI) * trip.arc
    this.camera.quaternion.slerpQuaternions(this.from.quaternion, this.pose.quaternion, k)
    this.warp = Math.sin(k * Math.PI) * trip.warp
    if (t >= 1) this.travel = null
  }
}
