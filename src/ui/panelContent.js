import { el } from './dom.js'
import { mediaItem, picture } from './media.js'
import { createArt } from './placeholderArt.js'

/**
 * Contenido de cada tipo de panel. Para sumar un tipo nuevo, agregá acá una
 * función con su nombre y usalo como `type` en data/nodes.js.
 * Lo que todavía no existe (archivos, enlaces, textos) se muestra como pendiente.
 */

/** Texto con *cursivas* (por ejemplo, títulos de obras) sin interpretar HTML. */
function rich(text) {
  return String(text)
    .split(/\*([^*]+)\*/)
    .map((part, i) => (i % 2 ? el('em', {}, part) : part))
    .filter((part) => part !== '')
}

const paragraphs = (text, cls = 'panel-copy') =>
  [text].flat().filter(Boolean).map((t) => el('p', { class: cls }, ...rich(t)))

/** Lista de nombre y descripción, con el estilo de las reflexiones. */
const entries = (list) =>
  list?.length
    ? el('dl', { class: 'panel-reflection panel-entries' },
        ...list.flatMap(([label, text]) => [el('dt', {}, label), el('dd', {}, ...rich(text))]))
    : null

/** Nota visible de algo que falta completar. */
const pending = (text) => text && el('p', { class: 'panel-pending' }, text)

/** Enlace a otra pestaña, o aviso de que la URL todavía no se cargó. */
function link({ label, url }) {
  if (!url) {
    return el('span', { class: 'link is-pending', 'aria-disabled': 'true' }, label, el('small', {}, 'enlace pendiente'))
  }
  return el('a', { class: 'link', href: url, target: '_blank', rel: 'noopener noreferrer' },
    label, el('span', { 'aria-hidden': 'true' }, ' ↗'), el('span', { class: 'visually-hidden' }, ' (se abre en otra pestaña)'))
}

const linkList = (links) =>
  links?.length ? el('div', { class: 'panel-links' }, ...links.map(link)) : null

/** Botón que envuelve una imagen para verla ampliada. */
function openable(content, label, onOpen) {
  const button = el('button', { type: 'button', class: 'media-open', 'aria-label': label }, content)
  button.addEventListener('click', onOpen)
  return button
}

const builders = {
  title: (panel) => [
    el('h1', { class: 'panel-display' }, panel.title),
    panel.text && el('p', { class: 'panel-lead' }, panel.text),
  ],

  text: (panel) => [
    panel.label && el('p', { class: 'panel-kicker' }, panel.label),
    el('h2', { class: 'panel-heading' }, panel.title),
    ...paragraphs(panel.text),
    entries(panel.entries),
    pending(panel.pending),
    linkList(panel.links),
  ],

  quote: (panel) => [el('blockquote', { class: 'panel-quote' }, panel.text)],

  list: (panel) => [
    el('h2', { class: 'panel-heading' }, panel.title),
    el('ul', { class: 'panel-list' }, ...panel.items.map((item) => el('li', {}, item))),
  ],

  tags: (panel) => [
    el('h2', { class: 'panel-heading' }, panel.title),
    panel.text && el('p', { class: 'panel-copy' }, panel.text),
    el('ul', { class: 'panel-tags' }, ...panel.items.map((item) => el('li', {}, item))),
  ],

  /** Una imagen; con clic (o el índice) se amplía. Sin `src` usa una imagen de prueba. */
  image(panel, { colors, openViewer }) {
    const ratio = panel.ratio ?? 1.5
    const media = panel.src
      ? picture(panel, { ratio })
      : createArt(panel.art ?? 0, colors, panel.width ?? 400, Math.round((panel.width ?? 400) / ratio))
    const content = panel.src ? openable(media, `Ampliar: ${panel.title ?? 'imagen'}`, () => openViewer([panel], 0)) : media
    return [
      el('figure', { class: 'panel-figure' }, content,
        el('figcaption', {}, el('strong', {}, panel.title ?? ''), panel.text ? ` ${panel.text}` : null)),
    ]
  },

  /** Varias imágenes o videos: se recorren con ← →, el saludo, o ampliándolas. */
  gallery(panel, { openViewer, api }) {
    const items = panel.items ?? []
    const ratio = panel.ratio ?? 16 / 10
    if (!items.length) {
      return [el('h2', { class: 'panel-heading' }, panel.title), pending('Todavía no hay archivos para esta galería.')]
    }
    const stage = el('div', { class: 'gallery-stage' })
    const caption = el('p', { class: 'panel-caption' })
    const count = el('span', { class: 'gallery-count', 'aria-live': 'polite' })
    let index = 0
    let current = null

    const show = (i) => {
      index = (i + items.length) % items.length
      current?.video?.pause()
      const item = items[index]
      current = mediaItem(item, { ratio })
      const isVideo = !!current.video
      stage.replaceChildren(
        isVideo ? current.element : openable(current.element, `Ampliar imagen ${index + 1} de ${items.length}`, () => openViewer(items, index)),
      )
      caption.replaceChildren(...(item.caption ? [item.caption] : []))
      caption.hidden = !item.caption
      count.textContent = `${index + 1} / ${items.length}`
    }

    const prev = el('button', { type: 'button', class: 'control', 'aria-label': 'Anterior' }, '←')
    const next = el('button', { type: 'button', class: 'control', 'aria-label': 'Siguiente' }, '→')
    const zoom = el('button', { type: 'button', class: 'control' }, 'Ampliar')
    prev.addEventListener('click', () => show(index - 1))
    next.addEventListener('click', () => show(index + 1))
    zoom.addEventListener('click', () => openViewer(items, index))
    show(0)

    // El saludo recorre la galería; en los extremos pasa al panel vecino
    api.step = (dir) => {
      const target = index + dir
      if (target < 0 || target >= items.length) return false
      show(target)
      return true
    }
    api.pause = () => current?.video?.pause()

    return [
      el('h2', { class: 'panel-heading' }, panel.title),
      panel.text && el('p', { class: 'panel-copy' }, panel.text),
      stage,
      caption,
      el('div', { class: 'gallery-controls' }, prev, count, next, zoom),
    ]
  },

  video(panel, { api }) {
    const item = mediaItem(panel, { ratio: panel.ratio ?? 16 / 9 })
    api.pause = () => item.video?.pause()
    return [
      panel.heading && el('h2', { class: 'panel-heading' }, panel.heading),
      item.element,
      el('p', { class: 'panel-caption' }, el('strong', {}, panel.title ?? ''), panel.text ? ` ${panel.text}` : null),
    ]
  },

  links: (panel) => [
    el('h2', { class: 'panel-heading' }, panel.title),
    panel.text && el('p', { class: 'panel-copy' }, panel.text),
    linkList(panel.links),
  ],

  /** Objetivo, solución y qué cambiaría: el texto se respeta tal cual. */
  reflection: (panel) => [
    el('h2', { class: 'panel-heading' }, panel.title ?? 'Reflexión'),
    el('dl', { class: 'panel-reflection' },
      ...panel.parts.flatMap(([label, text]) => [el('dt', {}, label), el('dd', {}, text)])),
  ],

  /** Texto largo de lectura (por ejemplo, la reflexión final). */
  essay: (panel) => [
    panel.label && el('p', { class: 'panel-kicker' }, panel.label),
    el('h2', { class: 'panel-heading' }, panel.title),
    ...paragraphs(panel.text, 'panel-essay'),
    pending(panel.pending),
  ],

  /** Herramienta: qué es, cómo funciona (entrada → proceso → salida), posibilidades y límites. */
  // El esquema, las posibilidades y las limitaciones aparecen solo si están cargados
  tool: (panel) => [
    el('p', { class: 'panel-kicker' }, panel.kind ?? 'Herramienta'),
    el('h2', { class: 'panel-heading panel-heading--tool' }, panel.name),
    ...paragraphs(panel.what),
    panel.flow && el('ol', { class: 'flow', 'aria-label': 'Cómo funciona' },
      ...[['Entrada', panel.flow[0]], ['Proceso', panel.flow[1]], ['Salida', panel.flow[2]]].map(([label, text]) =>
        el('li', {}, el('span', { class: 'flow-label' }, label), el('span', {}, text)))),
    (panel.can || panel.limits) && el('div', { class: 'tool-columns' },
      panel.can && el('div', {}, el('h3', {}, 'Posibilidades'), el('ul', {}, ...panel.can.map((t) => el('li', {}, t)))),
      panel.limits && el('div', {}, el('h3', {}, 'Limitaciones'), el('ul', {}, ...panel.limits.map((t) => el('li', {}, t))))),
    panel.when && el('p', { class: 'tool-when' }, el('strong', {}, 'Cuándo conviene. '), panel.when),
    linkList(panel.links),
  ],

  /** Referencia: imagen, nombre, autoría, descripción y relación con el proyecto. */
  reference(panel, { openViewer }) {
    const image = panel.image ? { src: panel.image, alt: panel.name } : null
    const media = picture(image, { ratio: 16 / 9 })
    return [
      image ? openable(media, `Ampliar: ${panel.name}`, () => openViewer([image], 0)) : media,
      el('p', { class: 'panel-kicker' }, panel.project ?? 'Referencia'),
      el('h2', { class: 'panel-heading' }, panel.name),
      el('p', { class: 'reference-author' }, panel.author ?? 'Autoría pendiente'),
      panel.description ? el('p', { class: 'panel-copy' }, ...rich(panel.description)) : pending('Pendiente: breve descripción.'),
      el('p', { class: 'reference-relation' }, el('strong', {}, 'Relación con el proyecto. '), panel.relation),
      linkList(panel.links),
    ]
  },

  moods(panel, { onMood }) {
    const buttons = panel.moods.map((mood) => {
      const button = el('button', { type: 'button', class: 'mood', 'aria-pressed': 'false', style: `--mood:${mood.color}` }, mood.label)
      button.addEventListener('click', () => {
        const active = button.getAttribute('aria-pressed') === 'true'
        buttons.forEach((b) => b.setAttribute('aria-pressed', 'false'))
        button.setAttribute('aria-pressed', String(!active))
        onMood(active ? null : mood)
      })
      return button
    })
    return [
      el('h2', { class: 'panel-heading' }, panel.title),
      el('p', { class: 'panel-copy' }, panel.text),
      el('div', { class: 'moods' }, ...buttons),
    ]
  },
}

export function buildPanel(panel, context) {
  const build = builders[panel.type]
  if (!build) throw new Error(`No existe el tipo de panel "${panel.type}"`)
  const surface = panel.surface ?? 'dark'
  // api: acciones del panel que usa la navegación (recorrer una galería, pausar videos)
  const api = {}
  const element = el(
    'article',
    {
      class: `panel panel--${panel.type}`,
      tabindex: '0',
      'aria-label': panel.title ?? panel.name ?? panel.text,
      style: `--main:${context.colors.main};--hot:${context.colors.hot};--paper:${context.colors.paper}`,
    },
    el('div', { class: `panel-body surface--${surface}` }, ...build(panel, { ...context, api }).filter(Boolean)),
  )
  element.panelApi = api
  return element
}
