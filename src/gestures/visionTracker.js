import { vision as settings } from '../config/settings.js'

/**
 * Cámara y detector. El video nunca se agrega a la página: solo se usa para
 * tomar cuadros que se analizan en el worker. Se libera al apagar, al cerrar
 * la pestaña o si la página queda oculta mucho tiempo.
 */
export class VisionTracker {
  constructor({ onResult, onStatus }) {
    this.onResult = onResult
    this.onStatus = onStatus // (estado, detalle)
    this.running = false
    this.stats = { fps: 0, ms: 0 }
    window.addEventListener('pagehide', () => this.stop())
  }

  async start() {
    if (this.running) return
    this.running = true
    this.onStatus('loading', 'Pidiendo permiso para la cámara…')

    try {
      const { width, height, fps } = settings.camera
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: fps }, facingMode: 'user' },
      })
    } catch (error) {
      this.running = false
      const denied = error?.name === 'NotAllowedError' || error?.name === 'SecurityError'
      const missing = error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError'
      this.onStatus(
        'error',
        denied
          ? 'No se dio permiso para usar la cámara. Podés habilitarlo desde el ícono de la barra de direcciones.'
          : missing
            ? 'No se encontró ninguna cámara.'
            : `No se pudo abrir la cámara (${error?.name ?? 'error'}).`,
      )
      return
    }
    if (!this.running) return this.#release()

    this.video = document.createElement('video')
    this.video.muted = true
    this.video.playsInline = true
    this.video.srcObject = this.stream
    await this.video.play().catch(() => {})
    this.#startWorker()
  }

  #startWorker() {
    this.onStatus('loading', settings.engine === 'holistic' ? 'Cargando el modelo de seguimiento corporal…' : 'Cargando los modelos de manos y cara…')
    this.worker = new Worker(new URL('./visionWorker.js', import.meta.url), { type: 'module' })
    this.worker.onmessage = ({ data }) => this.#message(data)
    this.worker.onerror = (event) => this.#fail(event.message || 'No se pudo iniciar el detector.')
    const base = import.meta.env.BASE_URL
    const models = Object.fromEntries(Object.entries(settings.models).map(([k, v]) => [k, base + v]))
    this.worker.postMessage({
      type: 'init',
      options: { engine: settings.engine, delegate: settings.delegate, confidence: settings.confidence, models },
    })
  }

  /** Cambia de motor sin volver a pedir la cámara. */
  restart() {
    if (!this.running || !this.stream) return
    this.#stopWorker()
    this.#startWorker()
  }

  #message(data) {
    if (data.type === 'ready') {
      this.delegate = data.delegate
      this.engine = data.engine
      this.inFlight = false
      this.onStatus('running', data.delegate)
      this.#pump()
    } else if (data.type === 'result') {
      this.inFlight = false
      // Promedios para el diagnóstico
      const now = performance.now()
      if (this.lastResult) {
        const fps = 1000 / (now - this.lastResult)
        this.stats.fps += (fps - this.stats.fps) * 0.1
      }
      this.lastResult = now
      this.stats.ms += (data.ms - this.stats.ms) * 0.1
      this.onResult(data)
    } else if (data.type === 'skipped') {
      this.inFlight = false
    } else if (data.type === 'blocked') {
      this.blocked = (this.blocked ?? 0) + 1
    } else if (data.type === 'error') {
      this.#fail(data.message)
    }
  }

  #fail(message) {
    this.onStatus('error', `El detector falló: ${message}`)
    this.stop()
  }

  /** Envía un cuadro nuevo solo cuando terminó el anterior. */
  #pump = async () => {
    if (!this.running || !this.worker) return
    const video = this.video
    const interval = 1000 / settings.camera.fps
    const now = performance.now()
    if (
      !this.inFlight &&
      !document.hidden &&
      video.readyState >= 2 &&
      video.currentTime !== this.lastVideoTime &&
      now - (this.lastSent ?? 0) >= interval * 0.9
    ) {
      this.inFlight = true
      this.lastVideoTime = video.currentTime
      this.lastSent = now
      try {
        const bitmap = await createImageBitmap(video)
        if (this.worker) this.worker.postMessage({ type: 'frame', bitmap, time: now }, [bitmap])
        else bitmap.close()
      } catch {
        this.inFlight = false
      }
    }
    this.timer = setTimeout(this.#pump, 8)
  }

  #stopWorker() {
    clearTimeout(this.timer)
    if (this.worker) {
      // Un resultado que llegue después de apagar no debe procesarse
      this.worker.onmessage = null
      this.worker.postMessage({ type: 'close' })
    }
    this.worker = null
    this.inFlight = false
  }

  #release() {
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = null
  }

  stop() {
    this.running = false
    this.#stopWorker()
    this.#release()
    if (this.video) this.video.srcObject = null
    this.video = null
    this.lastResult = null
  }
}
