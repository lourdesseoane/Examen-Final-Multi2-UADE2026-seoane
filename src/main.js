import './styles/main.css'
import { applyPalette } from './config/palette.js'
import * as settings from './config/settings.js'
import { nodes as nodeData, links } from './data/nodes.js'
import { Stage } from './scene/stage.js'
import { CameraRig } from './scene/cameraRig.js'
import { NetworkNode } from './scene/networkNode.js'
import { Connections } from './scene/connections.js'
import { Atmosphere } from './scene/atmosphere.js'
import { Web } from './scene/web.js'
import { PanelField } from './ui/panelField.js'
import { Experience } from './core/experience.js'
import { createIntro } from './ui/intro.js'
import { Labels } from './ui/labels.js'
import { createHud } from './ui/hud.js'
import { bindPointer } from './input/pointer.js'
import { bindKeyboard } from './input/keyboard.js'
import { GestureController } from './gestures/gestureController.js'
import { createDiagnostics } from './ui/diagnostics.js'
import { MediaViewer } from './ui/mediaViewer.js'
import { relations } from './data/relations.js'
import { RelationLines } from './scene/relations.js'
import { RelationLayer } from './ui/relations.js'
import { LabScene } from './lab/labScene.js'
import { LabAccess } from './lab/labAccess.js'
import { LabMusic } from './lab/labMusic.js'
import { createLabPlayer } from './ui/labPlayer.js'
import { Soundscape } from './audio/soundscape.js'
import { createWelcome } from './ui/welcome.js'
import { LabSound } from './audio/labSound.js'
import * as THREE from 'three'

applyPalette()

const canvas = document.querySelector('#scene')
const ui = document.querySelector('#ui')
const stage = new Stage(canvas, document.querySelector('#panels'))

// Escena 3D
const nodes = nodeData.map((data, i) => new NetworkNode(data, i, stage.sharedUniforms))
const byId = new Map(nodes.map((n) => [n.id, n]))
const connections = new Connections(links, byId)
const atmosphere = new Atmosphere(stage.sharedUniforms)
const web = new Web(nodes, links)
// Conexiones interactivas y laboratorio
const relationLines = new RelationLines(relations, byId)
let experience
const labAccess = new LabAccess(settings.lab.access, ui, () => experience.openLab())
const lab = new LabScene(new THREE.Vector3(...settings.lab.access), stage.sharedUniforms)
stage.scene.add(
  atmosphere.group,
  web.group,
  connections.group,
  relationLines.group,
  labAccess.group,
  lab.group,
  ...nodes.map((n) => n.group),
)

// Paneles y estado
const panels = new PanelField(stage, document.querySelector('#measure'), {
  onSelect: (index) => experience.readPanel(index),
  onFocus: (index) => {
    if (experience.state.mode === 'node' && experience.state.panel !== index) {
      experience.selectPanel(index, { look: false })
    }
  },
  onMood: (mood) => experience.setMood(mood),
  onViewer: (items, index, node) => experience.mediaViewer.open(items, index, node),
})
const rig = new CameraRig(stage.camera)
experience = new Experience({ stage, rig, nodes, connections, web, atmosphere, panels, relationLines, lab, labAccess })

// Interfaz y entradas
const labels = new Labels(ui, experience)
const relationLayer = new RelationLayer(ui, stage, experience, relationLines)
experience.relationLayer = relationLayer
const gestures = new GestureController(experience, ui)
const openGestures = () => gestures.toggle()
createIntro(ui, experience, { onGestures: openGestures })
const hud = createHud(ui, experience, { onGestures: openGestures, onHead: () => gestures.toggleHead() })
gestures.onHead = (cameraOn, on) => hud.setHead(cameraOn, on)
const diagnostics = createDiagnostics(ui, gestures)
experience.mediaViewer = new MediaViewer(ui, experience)
// Música del laboratorio (tecla E): el análisis alimenta la capa de audio de la escena
const music = new LabMusic()
lab.audio = music.bands
experience.music = music
createLabPlayer(ui, music, experience)
// Sonido general: ambiente en loop, selección de tarjetas y entrada a cada nodo
const sound = new Soundscape(experience, music)
// Sonidos generativos del laboratorio (sintetizados, sin archivos): uno por gesto
const labSound = new LabSound(experience, music)
// Portada de bienvenida: se ve antes de la presentación y se atraviesa con un clic o un gesto
const welcome = createWelcome(ui, { experience, gestures, sound })
gestures.onStatus = (on, label) => {
  hud.setGestures(on, label)
  welcome.setCamera(on, label)
}
bindPointer(canvas, experience)
bindKeyboard(experience, { onDiagnostics: () => diagnostics.toggle() })

window.addEventListener('resize', () => {
  stage.resize()
  experience.resize()
})

// Bucle principal
let last = performance.now()
function frame(now) {
  const dt = Math.min((now - last) / 1000, 1 / 20)
  last = now
  gestures.update(dt)
  music.update(dt)
  experience.update(dt, now / 1000)
  labSound.update(dt)
  labels.update()
  relationLayer.update()
  diagnostics.update()
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

// Acceso para pruebas en desarrollo
if (import.meta.env.DEV) window.__proto = { experience, stage, rig, gestures, settings, music, sound, welcome, labSound }
