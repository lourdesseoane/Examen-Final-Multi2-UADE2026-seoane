import { el } from './dom.js'
import { mediaItem } from './media.js'

/**
 * Visor ampliado de imágenes y videos.
 * Flechas, saludo o botones para recorrer; Esc, puño o «Volver» para cerrar.
 */
export class MediaViewer {
  constructor(root, experience) {
    this.experience = experience
    this.items = []
    this.index = 0
    this.current = null

    this.stage = el('div', { class: 'viewer-stage' })
    this.caption = el('p', { class: 'viewer-caption' })
    this.count = el('span', { class: 'viewer-count', 'aria-live': 'polite' })
    this.title = el('p', { class: 'viewer-title' })
    this.prev = el('button', { type: 'button', class: 'viewer-nav viewer-nav--prev', 'aria-label': 'Anterior' }, '←')
    this.next = el('button', { type: 'button', class: 'viewer-nav viewer-nav--next', 'aria-label': 'Siguiente' }, '→')
    this.closeButton = el('button', { type: 'button', class: 'button viewer-close' },
      el('span', { 'aria-hidden': 'true' }, '←'), ' Volver', el('kbd', {}, 'Esc'))
    this.prev.addEventListener('click', () => this.step(-1))
    this.next.addEventListener('click', () => this.step(1))
    this.closeButton.addEventListener('click', () => this.close())

    this.element = el(
      'div',
      { class: 'viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Imagen ampliada' },
      el('header', { class: 'viewer-top' }, this.title, this.count, this.closeButton),
      this.prev,
      this.stage,
      this.next,
      this.caption,
    )
    this.element.hidden = true
    // Clic en el fondo: cerrar
    this.element.addEventListener('click', (event) => {
      if (event.target === this.element) this.close()
    })
    root.append(this.element)
  }

  get isOpen() {
    return !this.element.hidden
  }

  open(items, index = 0, node) {
    if (!items?.length) return
    this.items = items
    this.opener = document.activeElement
    this.element.style.setProperty('--main', node?.colors.main ?? 'var(--accent)')
    this.element.style.setProperty('--hot', node?.colors.hot ?? 'var(--accent)')
    this.title.textContent = node?.data.title ?? ''
    this.element.hidden = false
    document.querySelectorAll('.panel video').forEach((v) => v.pause())
    this.show(index)
    this.closeButton.focus({ preventScroll: true })
    this.experience.notify()
  }

  show(index) {
    this.index = (index + this.items.length) % this.items.length
    this.current?.video?.pause()
    const item = this.items[this.index]
    this.current = mediaItem(item)
    this.stage.replaceChildren(this.current.element)
    this.caption.textContent = item.caption ?? item.alt ?? ''
    this.caption.hidden = !this.caption.textContent
    const many = this.items.length > 1
    this.count.textContent = many ? `${this.index + 1} / ${this.items.length}` : ''
    this.prev.hidden = this.next.hidden = !many
  }

  step(dir) {
    if (this.items.length > 1) this.show(this.index + dir)
    return true
  }

  close() {
    if (!this.isOpen) return
    this.current?.video?.pause()
    this.element.hidden = true
    this.stage.replaceChildren()
    this.opener?.focus?.({ preventScroll: true })
    this.experience.notify()
  }
}
