import { profile } from '../data/profile.js'
import { el } from './dom.js'

/** Sector derecho de la pantalla de inicio: presentación personal. */
export function createIntro(root, experience, { onGestures }) {
  const start = el('button', { type: 'button', class: 'button button--primary', onclick: () => experience.start() }, 'Explorar la red')
  const gestures = el('button', { type: 'button', class: 'button', onclick: onGestures }, 'Usar gestos')

  const section = el(
    'section',
    { class: 'intro', 'aria-labelledby': 'intro-name' },
    el('p', { class: 'intro-subject' }, profile.subject),
    el(
      'div',
      { class: 'intro-person' },
      el('div', {}, el('h1', { id: 'intro-name', class: 'intro-name' }, profile.name), el('p', { class: 'intro-career' }, profile.career)),
    ),
    el('p', { class: 'intro-bio' }, profile.bio),
    el('div', { class: 'intro-actions' }, start, gestures),
  )
  root.append(section)

  experience.subscribe(({ mode }) => {
    const visible = mode === 'intro'
    section.classList.toggle('is-hidden', !visible)
    section.inert = !visible
  })
  return section
}
