import { el } from './dom.js'

/**
 * Imágenes y videos de public/media/.
 * En data/nodes.js las rutas se escriben relativas a esa carpeta: 'tp1/captura-01.jpg'.
 * Si el archivo todavía no existe, se muestra un espacio «pendiente» con la ruta
 * exacta donde hay que guardarlo, en lugar de una imagen rota.
 */

const VIDEO = /\.(mp4|webm|mov|m4v)$/i

export const isVideo = (src) => VIDEO.test(src ?? '')

// Los nombres pueden tener espacios o acentos: cada parte de la ruta se codifica
export const mediaUrl = (src) =>
  /^(https?:)?\/\//.test(src) || src.startsWith('/')
    ? src
    : `${import.meta.env.BASE_URL}media/${src.split('/').map(encodeURIComponent).join('/')}`

/** Espacio reservado para un archivo que falta. */
export function pendingSlot(src, kind = 'Imagen') {
  return el(
    'div',
    { class: 'media-pending', role: 'img', 'aria-label': `${kind} pendiente: ${src}` },
    el('span', { class: 'media-pending-kind' }, `${kind} pendiente`),
    el('code', {}, `public/media/${src}`),
  )
}

/** Imagen que se reemplaza por el espacio pendiente si no carga. */
export function picture(item, { ratio } = {}) {
  const frame = el('div', { class: 'media-frame' })
  if (ratio) frame.style.aspectRatio = String(ratio)
  if (!item?.src) {
    frame.append(pendingSlot('…'))
    return frame
  }
  const img = el('img', { src: mediaUrl(item.src), alt: item.alt ?? '', draggable: 'false', loading: 'lazy' })
  img.addEventListener('error', () => img.replaceWith(pendingSlot(item.src)))
  frame.append(img)
  return frame
}

/**
 * Reproductor con controles propios: botones grandes que se pueden elegir con el
 * índice o con el teclado. Nunca se reproduce solo.
 */
export function player(item, { ratio = 16 / 9 } = {}) {
  const frame = el('div', { class: 'media-frame media-frame--video' })
  frame.style.aspectRatio = String(ratio)
  const video = el('video', {
    src: mediaUrl(item.src),
    poster: item.poster ? mediaUrl(item.poster) : null,
    preload: 'metadata',
    playsinline: true,
    'aria-label': item.alt ?? item.caption ?? 'Video',
  })
  video.muted = true
  frame.append(video)

  const play = el('button', { type: 'button', class: 'control' }, 'Reproducir')
  const sound = el('button', { type: 'button', class: 'control' }, 'Activar sonido')
  const progress = el('input', {
    type: 'range',
    class: 'progress',
    min: '0',
    max: '1000',
    value: '0',
    step: '1',
    'aria-label': 'Avance del video',
  })
  const controls = el('div', { class: 'video-controls' }, play, progress, sound)

  play.addEventListener('click', () => {
    if (video.paused) {
      // Solo un video suena a la vez
      document.querySelectorAll('video').forEach((v) => v !== video && v.pause())
      video.play().catch(() => {})
    } else video.pause()
  })
  sound.addEventListener('click', () => {
    video.muted = !video.muted
    sound.textContent = video.muted ? 'Activar sonido' : 'Silenciar'
  })
  const paint = () => {
    const r = video.duration ? video.currentTime / video.duration : 0
    progress.value = String(Math.round(r * 1000))
    progress.style.setProperty('--done', `${r * 100}%`)
  }
  progress.addEventListener('input', () => {
    if (video.duration) video.currentTime = (Number(progress.value) / 1000) * video.duration
    paint()
  })
  video.addEventListener('timeupdate', paint)
  video.addEventListener('play', () => (play.textContent = 'Pausar'))
  video.addEventListener('pause', () => (play.textContent = 'Reproducir'))
  video.addEventListener('ended', () => (play.textContent = 'Reproducir'))
  video.addEventListener('error', () => {
    frame.replaceChildren(pendingSlot(item.src, 'Video'))
    controls.hidden = true
  })

  return { frame, controls, video }
}

/** Imagen o video según la extensión del archivo. */
export function mediaItem(item, options) {
  if (isVideo(item?.src)) {
    const p = player(item, options)
    return { element: el('div', { class: 'media-item' }, p.frame, p.controls), video: p.video }
  }
  return { element: el('div', { class: 'media-item' }, picture(item, options)), video: null }
}
