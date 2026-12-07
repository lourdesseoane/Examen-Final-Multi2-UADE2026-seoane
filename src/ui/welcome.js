import { el } from './dom.js'
import { base, nodeColors } from '../config/palette.js'
import { reducedMotion } from '../config/settings.js'

/*
 * PORTADA DE BIENVENIDA
 * Una capa que aparece antes de la presentación. No cambia nada de la experiencia:
 * cuando se atraviesa (clic, tecla o gesto), se desvanece y deja a la vista la
 * presentación de siempre.
 *
 *   cámara   usa el mismo controlador de gestos (no crea otra cámara ni otro detector)
 *   gesto    cualquier pose reconocida de la mano, estable y sostenida HOLD ms
 *   audio    el loop ambiental empieza con esa primera acción (sistema de sonido existente)
 *
 * Mientras está visible, los gestos, el teclado y la rueda no actúan sobre la experiencia.
 */

const TEXT =
  'Este espacio reúne mi recorrido por Diseño Multimedia II a través de los proyectos, herramientas y experimentaciones que formaron parte de la cursada. Es una cartografía de los procesos, aprendizajes y descubrimientos que ampliaron mi manera de pensar y explorar el diseño, combinando lo visual con lo interactivo.'

// Gesto para empezar: cualquier pose que el detector ya reconoce (no hace falta una en particular)
const POSES = new Set(['point', 'palm', 'victory', 'fist', 'thumbUp'])
const HOLD = 800 // ms sostenida
const GAP = 160 // ms de pérdida tolerada
const MAX_SPEED = 2.5 // palmas por segundo: una mano que pasa de largo no cuenta
const LEAVE = 1300 // ms de la transición

export function createWelcome(root, { experience, gestures, sound }) {
  const canvas = el('canvas', { class: 'welcome-net', 'aria-hidden': 'true' })
  // Sin «disabled»: un botón deshabilitado puede dejar pasar el clic a la portada y empezar
  const camOn = el('button', { type: 'button', class: 'welcome-cam', onclick: () => camOn.ariaDisabled !== 'true' && gestures.start() }, 'Activar cámara')
  const camOff = el('button', { type: 'button', class: 'welcome-cam', onclick: () => camOff.ariaDisabled !== 'true' && gestures.stop() }, 'Desactivar cámara')
  const camState = el('span', { class: 'welcome-cam-state', 'aria-live': 'polite' })
  const hint = el('p', { class: 'welcome-hint' }, 'Hacé cualquier gesto o clic para comenzar.')

  const section = el(
    'section',
    { class: 'welcome', 'aria-labelledby': 'welcome-title' },
    canvas,
    el(
      'div',
      { class: 'welcome-main' },
      el('h1', { id: 'welcome-title', class: 'welcome-title' }, 'Diseño Multimedia II'),
      el('p', { class: 'welcome-subtitle' }, 'Un recorrido por mi proceso creativo.'),
      el('p', { class: 'welcome-text' }, TEXT),
      el('p', { class: 'welcome-thanks' }, 'Gracias por estar acá.'),
      hint,
      el('div', { class: 'welcome-cam-row' }, camOn, el('span', { class: 'welcome-sep', 'aria-hidden': 'true' }, '/'), camOff, camState),
    ),
    el(
      'footer',
      { class: 'welcome-foot' },
      el('p', { class: 'welcome-credit' }, 'Docente: Maximiliano Parlagreco · UADE · 2026'),
      el('p', { class: 'welcome-author' }, 'Lourdes Seoane'),
    ),
  )

  // Lo que queda detrás no se puede enfocar mientras la portada está visible
  // (salvo los diálogos: el aviso de la cámara tiene que poder leerse y cerrarse)
  const behind = [...root.children].filter((node) => node.tagName !== 'DIALOG').map((node) => [node, node.inert])
  for (const [node] of behind) node.inert = true
  root.append(section)
  gestures.hold = true

  let leaving = false
  let frame = 0

  /* ───────── Cámara ───────── */

  function setCamera(on, label = '') {
    const loading = !on && /Cargando/.test(label)
    camState.textContent = on ? 'Cámara activa' : loading ? 'Iniciando cámara…' : 'Cámara desactivada'
    camState.classList.toggle('is-on', on)
    camOn.ariaDisabled = String(on || loading)
    camOff.ariaDisabled = String(!on && !loading)
  }
  setCamera(gestures.running)

  /* ───────── Comenzar ───────── */

  function go() {
    if (leaving) return
    leaving = true
    sound.begin() // el loop empieza una sola vez y sigue hacia la presentación
    gestures.hold = false // desde acá manda el sistema de gestos de siempre
    section.classList.add('is-leaving')
    section.inert = true
    setTimeout(close, LEAVE)
  }

  function close() {
    cancelAnimationFrame(frame)
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('wheel', onWheel, true)
    window.removeEventListener('resize', resize)
    section.remove()
    for (const [node, inert] of behind) node.inert = inert
    experience.notify() // la presentación vuelve a aplicar su propio estado
  }

  section.addEventListener('click', (event) => {
    if (event.target.closest('button')) return // los controles de la cámara no empiezan
    go()
  })

  // Teclado: Enter o espacio empiezan; el resto no llega a la experiencia
  function onKey(event) {
    if (leaving || document.querySelector('dialog[open]')) return
    if (event.key === 'Tab') return
    if (event.key === 'd' || event.key === 'D') return // modo de diagnóstico (solo desarrollo)
    event.stopImmediatePropagation()
    if ((event.key === 'Enter' || event.key === ' ') && !event.target.closest?.('button')) {
      event.preventDefault()
      go()
    }
  }
  function onWheel(event) {
    if (leaving) return
    event.stopImmediatePropagation()
    event.preventDefault()
  }
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('wheel', onWheel, { capture: true, passive: false })

  // Si la experiencia empieza por otro camino, la portada se retira
  experience.subscribe(({ mode }) => {
    if (mode !== 'intro') go()
  })

  /* ───────── Gesto ───────── */

  const pose = { since: 0, seen: 0 }
  function watchGesture(now) {
    const out = gestures.running ? gestures.output : null
    const intentional = out?.tracked?.some((t) => POSES.has(t.pose) && t.speed < MAX_SPEED)
    if (intentional) {
      if (!pose.since || now - pose.seen > GAP) pose.since = now
      pose.seen = now
    } else if (pose.since && now - pose.seen > GAP) pose.since = 0
    const progress = pose.since ? Math.min(1, (now - pose.since) / HOLD) : 0
    hint.style.setProperty('--progress', progress.toFixed(3))
    if (progress >= 1) go()
  }

  /* ───────── Red de fondo ───────── */

  const ctx = canvas.getContext('2d')
  let W = 0
  let H = 0
  let dpr = 1
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    W = window.innerWidth
    H = window.innerHeight
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
  }
  resize()
  window.addEventListener('resize', resize)

  const net = buildNetwork()
  const start = performance.now()
  function draw(now) {
    if (!leaving) watchGesture(now)
    const t = ((now - start) / 1000) * (reducedMotion.matches ? 0.2 : 1)
    const yaw = t * 0.018
    const pitch = Math.sin(t * 0.05) * 0.08
    const cy = Math.cos(yaw)
    const sy = Math.sin(yaw)
    const cp = Math.cos(pitch)
    const sp = Math.sin(pitch)
    const scale = Math.max(W, H) * 0.62
    // Proyección en perspectiva de cada punto (la red gira despacio en el espacio)
    for (const p of net.points) {
      const x = p.x * cy - p.z * sy
      let z = p.x * sy + p.z * cy
      const y = p.y * cp - z * sp
      z = p.y * sp + z * cp
      const k = 2.6 / (z + 3.2)
      p.sx = W * 0.56 + x * scale * k * 0.5
      p.sy = H * 0.5 + (y + Math.sin(t * 0.3 + p.phase) * 0.006) * scale * k * 0.5
      p.depth = Math.max(0, Math.min(1, (1.4 - z) / 2.8))
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)
    ctx.lineWidth = 0.6
    for (const [a, b, alpha] of net.links) {
      const pa = net.points[a]
      const pb = net.points[b]
      ctx.strokeStyle = `rgba(150, 190, 220, ${(alpha * (0.35 + 0.65 * Math.min(pa.depth, pb.depth))).toFixed(3)})`
      ctx.beginPath()
      ctx.moveTo(pa.sx, pa.sy)
      ctx.lineTo(pb.sx, pb.sy)
      ctx.stroke()
    }
    // Pulsos que recorren algunas conexiones, muy tenues
    for (const pulse of net.pulses) {
      const [a, b] = net.links[pulse.link]
      const u = (t * pulse.speed + pulse.offset) % 1
      const pa = net.points[a]
      const pb = net.points[b]
      ctx.fillStyle = `rgba(${pulse.rgb}, ${(0.5 * Math.sin(u * Math.PI)).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(pa.sx + (pb.sx - pa.sx) * u, pa.sy + (pb.sy - pa.sy) * u, 1.1, 0, Math.PI * 2)
      ctx.fill()
    }
    for (const p of net.points) {
      const glow = p.bright ? 0.35 + 0.25 * Math.sin(t * 0.8 + p.phase) : 0.22
      ctx.fillStyle = `rgba(${p.rgb}, ${(glow * (0.4 + 0.6 * p.depth)).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(p.sx, p.sy, p.size * (0.6 + 0.6 * p.depth), 0, Math.PI * 2)
      ctx.fill()
    }
    frame = requestAnimationFrame(draw)
  }
  frame = requestAnimationFrame(draw)

  return { element: section, setCamera, dismiss: go, get active() { return !leaving } }
}

/** Red abierta: nodos dispersos en un volumen ancho, unidos a sus vecinos y con ramificaciones. */
function buildNetwork() {
  let seed = 7
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join(', ')
  const accents = Object.values(nodeColors).map((c) => hex(c.main))
  const dust = hex(base.dust)
  const points = []
  // Grupos sueltos (no una figura cerrada): la red se extiende hacia los bordes
  const hubs = Array.from({ length: 7 }, () => ({ x: (random() - 0.4) * 3.2, y: (random() - 0.5) * 1.8, z: (random() - 0.5) * 1.8 }))
  for (let i = 0; i < 170; i++) {
    const h = hubs[i % hubs.length]
    const spread = 0.35 + random() * 0.55
    const bright = random() < 0.07
    points.push({
      x: h.x + (random() - 0.5) * spread * 2,
      y: h.y + (random() - 0.5) * spread * 1.2,
      z: h.z + (random() - 0.5) * spread * 1.6,
      phase: random() * 6.28,
      size: bright ? 1.5 : 0.7 + random() * 0.6,
      bright,
      rgb: bright ? accents[Math.floor(random() * accents.length)] : dust,
    })
  }
  // Ramificaciones: cadenas cortas que salen de algunos puntos
  for (let r = 0; r < 14; r++) {
    let from = points[Math.floor(random() * points.length)]
    const dir = { x: random() - 0.5, y: (random() - 0.5) * 0.6, z: random() - 0.5 }
    for (let s = 0; s < 4; s++) {
      const step = 0.12 + random() * 0.12
      const p = {
        x: from.x + dir.x * step * 2 + (random() - 0.5) * 0.08,
        y: from.y + dir.y * step * 2 + (random() - 0.5) * 0.08,
        z: from.z + dir.z * step * 2,
        phase: random() * 6.28,
        size: 0.6,
        bright: false,
        rgb: dust,
        parent: points.indexOf(from),
      }
      points.push(p)
      from = p
    }
  }
  const links = []
  const seen = new Set()
  const add = (a, b, alpha) => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`
    if (a === b || seen.has(key)) return
    seen.add(key)
    links.push([a, b, alpha])
  }
  points.forEach((p, i) => {
    if (p.parent !== undefined) return add(p.parent, i, 0.11)
    // Cada punto se une a sus dos vecinos más cercanos (si están cerca)
    const near = points
      .map((q, j) => [j, (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2])
      .filter(([j, d]) => j !== i && d < 0.3 && points[j].parent === undefined)
      .sort((a, b) => a[1] - b[1])
      .slice(0, 2)
    for (const [j] of near) add(i, j, 0.09 + random() * 0.05)
  })
  // Algunos hilos largos unen grupos lejanos
  for (let i = 0; i < 9; i++) add(Math.floor(random() * 170), Math.floor(random() * 170), 0.05)
  const pulses = Array.from({ length: 10 }, () => ({
    link: Math.floor(random() * links.length),
    speed: 0.05 + random() * 0.08,
    offset: random(),
    rgb: accents[Math.floor(random() * accents.length)],
  }))
  return { points, links, pulses }
}
