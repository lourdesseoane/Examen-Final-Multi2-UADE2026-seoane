import { createCocina } from './cocina.js'
import { createMapping } from './mapping.js'
import { createEmociones } from './emociones.js'
import { createHerramientas } from './herramientas.js'
import { createReflexion } from './reflexion.js'

/**
 * Figuras disponibles. Cada función recibe los uniformes del nodo y devuelve
 * { group, update(dt, time) }, con un radio aproximado de 1.
 */
export const forms = {
  cocina: createCocina,
  mapping: createMapping,
  emociones: createEmociones,
  herramientas: createHerramientas,
  reflexion: createReflexion,
}
