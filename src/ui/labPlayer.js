import { el } from './dom.js'

/**
 * Tarjeta del reproductor del laboratorio: título, artista, álbum, anterior / siguiente
 * y un indicador de reproducción. Los botones se eligen con el mouse, con el teclado
 * o con la permanencia del índice (no llevan data-no-dwell).
 */
export function createLabPlayer(root, music, experience) {
  const icon = (d) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 16 16')
    svg.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('d', d)
    svg.append(path)
    return svg
  }
  const prev = el('button', { type: 'button', class: 'lab-player-button', 'aria-label': 'Canción anterior', onclick: () => music.step(-1) },
    icon('M3 3v10M13 3 5.5 8 13 13z'))
  const next = el('button', { type: 'button', class: 'lab-player-button', 'aria-label': 'Canción siguiente', onclick: () => music.step(1) },
    icon('M13 3v10M3 3l7.5 5L3 13z'))
  const status = el('span', { class: 'lab-player-status', role: 'img' }, el('i'), el('i'), el('i'), el('i'))
  const title = el('p', { class: 'lab-player-title', 'aria-live': 'polite' })
  const card = el('aside', { class: 'lab-player', 'aria-label': 'Reproductor del laboratorio' },
    title,
    el('dl', { class: 'lab-player-meta' },
      el('div', {}, el('dt', {}, 'Artista'), el('dd', {}, music.artist)),
      el('div', {}, el('dt', {}, 'Álbum'), el('dd', {}, music.album)),
    ),
    el('div', { class: 'lab-player-controls' }, prev, status, next),
  )
  card.inert = true
  root.append(card)

  let shown = null
  let swap = 0
  music.subscribe(() => {
    const open = music.open
    if (open !== shown) {
      shown = open
      card.classList.toggle('is-open', open)
      // Cerrada no se puede enfocar ni elegir con el índice
      card.inert = !open
      if (!open && card.contains(document.activeElement)) document.activeElement.blur()
    }
    // El título cambia con un fundido breve
    const name = music.track.title
    if (title.dataset.title !== name) {
      title.dataset.title = name
      clearTimeout(swap)
      if (!title.textContent) title.textContent = name
      else {
        title.classList.add('is-changing')
        swap = setTimeout(() => {
          title.textContent = name
          title.classList.remove('is-changing')
        }, 180)
      }
    }
    const playing = music.playing
    status.classList.toggle('is-playing', playing)
    status.setAttribute('aria-label', playing ? 'Reproduciendo' : 'En pausa')
  })

  // Al salir del laboratorio (por cualquier camino) la música se pausa y la tarjeta se va
  experience.subscribe((state) => {
    if (state.mode !== 'lab') music.close()
  })

  return card
}
