import * as settings from '../config/settings.js'
import { el } from './dom.js'

/**
 * MODO DE DIAGNÓSTICO (tecla D)
 * Solo existe en desarrollo (npm run dev) o con ?diagnostico en la dirección.
 * Dibuja un esquema de los puntos detectados (nunca la imagen de la cámara) y
 * muestra por qué cada gesto se activa o no, para ajustar los umbrales en vivo.
 */
export const diagnosticsAvailable =
  import.meta.env.DEV || new URLSearchParams(location.search).has('diagnostico')

const HAND_LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]]

const POSE = { point: 'índice', victory: 'victoria', palm: 'palma', fist: 'puño', thumbUp: 'pulgar', none: '—' }
const FINGER = { index: 'índ', middle: 'med', ring: 'anu', pinky: 'meñ', thumb: 'pul', top: 'arriba' }

const fields = [
  ['gestures', 'finger', 'extended', 'Dedo estirado (más de)', 0.6, 1, 0.01],
  ['gestures', 'finger', 'curled', 'Dedo cerrado (menos de)', 0.4, 0.9, 0.01],
  ['gestures', 'finger', 'pointMiddle', 'Índice: medio por debajo de', 0.5, 0.9, 0.01],
  ['gestures', null, 'stable', 'Pose estable (ms)', 0, 400, 10],
  ['gestures', 'dwell', 'time', 'Permanencia del índice (ms)', 400, 2000, 50],
  ['gestures', 'palm', 'hold', 'Una palma: tiempo (ms)', 100, 1500, 10],
  ['gestures', 'bothPalms', 'hold', 'Dos palmas: tiempo (ms)', 100, 2000, 10],
  ['gestures', 'victory', 'hold', 'Victoria: tiempo (ms)', 100, 1200, 10],
  ['gestures', 'fist', 'hold', 'Puño: tiempo (ms)', 100, 1200, 10],
  ['head', 'turn', 'yaw', 'Cabeza: giro para el máximo', 0.08, 0.5, 0.01],
  ['head', 'move', 'x', 'Cabeza: desplazamiento para el máximo', 0.06, 0.4, 0.01],
  ['head', 'network', 'yaw', 'Cabeza en la red: giro de la mirada', 0, 0.6, 0.01],
  ['head', 'network', 'shift', 'Cabeza en la red: paralaje', 0, 0.3, 0.01],
  ['head', 'node', 'yaw', 'Cabeza en los nodos: giro de la mirada', 0, 0.6, 0.01],
  ['head', 'node', 'shift', 'Cabeza en los nodos: paralaje', 0, 4, 0.05],
]

export function createDiagnostics(root, gestures) {
  if (!diagnosticsAvailable) return { toggle() {}, update() {} }

  const canvas = el('canvas', { width: 256, height: 192, class: 'diag-canvas', 'aria-label': 'Esquema de los puntos detectados' })
  const readout = el('pre', { class: 'tuner-readout' })
  const engine = el('select', { 'aria-label': 'Motor de detección' },
    el('option', { value: 'holistic' }, 'Holistic (cara, cuerpo, manos)'),
    el('option', { value: 'manos-cara' }, 'Manos + cara (más rápido)'),
  )
  const delegate = el('select', { 'aria-label': 'Procesador' },
    el('option', { value: 'CPU' }, 'CPU'),
    el('option', { value: 'GPU' }, 'GPU'),
  )
  engine.value = settings.vision.engine
  delegate.value = settings.vision.delegate
  const apply = () => {
    settings.vision.engine = engine.value
    settings.vision.delegate = delegate.value
    gestures.tracker.restart()
  }
  engine.addEventListener('change', apply)
  delegate.addEventListener('change', apply)

  const copy = el('button', { type: 'button', class: 'button', 'data-no-dwell': true }, 'Copiar valores')
  copy.addEventListener('click', async () => {
    const text = ['gestures', 'head', 'vision']
      .map((k) => `export const ${k} = ${JSON.stringify(settings[k], null, 2)}`)
      .join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
      copy.textContent = 'Copiado'
    } catch {
      readout.textContent = text
      copy.textContent = 'Valores abajo'
    }
    setTimeout(() => (copy.textContent = 'Copiar valores'), 1600)
  })

  const panel = el('aside', { class: 'tuner', 'aria-label': 'Diagnóstico de seguimiento', 'data-no-dwell': true },
    el('h2', {}, 'Diagnóstico'),
    el('p', {}, 'Solo para desarrollo. Los cambios se aplican en vivo; para conservarlos, copiá los valores a config/settings.js.'),
    canvas,
    readout,
    el('div', { class: 'diag-row' }, engine, delegate),
    ...fields.map(([group, section, key, label, min, max, step]) => {
      const target = section ? settings[group][section] : settings[group]
      const value = el('output', {}, String(target[key]))
      const input = el('input', { type: 'range', min, max, step, value: target[key], 'aria-label': label })
      input.addEventListener('input', () => {
        target[key] = Number(input.value)
        value.textContent = input.value
      })
      return el('label', {}, el('span', {}, label, value), input)
    }),
    copy,
  )
  panel.hidden = true
  root.append(panel)
  const ctx = canvas.getContext('2d')

  function draw(last) {
    const W = canvas.width
    const H = canvas.height
    ctx.fillStyle = '#02050c'
    ctx.fillRect(0, 0, W, H)
    if (!last) return
    // Espejado, como lo ve la persona
    const P = (p) => [(1 - p.x) * W, p.y * H]
    for (const [group, color] of [[last.face, '#5fd4f2'], [last.pose, '#a3b7c4']]) {
      if (!group) continue
      ctx.fillStyle = color
      for (const p of Object.values(group)) {
        const [x, y] = P(p)
        ctx.fillRect(x - 2, y - 2, 4, 4)
      }
    }
    const tracked = gestures.output?.tracked ?? []
    for (const hand of last.hands ?? []) {
      const pose = tracked.find((t) => t.key === hand.handedness)?.pose ?? 'none'
      ctx.strokeStyle = { point: '#5fd4f2', victory: '#a565ff', palm: '#1fd8c4', fist: '#ff7350' }[pose] ?? '#a3b7c4'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      for (const [a, b] of HAND_LINKS) {
        ctx.moveTo(...P(hand.landmarks[a]))
        ctx.lineTo(...P(hand.landmarks[b]))
      }
      ctx.stroke()
      ctx.fillStyle = '#fff'
      ctx.font = '11px sans-serif'
      const [wx, wy] = P(hand.landmarks[0])
      ctx.fillText(`${hand.handedness === 'Left' ? 'izq' : 'der'} · ${POSE[pose]}`, wx - 20, Math.min(H - 4, wy + 14))
    }
  }

  const tick = (ok) => (ok ? '✓' : '✗')
  const pct = (v) => `${Math.round((v ?? 0) * 100)}%`
  const f2 = (v) => (v ?? 0).toFixed(2)

  function handLines(t) {
    const side = t.key === 'Left' ? 'Izquierda' : t.key === 'Right' ? 'Derecha' : t.key
    const v = t.hand.fingers
    const lines = [`${side}: ${POSE[t.pose]}  (lectura: ${POSE[t.raw]}) · vel ${f2(t.speed)}`]
    lines.push('  ' + Object.entries(FINGER).filter(([k]) => k in v).map(([k, n]) => `${n} ${f2(v[k])}`).join(' ') + ` · pulgar sobre la mano ${f2(t.hand.thumbTop)}`)
    for (const [pose, checks] of Object.entries(t.checks)) {
      const parts = Object.entries(checks).map(([k, ok]) => `${FINGER[k]}${tick(ok)}`).join(' ')
      lines.push(`  ${POSE[pose].padEnd(8)} ${parts}`)
    }
    return lines
  }

  return {
    toggle() {
      panel.hidden = !panel.hidden
    },
    /** Se llama en cada cuadro; solo trabaja con el panel abierto. */
    update() {
      if (panel.hidden || copy.textContent !== 'Copiar valores') return
      const t = gestures.tracker
      const h = gestures.head
      const out = gestures.output
      const xp = gestures.experience
      draw(t.running ? gestures.last : null)
      const allow = gestures.allow ?? {}
      const g = settings.gestures
      const d = gestures.dwell
      const palms = out?.tracked?.filter((x) => x.pose === 'palm').length ?? 0
      const p = out?.progress ?? {}
      const target = d.node ? `nodo ${d.node}` : d.element ? (d.element.getAttribute('aria-label') || d.element.textContent || '').trim().slice(0, 28) : '—'
      const selected = xp.state.mode === 'node' || xp.state.mode === 'panel'
        ? (xp.state.panel >= 0 ? `panel ${xp.state.panel + 1}` : 'ningún panel')
        : xp.state.focusId ?? 'ningún nodo'
      const r = h.raw
      readout.textContent = [
        t.running ? `${t.engine ?? '…'} · ${t.delegate ?? '…'} · ${t.stats.fps.toFixed(1)} lecturas/s · ${t.stats.ms.toFixed(0)} ms` : 'Cámara apagada',
        `nivel: ${xp.state.mode}${xp.viewer ? ' + visor' : ''} · seleccionado: ${selected}`,
        '',
        `MANOS: ${out?.hands ?? 0} · palmas abiertas: ${palms}`,
        ...(out?.tracked ?? []).flatMap(handLines),
        '',
        'GESTOS (avance · permitido en este nivel)',
        `  dos palmas ${pct(p.bothPalms)} ${tick(allow.enter)}   una palma ${pct(p.palm)} ${tick(allow.confirm)}`,
        `  victoria   ${pct(p.victory)} ${tick(allow.next)}   dos victorias ${pct(p.bothVictory)} ${tick(allow.prev)}`,
        `  puño       ${pct(p.fist)} ${tick(allow.back)}   puño sostenido ${pct(p.fistLong)} ${tick(allow.exit)}`,
        `  pulgar     ${pct(p.thumbUp)} ${tick(allow.lab)}`,
        `  umbrales: estirado > ${g.finger.extended} · cerrado < ${g.finger.curled} · pulgar: plegados < ${g.finger.thumbFold}, arriba > ${g.finger.thumbTop} · estable ${g.stable} ms`,
        xp.state.mode === 'lab'
          ? `LABORATORIO: ${Object.values(xp.lab.description).join(' · ')} · ${xp.lab.linkCount ?? 0} enlaces${xp.labReady ? '' : ' (abriendo)'}`
          : `conexión seleccionada: ${xp.state.relationId ?? '—'}`,
        '',
        `CURSOR: ${out?.pointing ? 'índice activo' : 'quieto (sin índice)'} · ${Math.round(gestures.pointer.x)}, ${Math.round(gestures.pointer.y)} · vel ${Math.round(gestures.pointer.speed)} px/s`,
        `  objetivo: ${target} · permanencia ${pct(d.progress)} de ${g.dwell.time} ms`,
        '',
        `CABEZA: ${gestures.face ? (h.calibrating ? 'calibrando' : 'rostro detectado') : 'sin rostro'}${h.enabled ? '' : ' (apagada)'}`,
        `  vista: x ${f2(h.value.x)} · y ${f2(h.value.y)} · inclinación ${f2(h.value.roll)}`,
        r ? `  giro ${f2(r.yaw)}/${f2(r.pitch)} · desplaz. ${f2(r.moveX)}/${f2(r.moveY)} · incl. ${f2(r.roll)}` : '  lecturas: —',
        '',
        `EVENTOS: ${gestures.eventLog.join(' · ') || '—'}`,
      ].join('\n')
    },
  }
}
