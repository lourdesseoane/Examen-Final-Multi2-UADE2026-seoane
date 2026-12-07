import { el } from './dom.js'

/* Glifos abstractos de cada gesto: no dibujan manos, solo la idea del movimiento. */
const glyphs = {
  point: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="15" stroke-dasharray="70 30"/><circle cx="24" cy="24" r="4" class="fill"/></svg>',
  palm: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="28" r="7"/><path d="M24 18V6M17 20l-5-10M31 20l5-10M15 28H5M33 28h10"/></svg>',
  bothPalms: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="13" cy="28" r="5"/><circle cx="35" cy="28" r="5"/><path d="M13 21v-9M8 22l-3-6M18 22l3-6M35 21v-9M30 22l-3-6M40 22l3-6"/></svg>',
  victory: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M17 8l7 22 7-22"/><circle cx="24" cy="35" r="5" class="fill"/></svg>',
  fist: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="15"/><circle cx="24" cy="24" r="6" class="fill"/></svg>',
  bothVictory: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 10l5 16 5-16M32 10l5 16 5-16"/><circle cx="11" cy="32" r="4" class="fill"/><circle cx="37" cy="32" r="4" class="fill"/></svg>',
  thumbUp: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 26V7"/><path d="M18 13l6-6 6 6"/><rect x="14" y="27" width="20" height="13" rx="4" class="fill"/></svg>',
}

export const gestureGuide = [
  ['bothPalms', 'Dos palmas abiertas', 'En el inicio, mostralas juntas un momento para entrar a la red.'],
  ['point', 'Índice', 'Guía el cursor. Mantenelo sobre un nodo, una conexión o un panel para seleccionarlo.'],
  ['palm', 'Una palma abierta', 'Entra en lo seleccionado: el nodo, la conexión o el panel.'],
  ['victory', 'Una mano en victoria', 'Índice y medio estirados: avanza al contenido siguiente.'],
  ['bothVictory', 'Dos manos en victoria', 'Retrocede al contenido anterior.'],
  ['fist', 'Puño', 'Cierra y vuelve al nivel anterior.'],
  ['thumbUp', 'Pulgar arriba', 'Desde la red, abre el laboratorio. Adentro, los gestos transforman los patrones.'],
]

export function glyph(key) {
  const icon = el('span', { class: 'gesture-glyph' })
  icon.innerHTML = glyphs[key]
  return icon
}

/** Ventana de permiso con la explicación de los gestos y el uso de la cámara. */
export function createGestureDialog(root, { onAccept }) {
  const status = el('p', { class: 'dialog-status', role: 'status' })
  const accept = el('button', { type: 'button', class: 'button button--primary' }, 'Activar cámara')
  const cancel = el('button', { type: 'button', class: 'button' }, 'Ahora no')
  const dialog = el(
    'dialog',
    { class: 'gesture-dialog', 'aria-labelledby': 'gesture-title' },
    el('h2', { id: 'gesture-title' }, 'Explorar con el cuerpo'),
    el('ul', { class: 'gesture-guide' },
      ...gestureGuide.map(([key, title, text]) =>
        el('li', {}, glyph(key), el('div', {}, el('strong', {}, title), el('span', {}, text))),
      ),
    ),
    el('p', { class: 'dialog-privacy' },
      'La imagen de la cámara no se muestra ni se guarda: se analiza en este navegador y solo se usan las posiciones de las manos y del rostro. El rostro solo cambia la perspectiva (se puede apagar con «Cabeza»). Los envíos externos de MediaPipe están bloqueados. Podés apagar la cámara en cualquier momento con el botón «Gestos».'),
    status,
    el('div', { class: 'dialog-actions' }, accept, cancel),
  )
  accept.addEventListener('click', onAccept)
  cancel.addEventListener('click', () => dialog.close())
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close()
  })
  root.append(dialog)
  return {
    open() {
      status.textContent = ''
      accept.disabled = false
      if (!dialog.open) dialog.showModal()
      accept.focus()
    },
    close: () => dialog.close(),
    setStatus(text, busy = false) {
      status.textContent = text
      accept.disabled = busy
    },
    get isOpen() {
      return dialog.open
    },
  }
}

/** Punto de luz que sigue al índice. Es un cursor, no una representación de la mano. */
export function createHandCursor(root) {
  const cursor = el('div', { class: 'hand-cursor', 'aria-hidden': 'true' }, el('span', { class: 'hand-core' }))
  cursor.hidden = true
  root.append(cursor)
  return {
    element: cursor,
    set({ x, y, steady = 0, pinched = false, progress = 0, kind = 'free', visible }) {
      cursor.hidden = !visible
      if (!visible) return
      cursor.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`
      cursor.style.setProperty('--steady', steady.toFixed(2))
      cursor.style.setProperty('--progress', progress.toFixed(3))
      cursor.dataset.kind = kind
      cursor.classList.toggle('is-pinched', pinched)
    },
  }
}

/** Aviso breve en la parte inferior. */
export function createToast(root) {
  const toast = el('p', { class: 'toast', role: 'status' })
  toast.hidden = true
  root.append(toast)
  let timer
  return {
    show(text, ms = 5000) {
      toast.textContent = text
      toast.hidden = false
      clearTimeout(timer)
      timer = setTimeout(() => (toast.hidden = true), ms)
    },
  }
}
