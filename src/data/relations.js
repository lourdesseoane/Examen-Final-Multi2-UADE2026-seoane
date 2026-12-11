/**
 * CONEXIONES INTERACTIVAS DE LA RED
 * Relaciones entre proyectos y aprendizajes. Cada una se dibuja como una línea
 * especial entre dos nodos, con un marcador que se puede seleccionar.
 *   from, to  ids de los nodos (data/nodes.js)
 *   text      explicación breve; puede ser un párrafo o varios: ['…', '…']
 *   bend      curvatura (positivo o negativo, para no superponerse con otras líneas)
 */
export const relations = [
  {
    id: 'tp1-tp3',
    from: 'cocina',
    to: 'emociones',
    text: 'Evolución desde las primeras interacciones con teclado y mouse hasta la utilización de movimientos corporales.',
    bend: -2.6,
  },
  {
    id: 'tp1-herramientas',
    from: 'cocina',
    to: 'herramientas',
    text: 'Primer acercamiento a p5.js y a la programación creativa.',
    bend: -3.2,
  },
  {
    id: 'tp2-referencias',
    from: 'mapping',
    to: 'reflexion',
    text: 'Cómo las referencias visuales y audiovisuales ayudaron a construir El eco del hielo.',
    bend: 3,
  },
  {
    id: 'tp3-herramientas',
    from: 'emociones',
    to: 'herramientas',
    text: 'Relación entre programación, reconocimiento de gestos y generación visual.',
    bend: -2.4,
  },
  {
    id: 'herramientas-reflexion',
    from: 'herramientas',
    to: 'reflexion',
    text: 'Cómo fue cambiando mi manera de utilizar herramientas digitales e inteligencia artificial durante la cursada.',
    bend: 3.4,
  },
  {
    id: 'tp2-herramientas',
    from: 'mapping',
    to: 'herramientas',
    text: 'Relación entre generación audiovisual y videomapping mediante Google Flow y Resolume Arena.',
    bend: 2.6,
  },
]
