import * as THREE from 'three'
import { CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js'
import { el } from './dom.js'
import { buildPanel } from './panelContent.js'

const READ_DISTANCE = 6.5 // distancia de lectura del panel de una relación

/**
 * Marcadores de las conexiones interactivas y su panel.
 * El marcador es un botón real: se elige con el índice (permanencia), el mouse
 * o Tab; se abre con la palma, un segundo clic o Enter.
 */
export class RelationLayer {
  constructor(root, stage, experience, lines) {
    this.stage = stage
    this.experience = experience
    this.lines = lines
    this.v = new THREE.Vector3()
    this.root = el('div', { class: 'relations', role: 'group', 'aria-label': 'Conexiones entre proyectos' })
    root.append(this.root)

    this.markers = lines.items.map((item) => {
      const { relation, from, to } = item
      const name = `${from.data.tag} — ${to.data.tag}`
      const button = el(
        'button',
        {
          type: 'button',
          class: 'relation-marker',
          'data-relation': relation.id,
          style: `--a:${from.colors.hot};--b:${to.colors.hot}`,
          'aria-label': `Conexión ${from.data.title} y ${to.data.title}`,
        },
        el('span', { class: 'relation-knot', 'aria-hidden': 'true' }),
        el('span', { class: 'relation-name' }, name),
      )
      // detail === 0: lo activó el teclado (Enter), que abre si ya estaba seleccionada
      // Primer clic: selecciona. Segundo clic: abre (como los nodos)
      button.addEventListener('click', (event) =>
        experience.selectRelation(relation.id, { direct: event.detail === 0, openIfSelected: true }))
      button.addEventListener('pointerenter', () => experience.setRelationHover(relation.id))
      button.addEventListener('pointerleave', () => experience.setRelationHover(null))
      this.root.append(button)
      return { item, button }
    })

    experience.subscribe(({ mode, relationId, relationHover }) => {
      this.root.dataset.mode = mode
      this.root.inert = mode !== 'network'
      for (const { item, button } of this.markers) {
        button.classList.toggle('is-selected', item.relation.id === relationId)
        button.classList.toggle('is-hover', item.relation.id === relationHover)
      }
    })
  }

  update() {
    const { mode } = this.experience.state
    const show = mode === 'network'
    for (const { item, button } of this.markers) {
      const s = this.stage.project(item.mid, this.v)
      const visible = show && s.depth > 1 && s.x > 0 && s.x < this.stage.width && s.y > 0 && s.y < this.stage.height
      button.style.visibility = visible ? 'visible' : 'hidden'
      button.style.opacity = visible ? '1' : '0'
      if (visible) button.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0) translate(-50%, -50%)`
    }
  }

  /** Abre el panel de una relación frente a la cámara y devuelve el encuadre de lectura. */
  open(id, camera, pose) {
    this.close(true)
    const item = this.lines.items.find((i) => i.relation.id === id)
    if (!item) return false
    const { relation, from, to } = item
    const element = buildPanel(
      {
        type: 'text',
        surface: 'paper',
        width: Math.min(500, this.stage.width - 48),
        label: `Conexión · ${from.data.tag} — ${to.data.tag}`,
        title: `${from.data.title} y ${to.data.title}`,
        text: relation.text,
      },
      { colors: from.colors, onMood() {}, openViewer() {} },
    )
    element.classList.add('panel--relation', 'is-reading')
    element.style.width = `${Math.min(500, this.stage.width - 48)}px`
    element.style.setProperty('--max-height', `${Math.max(this.stage.height - 200, 240)}px`)
    const object = new CSS3DObject(element)
    // A escala 1:1 en la distancia de lectura
    object.scale.setScalar((2 * READ_DISTANCE * this.stage.tanHalfFov) / this.stage.height)
    object.position.copy(item.mid)
    object.quaternion.copy(camera.quaternion)
    this.stage.panelScene.add(object)
    element.style.opacity = '0'
    requestAnimationFrame(() => {
      element.style.transition = 'opacity .8s ease'
      element.style.opacity = '1'
    })
    this.current = object
    pose.quaternion.copy(camera.quaternion)
    pose.position.set(0, 0, READ_DISTANCE).applyQuaternion(camera.quaternion).add(item.mid)
    return true
  }

  close(now = false) {
    const object = this.current
    if (!object) return
    this.current = null
    if (now) return object.removeFromParent()
    object.element.style.opacity = '0'
    setTimeout(() => object.removeFromParent(), 600)
  }
}
