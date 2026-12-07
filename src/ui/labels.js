import { el } from './dom.js'

/**
 * Nombres de los nodos. Son botones reales: se pueden recorrer con Tab
 * y los lectores de pantalla los anuncian.
 */
export class Labels {
  constructor(root, experience) {
    this.experience = experience
    this.root = el('div', { class: 'labels', role: 'group', 'aria-label': 'Nodos de la red' })
    root.append(this.root)
    this.items = experience.nodes.map((node) => {
      const button = el(
        'button',
        { type: 'button', class: 'label', style: `--node:${node.colors.main}` },
        el('span', { class: 'label-tag' }, node.data.tag),
        el('span', { class: 'label-title' }, node.data.title),
        el('span', { class: 'label-action', 'aria-hidden': 'true' }, 'Ingresar'),
      )
      // detail === 0: lo activó el teclado, entonces entra sin pasar por el acercamiento
      button.addEventListener('click', (event) => experience.select(node.id, { direct: event.detail === 0 }))
      button.addEventListener('focus', () => {
        if (button.matches(':focus-visible')) experience.focus(node.id)
      })
      button.addEventListener('pointerenter', () => experience.setHover(node.id))
      button.addEventListener('pointerleave', () => experience.setHover(null))
      this.root.append(button)
      return { node, button }
    })

    experience.subscribe(({ mode, focusId, hoverId }) => {
      this.root.dataset.mode = mode
      this.root.inert = mode !== 'network'
      for (const { node, button } of this.items) {
        button.classList.toggle('is-focused', node.id === focusId)
        button.classList.toggle('is-hover', node.id === hoverId)
        const action = node.id === focusId ? 'Ingresar a' : 'Acercarse a'
        button.setAttribute('aria-label', `${action} ${node.data.title}`)
      }
    })
  }

  update() {
    const { screen, state } = this.experience
    const inNetwork = state.mode === 'network' || state.mode === 'intro'
    for (const { node, button } of this.items) {
      const s = screen.get(node.id)
      const show = inNetwork && s.visible && node.uniforms.uPresence.value > 0.05
      button.classList.toggle('is-dismissed', this.experience.isDismissed(node.id))
      button.style.opacity = show ? String(Math.min(1, node.uniforms.uPresence.value * 1.15)) : '0'
      button.style.visibility = show ? 'visible' : 'hidden'
      button.style.transform = `translate3d(${s.x.toFixed(1)}px, ${(s.y + s.r * 0.95).toFixed(1)}px, 0) translateX(-50%)`
      button.style.zIndex = String(Math.round(1000 - s.depth * 10))
    }
  }
}
