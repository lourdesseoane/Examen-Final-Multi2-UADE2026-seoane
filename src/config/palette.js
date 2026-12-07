/**
 * PALETA EXPERIMENTAL
 * Todos los colores del proyecto salen de este archivo: la escena 3D los lee
 * directamente y la interfaz los recibe como variables CSS (ver applyPalette).
 */

export const base = {
  abyss: '#03060f', // negro azulado: el fondo más profundo
  petrol: '#06222e', // azul petróleo muy oscuro
  violet: '#1a0f3a', // violeta profundo
  ink: '#050a14', // texto sobre superficies claras
  text: '#e8f0f4', // texto principal
  textSoft: '#a3b7c4', // texto secundario
  dust: '#7fb6cf', // partículas del ambiente
}

/**
 * Identidad de cada nodo.
 *  main:  color que identifica al nodo
 *  hot:   brillos y puntos de mayor energía
 *  deep:  sombras del nodo
 *  space: color que toma el ambiente al entrar
 *  paper: superficie clara de los paneles de lectura
 */
export const nodeColors = {
  cocina: {
    main: '#ff7350',
    hot: '#ffc46b',
    deep: '#4a1020',
    space: '#4a1a1c',
    paper: '#ffe9df',
  },
  mapping: {
    main: '#3f74ff',
    hot: '#9fd0ff',
    deep: '#0a1552',
    space: '#0d1f66',
    paper: '#e2eaff',
  },
  emociones: {
    main: '#a565ff',
    hot: '#f0a6ff',
    deep: '#2a0f5c',
    space: '#34176b',
    paper: '#f0e6ff',
  },
  herramientas: {
    main: '#1fd8c4',
    hot: '#a4fff0',
    deep: '#04404a',
    space: '#06484d',
    paper: '#ddf8f3',
  },
  reflexion: {
    main: '#f5bd3d',
    hot: '#fff0b0',
    deep: '#4a3008',
    space: '#43310f',
    paper: '#fdf2d3',
  },
}

/**
 * LABORATORIO: paletas más intensas que las de la red. El pulgar arriba pasa
 * a la siguiente. space es el fondo (siempre oscuro); colors, los acentos.
 */
export const labPalettes = [
  { name: 'Floración', space: '#14062a', colors: ['#ff3d8b', '#ffb627', '#19e3c4', '#8a5cff'] },
  { name: 'Marea', space: '#04172a', colors: ['#00c2ff', '#ff6b4a', '#ffe14d', '#ff2bd6'] },
  { name: 'Ácido', space: '#0d1a06', colors: ['#b6ff3b', '#ff3bd4', '#3bd1ff', '#ffd23b'] },
  { name: 'Aurora', space: '#061a1c', colors: ['#3bffb0', '#8a5cff', '#ff5ca8', '#5ce1ff'] },
  { name: 'Brasa', space: '#1f0806', colors: ['#ff4d1a', '#ffc21a', '#ff1a75', '#ffe6a8'] },
]

/** Color de la interfaz cuando no hay ningún nodo activo (cian). */
export const neutralAccent = '#5fd4f2'

/** Pasa la paleta base a variables CSS. */
export function applyPalette(root = document.documentElement) {
  root.style.setProperty('--abyss', base.abyss)
  root.style.setProperty('--petrol', base.petrol)
  root.style.setProperty('--violet', base.violet)
  root.style.setProperty('--ink', base.ink)
  root.style.setProperty('--text', base.text)
  root.style.setProperty('--text-soft', base.textSoft)
  root.style.setProperty('--accent', neutralAccent)
}
