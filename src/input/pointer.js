/** Mouse y pantalla táctil: girar arrastrando, rueda para el zoom, clic para elegir. */
export function bindPointer(canvas, experience) {
  const { rig } = experience
  let drag = null

  const setPointer = (x, y) => {
    experience.pointer.x = x
    experience.pointer.y = y
    experience.pointer.active = true
    rig.pointer.x = (x / window.innerWidth) * 2 - 1
    rig.pointer.y = -((y / window.innerHeight) * 2 - 1)
  }

  window.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' || drag) setPointer(event.clientX, event.clientY)
    // En el laboratorio el mouse hace lo mismo que el índice: las partículas lo siguen
    if (experience.state.mode === 'lab' && event.target === canvas) {
      experience.lab.setPointer(event.clientX, event.clientY, true)
    }
    if (drag) {
      const dx = event.clientX - drag.x
      const dy = event.clientY - drag.y
      drag.distance += Math.abs(dx) + Math.abs(dy)
      if (drag.distance > 6) {
        drag.moved = true
        rig.rotate(dx * 0.0042, dy * 0.0036)
      }
      drag.x = event.clientX
      drag.y = event.clientY
      return
    }
    // Solo el canvas responde: sobre la interfaz no hay que marcar nodos
    if (event.target !== canvas) return experience.setHover(null)
    if (experience.state.mode === 'network') {
      const id = experience.pick(event.clientX, event.clientY)
      experience.setHover(id)
      canvas.style.cursor = id ? 'pointer' : 'grab'
    } else {
      canvas.style.cursor = experience.state.mode === 'intro' ? 'pointer' : 'grab'
    }
  })

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    drag = { x: event.clientX, y: event.clientY, distance: 0, moved: false }
    canvas.setPointerCapture(event.pointerId)
    setPointer(event.clientX, event.clientY)
  })

  const finish = (event) => {
    if (!drag) return
    const { moved } = drag
    drag = null
    if (event.type === 'pointercancel' || moved) return
    const { mode } = experience.state
    if (mode === 'intro') experience.start()
    else if (mode === 'network') {
      const id = experience.pick(event.clientX, event.clientY, event.pointerType === 'touch' ? 24 : 0)
      if (id) experience.select(id)
    } else if (mode === 'panel') experience.closePanel()
    else if (mode === 'relation') experience.closeRelation()
    else if (mode === 'lab') experience.labAction('pulse') // clic: onda expansiva
  }
  canvas.addEventListener('pointerup', finish)
  canvas.addEventListener('pointercancel', finish)

  document.addEventListener('pointerleave', () => {
    experience.pointer.active = false
    experience.setHover(null)
  })

  window.addEventListener(
    'wheel',
    (event) => {
      // Si el panel que se lee tiene texto para desplazar, se respeta
      const scroller = event.target.closest?.('.panel-body')
      if (scroller && scroller.scrollHeight > scroller.clientHeight + 2) return
      if (event.target.closest?.('.intro, dialog, .tuner')) return
      event.preventDefault()
      const lines = event.deltaMode === 1 ? 33 : 1
      const delta = Math.max(-120, Math.min(120, event.deltaY * lines))
      experience.zoom(-delta * 0.0011)
    },
    { passive: false },
  )
}
