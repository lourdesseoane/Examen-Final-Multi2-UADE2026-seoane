import { profile } from '../data/profile.js'
import { el } from './dom.js'

/** Controles fijos: marca, volver, navegación de paneles y ayudas según el estado. */
export function createHud(root, experience, { onGestures, onHead }) {
  // data-no-dwell: el índice no los activa (entrar y abrir se confirman con la palma;
  // los interruptores de cámara y la marca se usan con mouse o teclado)
  const home = el('button', { type: 'button', class: 'brand', 'data-no-dwell': true, onclick: () => experience.goIntro() },
    el('span', { class: 'brand-mark', 'aria-hidden': 'true' }),
    el('span', {}, profile.subject),
  )
  const back = el('button', { type: 'button', class: 'button button--back', onclick: () => experience.leave() },
    el('span', { 'aria-hidden': 'true' }, '←'), ' Volver a la red', el('kbd', {}, 'Esc'))
  const gestureToggle = el('button', { type: 'button', class: 'button button--gestures', 'data-no-dwell': true, onclick: onGestures },
    el('span', { class: 'status-dot', 'aria-hidden': 'true' }), el('span', { class: 'gesture-label' }, 'Gestos'))
  // Interruptor de la perspectiva con la cabeza: aparece solo con la cámara encendida
  const headToggle = el('button', {
    type: 'button',
    class: 'button button--head',
    role: 'switch',
    'aria-checked': 'false',
    title: 'La vista acompaña los movimientos de tu cabeza',
    'data-no-dwell': true,
    onclick: onHead,
  }, el('span', { class: 'status-dot', 'aria-hidden': 'true' }), 'Cabeza')
  headToggle.hidden = true

  const enter = el('button', { type: 'button', class: 'button button--primary', 'data-no-dwell': true, onclick: () => experience.enter() })
  const prev = el('button', { type: 'button', class: 'button button--icon', 'aria-label': 'Panel anterior', onclick: () => step(-1) }, '←')
  const next = el('button', { type: 'button', class: 'button button--icon', 'aria-label': 'Panel siguiente', onclick: () => step(1) }, '→')
  const read = el('button', { type: 'button', class: 'button' })
  const count = el('span', { class: 'panel-count', 'aria-live': 'polite' })
  const hint = el('p', { class: 'hint' })

  function step(direction) {
    experience.step(direction)
  }
  read.addEventListener('click', () => {
    const { mode, panel } = experience.state
    if (mode === 'panel') experience.closePanel()
    else experience.readPanel(Math.max(panel, 0))
  })

  const nav = el('div', { class: 'panel-nav' }, prev, count, next, read)

  // Conexión: abrir la seleccionada / volver a la red
  const relationButton = el('button', { type: 'button', class: 'button button--primary', 'data-no-dwell': true })
  relationButton.addEventListener('click', () => {
    if (experience.state.mode === 'relation') experience.closeRelation()
    else experience.openRelation()
  })

  // Laboratorio: las mismas transformaciones que los gestos, con mouse o teclado
  const labButtons = [
    ['pulse', 'Expandir', 'Enter'],
    ['morph', 'Forma', '→'],
    ['transform', 'Comportamiento', '←'],
    ['contract', 'Contraer', 'F'],
    ['palette', 'Paleta', 'T'],
  ].map(([action, label, key]) =>
    el('button', { type: 'button', class: 'button lab-tool', 'data-no-dwell': true, onclick: () => experience.labAction(action) },
      label, el('kbd', {}, key)))
  const labState = el('p', { class: 'lab-state', 'aria-live': 'polite' })
  const labTools = el('div', { class: 'lab-tools', role: 'toolbar', 'aria-label': 'Transformaciones del laboratorio' }, ...labButtons)
  const labExit = el('button', { type: 'button', class: 'button button--back', 'data-no-dwell': true, onclick: () => experience.leaveLab() },
    el('span', { 'aria-hidden': 'true' }, '←'), ' Salir del laboratorio', el('kbd', {}, 'Esc'))

  const top = el('header', { class: 'hud-top' }, home, back, labExit, headToggle, gestureToggle)
  const bottom = el('div', { class: 'hud-bottom' }, enter, relationButton, labState, labTools, nav, hint)
  root.append(top, bottom)

  let gesturesOn = false
  const render = (state) => {
    const { mode, focusId, panel, relationId } = state
    const inside = mode === 'node' || mode === 'panel'
    const lab = mode === 'lab'
    root.dataset.mode = mode
    back.hidden = !inside
    labExit.hidden = !lab
    home.hidden = mode === 'intro' || lab
    const focused = focusId && experience.byId.get(focusId)
    enter.hidden = mode !== 'network' || !focused
    if (focused) enter.textContent = `Ingresar a ${focused.data.title}`
    const relation = relationId && experience.relationLines.items.find((i) => i.relation.id === relationId)
    relationButton.hidden = !relation || (mode !== 'network' && mode !== 'relation')
    if (relation) {
      relationButton.textContent = mode === 'relation'
        ? 'Volver a la red'
        : `Abrir la conexión ${relation.from.data.tag} — ${relation.to.data.tag}`
    }
    labTools.hidden = !lab || !experience.labReady
    labState.hidden = labTools.hidden
    if (lab) {
      const d = experience.lab.description
      labState.textContent = `${d.form} · ${d.mode} · ${d.layer} · paleta ${d.palette}`
    }
    nav.hidden = !inside
    if (inside) {
      const items = experience.panels.items
      const current = items[panel]?.panel
      const name = current?.title ?? current?.name ?? current?.heading ?? 'Panel'
      count.textContent = panel >= 0 ? `${panel + 1} / ${items.length} · ${name}` : `${items.length} paneles`
      read.textContent = mode === 'panel' ? 'Ver todo el espacio' : 'Leer'
      // «Leer» abre el panel: con gestos se confirma con la palma
      read.toggleAttribute('data-no-dwell', mode !== 'panel')
    }
    hint.textContent = hintFor(mode, focused, gesturesOn, relation, experience.labReady)
    bottom.hidden = mode === 'intro'
  }
  experience.subscribe(render)

  return {
    setHead(cameraOn, on) {
      headToggle.hidden = !cameraOn
      headToggle.classList.toggle('is-on', on)
      headToggle.setAttribute('aria-checked', String(on))
    },
    setGestures(on, label) {
      gesturesOn = on
      gestureToggle.classList.toggle('is-on', on)
      gestureToggle.querySelector('.gesture-label').textContent = label
      render(experience.state)
    },
  }
}

function hintFor(mode, focused, gestures, relation, labReady) {
  if (mode === 'lab') {
    if (!labReady) return 'Entrando al laboratorio…'
    return gestures
      ? 'Índice: guiar · Palma: expandir · Victoria: forma · Dos victorias: comportamiento · Puño: contraer (sostenido: salir) · Pulgar: paleta · E: música'
      : 'Mové el mouse para guiar las partículas · Clic: expandir · → forma · ← comportamiento · F contraer · T paleta · E música · Esc salir'
  }
  if (mode === 'relation') return gestures ? 'Puño: volver a la red' : 'Esc o clic fuera del panel: volver a la red'
  if (gestures) {
    if (mode === 'network') {
      if (relation) return 'Palma abierta: abrir la conexión · Puño: soltar la selección'
      return focused
        ? 'Palma abierta: entrar · Victoria / dos victorias: otro nodo · Puño: soltar la selección'
        : 'Índice sobre un nodo o una conexión para seleccionarlo · Pulgar arriba: laboratorio · Puño: inicio'
    }
    if (mode === 'node') return 'Índice sobre un panel: seleccionarlo · Palma: abrirlo · Victoria: siguiente · Dos victorias: anterior · Puño: volver a la red'
    if (mode === 'panel') return 'Victoria: siguiente · Dos victorias: anterior · Puño: volver al espacio'
    return ''
  }
  if (mode === 'network') {
    if (relation) return 'Clic otra vez o Enter para abrir la conexión · Esc para soltar'
    return focused
      ? 'Clic otra vez o Enter para ingresar · Flechas para cambiar de nodo · Esc para soltar'
      : 'Arrastrá para girar · Rueda para acercarte · Clic en un nodo o en una conexión · L: laboratorio'
  }
  if (mode === 'node') return 'Clic en un panel para leerlo · Flechas para recorrerlos · Arrastrá para mirar alrededor · Esc: volver a la red'
  if (mode === 'panel') return '← → para pasar de imagen o panel · Esc para volver al espacio'
  return ''
}
