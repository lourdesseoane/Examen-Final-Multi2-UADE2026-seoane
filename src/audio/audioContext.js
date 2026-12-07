/*
 * Un único AudioContext para toda la experiencia: el ambiente, los efectos y la
 * música del laboratorio comparten el mismo.
 *
 * Los navegadores solo dejan sonar audio después de una acción del usuario: el
 * contexto se crea recién cuando la página ya recibió un clic, un toque o una tecla,
 * y se reanuda con cada nueva acción por si el navegador lo suspendió.
 */

let context = null
const waiting = new Set()

/** Devuelve el contexto (lo crea si ya hubo una acción del usuario) o null. */
export function getAudioContext() {
  if (context) return context
  const Context = window.AudioContext ?? window.webkitAudioContext
  const activated = navigator.userActivation ? navigator.userActivation.hasBeenActive : true
  if (!Context || !activated) return null
  context = new Context()
  for (const fn of waiting) fn(context)
  waiting.clear()
  return context
}

/** Llama a fn con el contexto en cuanto exista. */
export function whenAudioReady(fn) {
  if (context) fn(context)
  else waiting.add(fn)
}

// Primera acción válida: crea el contexto; las siguientes lo reanudan si hace falta
const unlock = () => {
  const ctx = getAudioContext()
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {})
}
for (const type of ['pointerdown', 'pointerup', 'keydown', 'touchend']) {
  window.addEventListener(type, unlock, { capture: true, passive: true })
}
