/**
 * NODOS Y PANELES
 *
 * Cada nodo:
 *  id        clave de su color en config/palette.js
 *  form      figura 3D (ver scene/forms/index.js)
 *  position  [x, y, z] en la red
 *  radius    tamaño
 *  view      cómo se lo ve por dentro:
 *              yaw       dirección desde la que entra la cámara (radianes)
 *              distance  distancia entre la cámara y el nodo
 *              shift     lugar del nodo en pantalla, [x, y] de -1 a 1
 *  panels    los paneles. Se distribuyen solos alrededor del nodo (ui/panelField.js):
 *            los primeros rodean al nodo y los siguientes quedan a los costados.
 *            Con at: [x, y] (de -1 a 1) y depth se puede fijar un lugar a mano.
 *
 * Tipos de panel (ver ui/panelContent.js):
 *  title       título y bajada
 *  text        título, párrafos, nota pendiente y enlaces
 *  list, tags  listas
 *  gallery     varias imágenes o videos: items: [{ src, alt, caption }]
 *  video       un video: src, title, text
 *  reflection  partes: [['Objetivo', texto], ...]
 *  essay       texto largo
 *  tool        herramienta: what, flow [entrada, proceso, salida], can, limits, when
 *  reference   referencia: name, author, image, description, relation
 *  links       solo enlaces
 * Comunes: surface 'paper' | 'color' | 'dark' | 'none', width en píxeles.
 *
 * ARCHIVOS: las rutas son relativas a public/media/ (por ejemplo 'tp1/captura-01.jpg').
 * Mientras un archivo no exista, el panel muestra un espacio «pendiente» con su ruta.
 * ENLACES: { label, url }. Con url vacía se muestran como «enlace pendiente».
 */

const reflectionLabels = ['Objetivo', 'Solución', 'Si volviera a hacerlo']

export const nodes = [
  {
    id: 'cocina',
    form: 'cocina',
    tag: 'TP1',
    title: 'El festín peludo',
    position: [-11.5, 3.2, 1.5],
    radius: 1.85,
    view: { yaw: 0.35, distance: 10, shift: [0, 0.04] },
    panels: [
      {
        type: 'title',
        surface: 'none',
        width: 600,
        title: 'El festín peludo',
        text: 'Un juego desarrollado en p5.js.',
      },
      {
        type: 'text',
        surface: 'paper',
        width: 420,
        label: 'Presentación',
        title: 'Un restaurante para recorrer',
        text: 'Es un juego ambientado en un restaurante donde el usuario recorre distintos roles y completa misiones para avanzar.',
      },
      {
        type: 'list',
        surface: 'color',
        width: 340,
        title: 'Roles del juego',
        items: ['Repartidor', 'Caja', 'Mozo', 'Bachero', 'Cocinero'],
      },
      {
        type: 'gallery',
        surface: 'dark',
        width: 540,
        title: 'Capturas del juego',
        items: [
          { src: 'tp1/fondo inicio.png', alt: 'Fondo inicio' },
          { src: 'tp1/fondo 1.png', alt: 'Fondo 1' },
          { src: 'tp1/fondo 2.png', alt: 'Fondo 2' },
          { src: 'tp1/fondo 3.png', alt: 'Fondo 3' },
          { src: 'tp1/fondo 4.png', alt: 'Fondo 4' },
          { src: 'tp1/fondo 5.png', alt: 'Fondo 5' },
          { src: 'tp1/fondo 6.png', alt: 'Fondo 6' },
          { src: 'tp1/fondo final.png', alt: 'Fondo final' },
        ],
      },
      {
        type: 'video',
        surface: 'dark',
        width: 580,
        heading: 'Demostración',
        src: 'tp1/gameplay tp1.mp4',
        title: 'Video de demostración del juego.',
      },
      {
        type: 'reflection',
        surface: 'paper',
        width: 470,
        title: 'Reflexión',
        parts: [
          [reflectionLabels[0], 'El objetivo fue desarrollar un juego interactivo ambientado en un restaurante, donde el usuario pudiera recorrer distintos roles y completar misiones para avanzar.'],
          [reflectionLabels[1], 'La solución fue construir una experiencia en p5.js que combina personajes, escenarios y dinámicas de juego mediante interacciones con el teclado y el mouse.'],
          [reflectionLabels[2], 'Si volviera a trabajar en este proyecto, modificaría el tamaño del canvas para mejorar la visualización de los elementos y aprovechar mejor el espacio disponible en pantalla.'],
        ],
      },
      {
        type: 'links',
        surface: 'color',
        width: 340,
        title: 'Ver el proyecto',
        links: [
          { label: 'Jugar en el editor', url: 'https://editor.p5js.org/Lourdes_Seoane/full/4_uNW3hzb' },
          { label: 'Ver el código fuente', url: 'https://editor.p5js.org/Lourdes_Seoane/sketches/4_uNW3hzb' },
        ],
      },
      {
        type: 'text',
        surface: 'paper',
        width: 460,
        title: 'Proceso',
        text: 'El proceso comenzó con la definición de la idea y la organización de los distintos roles del restaurante, buscando que cada uno tuviera sentido dentro de la dinámica del juego. Luego, seleccionamos imágenes y las geometrizamos con ayuda de IA para traducirlas al código. En p5.js desarrollamos la programación de cada rol por separado y, posteriormente, unificamos los códigos e incorporamos sonidos para completar la experiencia.',
      },
    ],
  },
  {
    id: 'mapping',
    form: 'mapping',
    tag: 'TP2',
    title: 'El eco del hielo',
    position: [3.6, 6.8, -10.5],
    radius: 2.45,
    view: { yaw: -0.3, distance: 15, shift: [0, 0.04] },
    panels: [
      {
        type: 'title',
        surface: 'none',
        width: 560,
        title: 'El eco del hielo',
        text: 'Videomapping desarrollado con Resolume Arena.',
      },
      {
        type: 'text',
        surface: 'color',
        width: 420,
        label: 'Concepto',
        title: 'El despertar del invierno',
        text: 'Representar el despertar del invierno mediante una experiencia audiovisual inspirada en la naturaleza, el hielo y los paisajes invernales.',
      },
      {
        type: 'gallery',
        surface: 'dark',
        width: 520,
        title: 'Proceso',
        items: [
          { src: 'tp2/Proceso 1.webp', alt: 'Proceso 1' },
          { src: 'tp2/Proceso 2.webp', alt: 'Proceso 2' },
          { src: 'tp2/Proceso 3.webp', alt: 'Proceso 3' },
          { src: 'tp2/Proceso 4.webp', alt: 'Proceso 4' },
          { src: 'tp2/Proceso 5.webp', alt: 'Proceso 5' },
        ],
      },
      {
        type: 'gallery',
        surface: 'dark',
        width: 620,
        title: 'Videomapping',
        items: [
          { src: 'tp2/Videomapping 1.png', alt: 'Videomapping 1' },
          { src: 'tp2/Videomapping 2.png', alt: 'Videomapping 2' },
          { src: 'tp2/Videomapping 3.png', alt: 'Videomapping 3' },
          { src: 'tp2/Videomapping 4.png', alt: 'Videomapping 4' },
          { src: 'tp2/Videomapping 5.png', alt: 'Videomapping 5' },
          { src: 'tp2/Videomapping 6.png', alt: 'Videomapping 6' },
          { src: 'tp2/Videomapping 7.png', alt: 'Videomapping 7' },
        ],
      },
      {
        type: 'video',
        surface: 'dark',
        width: 520,
        heading: 'Resultado',
        src: 'tp2/final videomapping.mp4',
        title: 'Registro de la proyección.',
      },
      {
        type: 'reflection',
        surface: 'paper',
        width: 480,
        title: 'Reflexión',
        parts: [
          [reflectionLabels[0], 'El objetivo fue representar el despertar del invierno a través de una experiencia de videomapping, transformando la arquitectura en un entorno visual inspirado en la naturaleza y los paisajes invernales.'],
          [reflectionLabels[1], 'La solución consistió en combinar imágenes, animaciones, luces y cambios de color para construir una secuencia audiovisual que acompañara esa transformación.'],
          [reflectionLabels[2], 'Si volviera a trabajar en el proyecto, revisaría algunos contrastes entre los elementos visuales, ya que ciertas partes pierden presencia y no llegan a apreciarse con suficiente claridad sobre la superficie proyectada.'],
        ],
      },
      {
        type: 'links',
        surface: 'color',
        width: 340,
        title: 'Ver el proyecto',
        links: [{ label: 'Ver el video completo', url: 'https://drive.google.com/drive/folders/1yhmMbQq37nn5lFJyJdx7IJSfO_1NfgQE?usp=drive_link' }],
      },
      {
        type: 'text',
        surface: 'paper',
        width: 460,
        title: 'Proceso',
        text: 'Partimos de la búsqueda de inspiración en referencias como Frozen y Björk, que nos ayudaron a definir la atmósfera visual y sonora del proyecto. Luego, utilizamos ChatGPT para desarrollar y precisar las ideas mediante prompts que trasladamos a Google Flow, donde generamos los recursos audiovisuales. Finalmente, integramos las piezas y construimos la secuencia de videomapping en Resolume Arena, incorporando los sonidos y realizando ajustes de edición en Premiere Pro.',
      },
    ],
  },
  {
    id: 'emociones',
    form: 'emociones',
    tag: 'TP3',
    title: 'Galería de emociones',
    position: [2.4, -3.8, 5],
    radius: 1.5,
    view: { yaw: 0.08, distance: 9.5, shift: [0, 0.04] },
    panels: [
      {
        type: 'title',
        surface: 'none',
        width: 580,
        title: 'Galería de emociones',
        text: 'Instalación multimedia interactiva desarrollada con p5.js y ml5.js.',
      },
      {
        type: 'tags',
        surface: 'paper',
        width: 440,
        title: 'Emociones trabajadas',
        text: 'La experiencia explora distintas emociones mediante movimientos de las manos, formas abstractas, colores y sonido.',
        items: ['Felicidad', 'Calma', 'Timidez', 'Ira', 'Ansiedad', 'Tristeza', 'Apego', 'Curiosidad', 'Nostalgia'],
      },
      {
        type: 'text',
        surface: 'dark',
        width: 560,
        label: 'Interacción',
        title: 'Gestos, formas y sonido',
        text: 'El sistema reconoce los gestos de las manos y genera respuestas visuales y sonoras asociadas a cada emoción.',
        // Cada experiencia: [nombre, descripción]
        entries: [
          ['Felicidad', 'En su estado de reposo, está representada por círculos de distintos tonos anaranjados. Al interactuar con las manos, los círculos cambian a tonos amarillos, generando una respuesta visual más luminosa.'],
          ['Apego', 'Se representa mediante una burbuja que, al activarse, puede estirarse y deformarse a través de la interacción de ambas manos.'],
          ['Timidez', 'Está compuesta por pequeñas esferas de color azul oscuro distribuidas en el espacio. La experiencia se activa mediante el movimiento corporal: al detectar la presencia y los movimientos del usuario, las partículas se alejan.'],
          ['Ira', 'Se representa mediante múltiples triángulos que, en estado neutro, presentan tonos oscuros. Al reaccionar al movimiento de las manos, cambian a colores amarillos y anaranjados, intensificando su presencia visual.'],
          ['Ansiedad', 'Está compuesta por una serie de cuerdas que se tensan al interactuar con las manos. Esta tensión genera sonidos que acompañan la respuesta visual.'],
          ['Tristeza', 'Se representa mediante pequeños puntos que, al reaccionar al movimiento de las manos, se dispersan y expanden por el espacio, evocando el movimiento de una gota de agua al entrar en contacto con una superficie.'],
          ['Calma', 'La experiencia se activa mediante la interacción de ambas manos. Cuando estas realizan un movimiento de contacto, se generan círculos concéntricos que se expanden en el espacio.'],
          ['Curiosidad', 'Se representa mediante un círculo que sigue el movimiento de la mano. Cuando entra en contacto con el dedo índice, se transforma en un triángulo, generando un cambio en la forma visual.'],
          ['Nostalgia', 'La interacción de las manos genera círculos que aparecen de manera sucesiva y se superponen en el espacio. Este encuentro entre las formas se acompaña de una respuesta sonora que refuerza la sensación de contacto.'],
        ],
      },
      {
        type: 'gallery',
        surface: 'dark',
        width: 520,
        title: 'Capturas de las experiencias',
        items: [
          { src: 'tp3/Vista 1.webp', alt: 'Vista 1' },
          { src: 'tp3/Vista 2.webp', alt: 'Vista 2' },
          { src: 'tp3/Vista 3.webp', alt: 'Vista 3' },
          { src: 'tp3/Vista 4.webp', alt: 'Vista 4' },
          { src: 'tp3/Vista 5.webp', alt: 'Vista 5' },
          { src: 'tp3/Vista 6.webp', alt: 'Vista 6' },
        ],
      },
      {
        type: 'gallery',
        surface: 'dark',
        width: 520,
        title: 'Proceso',
        items: [
          { src: 'tp3/Proceso 1.webp', alt: 'Proceso 1' },
          { src: 'tp3/Proceso 2.png', alt: 'Proceso 2' },
          { src: 'tp3/Proceso 3.webp', alt: 'Proceso 3' },
          { src: 'tp3/Proceso 4.webp', alt: 'Proceso 4' },
        ],
      },
      {
        type: 'reflection',
        surface: 'paper',
        width: 480,
        title: 'Reflexión',
        parts: [
          [reflectionLabels[0], 'El objetivo fue crear una experiencia interactiva que explorara distintas emociones a través de la relación entre el movimiento corporal, las formas visuales y el sonido.'],
          [reflectionLabels[1], 'La solución fue desarrollar un sistema que reconoce los gestos de las manos y genera respuestas visuales y sonoras asociadas a cada emoción.'],
          [reflectionLabels[2], 'Si volviera a trabajar en el proyecto, revisaría la composición musical de algunas experiencias para evitar que ciertos sonidos se vuelvan repetitivos y lograr una mayor variedad durante la interacción.'],
        ],
      },
      {
        type: 'links',
        surface: 'color',
        width: 340,
        title: 'Ver el proyecto',
        links: [
          { label: 'Jugar en el editor', url: 'https://editor.p5js.org/Lourdes_Seoane/full/bGGmWmzNY' },
          { label: 'Ver el código fuente', url: 'https://editor.p5js.org/Lourdes_Seoane/sketches/bGGmWmzNY' },
        ],
      },
      // Al final para que quede debajo de «Proceso» (y «Ver el proyecto» arriba de «Reflexión»)
      {
        type: 'video',
        surface: 'dark',
        width: 560,
        heading: 'Muestra de Galería de emociones',
        src: 'tp3/gameplay tp3.mp4',
        title: 'Registro de las interacciones.',
      },
      {
        type: 'text',
        surface: 'paper',
        width: 460,
        title: 'Proceso',
        text: 'Comenzamos definiendo la propuesta y explorando qué colores, formas y comportamientos representarían cada emoción. Después, realizamos pruebas con el detector de gestos de ml5.js para experimentar con las posibilidades de interacción. A partir de esa exploración, desarrollamos los primeros planteos con ChatGPT y trasladamos el trabajo a Claude Code para comenzar a programar. Mediante numerosas iteraciones fuimos ajustando el código, el lenguaje visual, los sonidos y las pantallas de UX hasta alcanzar el resultado final.',
      },
    ],
  },
  {
    id: 'herramientas',
    form: 'herramientas',
    tag: 'Herramientas',
    title: 'Herramientas y tecnologías',
    position: [12.5, -0.6, -3.6],
    radius: 2,
    view: { yaw: -0.45, distance: 11.5, shift: [0, 0.04] },
    panels: [
      {
        type: 'title',
        surface: 'none',
        width: 640,
        title: 'Herramientas y tecnologías',
        text: 'Qué es cada herramienta, cómo funciona y cuándo conviene usarla.',
      },
      {
        type: 'tool',
        surface: 'paper',
        width: 520,
        name: 'p5.js',
        kind: 'Programación creativa · TP1 y TP3',
        what: 'Biblioteca de JavaScript para programación creativa: permite dibujar gráficos, crear animaciones y programar interacciones en el navegador.',
        flow: [
          'Código en JavaScript, más lo que hace la persona con el teclado, el mouse o la cámara.',
          'La función draw() se repite muchas veces por segundo y vuelve a dibujar el lienzo según el estado del programa.',
          'Una imagen, animación o juego que responde en el navegador.',
        ],
        can: ['Probar ideas visuales con poco código.', 'Responder al teclado, el mouse, la cámara y el sonido.', 'Sumar bibliotecas como ml5.js.'],
        limits: ['Con escenas muy cargadas puede perder fluidez.', 'En proyectos grandes exige ordenar bien el código.'],
        when: 'Para bocetos interactivos, juegos 2D y piezas generativas.',
        links: [{ label: 'Documentación de p5.js', url: 'https://p5js.org/es/' }],
      },
      {
        type: 'tool',
        surface: 'dark',
        width: 520,
        name: 'ml5.js',
        kind: 'Aprendizaje automático · TP3',
        what: 'Biblioteca que facilita incorporar modelos de aprendizaje automático en proyectos creativos, por ejemplo para reconocer las manos.',
        flow: [
          'La imagen de la cámara.',
          'Un modelo ya entrenado detecta la posición de los puntos de la mano.',
          'Coordenadas que el sketch usa para dibujar, sonar o reaccionar.',
        ],
        can: ['Usar modelos sin entrenarlos desde cero.', 'Integrarse con p5.js.', 'Reconocer manos, cuerpo o rostro.'],
        limits: ['Depende de la luz y del encuadre.', 'La detección puede fallar o tener demora.', 'Los modelos consumen recursos del equipo.'],
        when: 'Para instalaciones que reaccionan al cuerpo de quien participa.',
        links: [{ label: 'Documentación de ml5.js', url: 'https://ml5js.org/' }],
      },
      {
        type: 'tool',
        surface: 'paper',
        width: 520,
        name: 'Resolume Arena',
        kind: 'Video en tiempo real · TP2',
        what: 'Software para componer y reproducir contenido audiovisual en tiempo real, utilizado para el videomapping.',
        flow: [
          'Videos, imágenes, animaciones y audio.',
          'Se combinan en capas con efectos y se ajusta la imagen a la forma de la superficie.',
          'Una proyección adaptada a la arquitectura.',
        ],
        can: ['Mezclar capas y efectos en vivo.', 'Adaptar la imagen a superficies irregulares.', 'Acompañar el ritmo del sonido.'],
        limits: ['Es un programa pago.', 'Necesita proyector y una superficie preparada.', 'Requiere un equipo con buena capacidad de video.'],
        when: 'Para proyecciones sobre arquitectura y presentaciones audiovisuales en vivo.',
        links: [{ label: 'Sitio de Resolume', url: 'https://resolume.com/' }],
      },
      {
        type: 'tool',
        surface: 'dark',
        width: 520,
        name: 'Inteligencia artificial',
        kind: 'Herramienta de apoyo · ChatGPT y Claude',
        what: 'ChatGPT y Claude como herramientas de apoyo para comprender conceptos, desarrollar instrucciones, escribir y corregir código y resolver problemas.',
        flow: [
          'Una pregunta o instrucción, con el contexto del proyecto.',
          'El modelo genera una propuesta de texto o de código.',
          'Una respuesta que hay que revisar, probar y decidir si se usa.',
        ],
        can: ['Explicar conceptos y errores.', 'Proponer alternativas de código.', 'Ayudar a ordenar ideas e instrucciones.'],
        limits: ['Puede equivocarse o inventar datos.', 'No conoce el proyecto si no se le describe.', 'No reemplaza las decisiones de diseño ni la revisión humana.'],
        when: 'Como apoyo durante el proceso, con instrucciones claras y revisión de cada resultado.',
      },
      {
        type: 'tool',
        surface: 'paper',
        width: 520,
        name: 'Adobe Premiere Pro',
        what: 'Software de edición audiovisual utilizado para trabajar con video y sonido. Permite organizar distintos archivos multimedia en una línea de tiempo, realizar cortes, ajustar la duración de los clips, incorporar transiciones y efectos, y trabajar sobre las pistas de audio. Lo utilicé para editar los registros audiovisuales de mis proyectos y construir sus versiones finales.',
      },
      {
        type: 'tool',
        surface: 'dark',
        width: 520,
        name: 'OBS Studio',
        what: 'Software de grabación y captura de pantalla que permite registrar la actividad de la computadora y diferentes fuentes de audio y video. A través de la configuración de escenas y fuentes, permite combinar distintas entradas y obtener una grabación final. Lo utilicé para registrar los proyectos y documentar su funcionamiento.',
      },
      {
        type: 'tool',
        surface: 'paper',
        width: 520,
        name: 'Omnichord',
        what: 'Instrumento musical virtual disponible en una página web, que permite explorar y reproducir sus diferentes notas y sonidos. Lo utilicé para construir la base sonora de las experiencias de Galería de emociones. A partir de una partitura creada con ayuda de inteligencia artificial, descargué las notas de manera individual en formato WAV para evitar compresiones y facilitar su integración. Luego, desarrollé con Claude el código necesario para vincular esos sonidos con los patrones visuales y hacer que reaccionaran a la interacción.',
        // El proyecto no tiene registrada la dirección del instrumento: completar url
        links: [{ label: 'Página del Omnichord', url: 'https://onlineomnichord.com/' }],
      },
      {
        type: 'tool',
        surface: 'dark',
        width: 520,
        name: 'Google Flow',
        kind: 'Generación audiovisual · TP2 — El eco del hielo',
        what: 'Herramienta de generación audiovisual mediante inteligencia artificial que permite crear clips y escenas a partir de instrucciones escritas e imágenes de referencia.',
      },
    ],
  },
  {
    id: 'reflexion',
    form: 'reflexion',
    tag: 'Reflexión',
    title: 'Referencias y reflexión',
    position: [-10.5, -8.2, -7.5],
    radius: 1.75,
    view: { yaw: 0.5, distance: 10.5, shift: [0, 0.04] },
    panels: [
      {
        type: 'title',
        surface: 'none',
        width: 620,
        title: 'Referencias y reflexión',
        text: 'Las obras que acompañaron cada proyecto y lo que dejó el recorrido.',
      },
      {
        type: 'reference',
        surface: 'dark',
        width: 440,
        project: 'Referencia · TP1',
        name: 'Work at a Pizza Place',
        author: 'Juego de Roblox creado por Dued1',
        image: 'referencias/roblox pizza.png',
        description: 'Juego en el que los participantes trabajan en una pizzería ocupando distintos puestos.',
        relation: 'Inspiración para la dinámica de roles y la progresión del juego de TP1.',
        links: [{ label: 'Ver la referencia', url: 'https://workatapizzaplace.fandom.com/wiki/Work_at_a_Pizza_Place' }],
      },
      {
        type: 'reference',
        surface: 'dark',
        width: 440,
        project: 'Referencia · TP2',
        name: 'Cosmic Flow',
        author: 'Limelight',
        image: 'referencias/Cosmic Flow.png',
        description: '*Cosmic Flow* es una obra de videomapping arquitectónico en 3D creada por el colectivo artístico Limelight para el Bella Skyway Festival, en Toruń, Polonia. La propuesta utiliza luz, movimiento y recursos visuales digitales para transformar la arquitectura en una experiencia audiovisual, explorando la relación entre las imágenes proyectadas y las formas del espacio.',
        relation: 'Referencia de videomapping arquitectónico para TP2.',
        links: [{ label: 'Ver la referencia', url: 'https://www.limelight.art/portfolio/cosmic-flow' }],
      },
      {
        type: 'reference',
        surface: 'dark',
        width: 440,
        project: 'Referencia · TP2',
        name: 'Vespertine',
        author: 'Björk',
        image: 'referencias/tapa vespertine.jpg',
        description: 'Álbum de Björk publicado en 2001.',
        relation: 'Referencia estética y atmosférica para TP2.',
        links: [{ label: 'Ver la referencia', url: 'https://open.spotify.com/intl-es/album/7sScYIMy44GyOll7TpWcak?si=Pn0n9x0fQEi5AeGYbfnhYw' }],
      },
      {
        type: 'reference',
        surface: 'dark',
        width: 440,
        project: 'Referencia · TP2',
        name: 'Frozen',
        author: 'Walt Disney Animation Studios',
        image: 'referencias/Frozen.webp',
        description: 'Película de animación de Disney estrenada en 2013.',
        relation: 'Referencia visual para la representación del hielo y las estructuras cristalinas en TP2.',
        links: [{ label: 'Ver la referencia', url: 'https://characterdesignreferences.com/art-of-animation-5/art-of-frozen' }],
      },
      {
        type: 'reference',
        surface: 'dark',
        width: 440,
        project: 'Referencia · TP3',
        name: 'Brainwave Art',
        author: 'Corriente artística',
        image: 'referencias/Brainwave Art.webp',
        description: 'El arte con ondas cerebrales, conocido como *Brainwave Art*, transforma la actividad eléctrica del cerebro en expresiones visuales, sonoras o físicas. A través de tecnologías como la electroencefalografía (EEG) y las interfaces cerebro-computadora (BCI), las señales cerebrales se traducen en datos que pueden generar obras y experiencias en tiempo real.',
        relation: 'Referencia para explorar la relación entre la interacción y la transformación visual en TP3.',
        links: [{ label: 'Ver la referencia', url: 'https://exertiongameslab.org/brainwave-art' }],
      },
      {
        type: 'essay',
        surface: 'paper',
        width: 560,
        label: 'Cierre del recorrido',
        title: 'Reflexión final',
        // Un párrafo por elemento. Lo que va entre *asteriscos* se muestra en cursiva.
        text: [
          'A lo largo de Diseño Multimedia II descubrí nuevas formas de pensar y desarrollar proyectos de diseño, ampliando mi mirada más allá de lo gráfico y lo estático. Uno de los aprendizajes más significativos fue acercarme a la programación creativa y comprender cómo, a través del código, es posible construir imágenes, movimientos y experiencias interactivas.',
          'Al comenzar la materia, programar era un terreno completamente nuevo para mí. En el primer trabajo, *El festín peludo*, tuve que familiarizarme con una lógica diferente y entender cómo traducir ideas en instrucciones. Con el tiempo, fui ganando confianza y pude aprovechar esos conocimientos en proyectos más complejos.',
          'También aprendí a incorporar la inteligencia artificial de una manera diferente a la que conocía. Dejé de verla únicamente como una herramienta que genera resultados para empezar a utilizarla como un apoyo durante el proceso creativo, casi como un compañero de trabajo. Aprendí a formular instrucciones más precisas, utilizar sus respuestas para resolver problemas y tomar decisiones propias sobre cómo aplicar o modificar lo que proponía. Esto me permitió trabajar con nuevas herramientas sin dejar de involucrarme en el desarrollo de cada proyecto.',
          'Otro aspecto que me sorprendió fue descubrir distintas maneras de diseñar y construir experiencias, especialmente a través del videomapping y la programación creativa. El trabajo con videomapping representó uno de los mayores desafíos, ya que implicó pensar la imagen en relación con el espacio, la luz y el movimiento. Pude resolverlo mediante el trabajo en equipo, compartiendo ideas y buscando soluciones en conjunto.',
          'Por otro lado, *Galería de emociones* me permitió explorar con mayor profundidad la programación y pensar una estructura más compleja, en la que las emociones, los movimientos del cuerpo, las respuestas visuales y el sonido se relacionaran dentro de una misma experiencia. Me interesó especialmente experimentar con sensores y sistemas capaces de reconocer gestos, como el movimiento de las manos, y generar respuestas a partir de ellos.',
          'Me gustaría seguir explorando la programación creativa y las posibilidades de interacción mediante sensores, gestos y otros recursos que permitan conectar el cuerpo con entornos digitales. Siento que esta materia me permitió descubrir herramientas y lenguajes que complementan mi formación en Diseño Gráfico y que abren nuevas posibilidades para seguir experimentando y desarrollando proyectos propios.',
        ],
      },
    ],
  },
]

/** Conexiones principales entre nodos: [desde, hasta, intensidad, curvatura]. */
export const links = [
  ['cocina', 'emociones', 1, 1.5],
  ['cocina', 'mapping', 0.55, -2.2],
  ['cocina', 'reflexion', 0.5, -1.8],
  ['mapping', 'emociones', 0.7, 2],
  ['mapping', 'herramientas', 1, -1.4],
  ['emociones', 'herramientas', 0.8, 1.7],
  ['emociones', 'reflexion', 0.9, -1.2],
]
