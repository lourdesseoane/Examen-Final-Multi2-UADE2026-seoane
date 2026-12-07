const directions = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/** Teclado: flechas para moverse, Enter para entrar, +/- para el zoom, Esc para volver. */
export function bindKeyboard(experience, { onDiagnostics }) {
  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
    if (document.querySelector('dialog[open]')) return
    const target = event.target
    const typing = target.closest?.('input, textarea, select, [contenteditable="true"]')
    const control = target.closest?.('button, a, input')
    const { mode } = experience.state

    if (event.key === 'Escape') {
      event.preventDefault()
      experience.back()
      return
    }
    if (typing) return

    if (directions[event.key]) {
      event.preventDefault()
      experience.move(...directions[event.key])
      // El foco de teclado acompaña al elemento elegido
      requestAnimationFrame(() => syncFocus(experience))
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      // Los botones resuelven su propia acción
      if (control) return
      event.preventDefault()
      experience.activate()
      requestAnimationFrame(() => syncFocus(experience))
      return
    }
    if (event.key === '+' || event.key === '=') return experience.zoom(0.12)
    if (event.key === '-' || event.key === '_') return experience.zoom(-0.12)
    // Modo de diagnóstico (solo disponible en desarrollo o con ?diagnostico)
    if (event.key === 'd' || event.key === 'D') return onDiagnostics()
    // Laboratorio: L lo abre desde la red; adentro, F contrae y T cambia la paleta
    const key = event.key.toLowerCase()
    if (key === 'l' && mode === 'network') return experience.openLab()
    if (mode === 'lab' && key === 'f') return experience.labAction('contract')
    if (mode === 'lab' && key === 't') return experience.labAction('palette')
    // E: muestra el reproductor y reproduce / pausa y lo oculta (solo con el laboratorio listo)
    if (key === 'e') {
      if (mode === 'lab' && experience.labReady && !event.repeat) experience.music?.toggle()
      return
    }

    const number = Number(event.key)
    if (number >= 1 && number <= experience.nodes.length && mode !== 'intro') {
      if (mode === 'network') experience.focus(experience.nodes[number - 1].id, { approach: true })
      else experience.selectPanel(number - 1)
    }
  })
}

/** Lleva el foco del navegador al nodo o panel elegido, sin desplazar la página. */
function syncFocus(experience) {
  const { mode, focusId, panel } = experience.state
  let element = null
  if (mode === 'network' && focusId) {
    const index = experience.nodes.findIndex((n) => n.id === focusId)
    element = document.querySelectorAll('.label')[index]
  } else if ((mode === 'node' || mode === 'panel') && panel >= 0) {
    element = experience.panels.items[panel]?.element
  }
  if (element && document.activeElement !== element) element.focus({ preventScroll: true })
}
