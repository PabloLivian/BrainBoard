// Bloque de apuntes de ejemplo: usa todas las piezas de apuntes_lib.js con contenido sobre la propia app
// y las imágenes que ya van en app_bundle/assets. Sirve para probar la librería y como plantilla.
//
//   node scripts/apuntes/ejemplo.js [salida.json]
//   node scripts/apuntes/probar.js <salida.json>
const path = require('path');
const lib = require('./apuntes_lib.js');

const ap = lib.createApuntes({ boardId: 'ejemplo_apuntes' });
const { C, FS, LEG, T, IMG, bottom } = ap;
const out = process.argv[2] || path.join(lib.WORK, 'apuntes_ejemplo.json');
const CAP = { w: 960, h: 600 };   // tamaño real de las capturas ejemplo_*.webp

// ---------- Cabecera ----------
const h = ap.blockHeader(0, 0, {
  emoji: '🧠', title: 'Brain Board en diez minutos (ejemplo de apuntes)',
  intro: 'Bloque de ejemplo de scripts/apuntes. Enseña todas las piezas de la estructura de apuntes con contenido sobre la propia app, para probar la librería y para copiarlo como punto de partida de unos apuntes nuevos.',
  idea: 'cada concepto es una ficha con las mismas partes en el mismo orden.',
  sources: [{ url: 'https://brain-board-web-two.vercel.app/', domain: 'BRAIN-BOARD-WEB-TWO.VERCEL.APP', title: 'Brain Board', description: 'Pizarra infinita de escritorio, local y offline, para Windows.' }],
  essentials: [
    'Todo vive en el equipo: los tableros se guardan solos y hay una copia automática cada día.',
    'El Cerebro IA propone y tú decides: nada entra en un tablero sin pulsar Insertar.',
    'El Mapa de Frescura pinta cada elemento según el tiempo que lleva sin revisarse.'
  ],
  legend: [LEG.real('✔ Función de la app'), LEG.desc('≈ Depende de cómo esté configurada'), LEG.no('✖ Lo que no hace'), LEG.info('➕ Dato añadido para el ejemplo')]
});
let y = h.y;

// ---------- 01 · Fichas de concepto con miniaturas ----------
{ const s = ap.section(h.B, h.x, y, h.iw, '01', '🧩', 'Funciones principales', 'Ficha de concepto: nombre, veredicto en una línea de color, explicación y miniaturas con su pie.');
  const list = [
    { name: 'CEREBRO IA', badge: '✔ Asistente dentro de la app (Ctrl+K)', desc: 'Responde sobre tus tableros y propone apuntes y recursos, que solo se insertan si los aceptas.', imgs: [{ src: 'ejemplo_cerebro.webp', ...CAP, cap: 'Tablero Ejemplo' }] },
    { name: 'MAPA DE FRESCURA', badge: '✔ Colores según la antigüedad', desc: 'Verde hasta 7 días, azul hasta 30, ámbar hasta 180 y rojo a partir de ahí. Los límites se pueden cambiar.', imgs: [{ src: 'ejemplo_frescura.webp', ...CAP, cap: 'Tablero Ejemplo' }] },
    { name: 'BÚSQUEDA', badge: '✔ En el tablero (Ctrl+F) y en todos (Ctrl+Shift+F)', desc: 'No distingue mayúsculas ni tildes y encuentra las palabras en cualquier orden.', imgs: [{ src: 'ejemplo_busqueda.webp', ...CAP, cap: 'Tablero Ejemplo' }] },
    { name: 'COPIAS AUTOMÁTICAS', badge: '≈ Una al día, con la app abierta', desc: 'Guarda las diez últimas en Documentos. Un tablero eliminado pasa 30 días en la papelera.', imgs: [{ src: 'ejemplo_copias.webp', ...CAP, cap: 'Tablero Ejemplo' }] },
    { name: 'TARJETAS DE CARPETA', badge: '✔ Carpetas y archivos del equipo', desc: 'Al pegar una ruta se crea una tarjeta que enseña el contenido de la carpeta y la abre con doble clic.', imgs: [] },
    { name: 'SINCRONIZACIÓN EN LA NUBE', badge: '✖ No hay cuentas ni servidor propio', desc: 'Los tableros de equipo se sincronizan con una carpeta de Google Drive o de OneDrive que ya tengas.', imgs: [] }
  ];
  const end = ap.grid(list, s.x, s.cy, s.w, 2, 24, (x, yy, w, e) => ap.fichaConcepto(s.f.id, x, yy, w, e));
  y = ap.closeSection(s, end) + 36; }

// ---------- 02 · Catálogo ----------
{ const s = ap.section(h.B, h.x, y, h.iw, '02', '🧱', 'Tipos de elemento', 'Ficha de catálogo: imagen arriba, número y nombre, veredicto y explicación. La última es un hueco.');
  const caps = ['ejemplo_cerebro.webp', 'ejemplo_frescura.webp', 'ejemplo_busqueda.webp', 'ejemplo_copias.webp'];
  const tipos = [
    ['MARCO', '✔ Tipo «frame»', 'Contenedor con título; lo de dentro se mueve con él.'],
    ['TEXTO', '✔ Tipo «text»', 'Un estilo por caja; con fondo o sin él.'],
    ['NOTA', '✔ Tipo «sticky_note»', 'Nota adhesiva de color.'],
    ['FORMA', '✔ Tipo «shape»', 'Rectángulos y formas redondeadas, con texto dentro.'],
    ['ENLACE', '✔ Tipo «embed»', 'Tarjeta con título, dominio y descripción; admite de 1 a 5 estrellas.'],
    ['IMAGEN', '✔ Tipo «image»', 'El tablero guarda el nombre del archivo, no la imagen.'],
    ['CARPETA', '✔ Tipo «folder»', 'Su contenido se lee del disco al dibujarla.'],
    ['DESPLEGABLE', '✔ Tipo «spoiler»', 'Cabecera que abre y cierra un texto.'],
    ['GRUPO', '≈ No es un tipo', 'Varios elementos unidos con «Unir» comparten grupo.']
  ];
  const list = tipos.map((t, i) => ({ src: caps[i % caps.length], name: `${String(i + 1).padStart(2, '0')} · ${t[0]}`, badge: t[1], desc: t[2] }));
  list.push({ placeholder: true, name: '10 · EL QUE FALTA', note: 'Hueco: para cuando la fuente anuncia más elementos de los que enseña.' });
  const end = ap.grid(list, s.x, s.cy, s.w, 10, 20, (x, yy, w, e) => ap.fichaCatalogo(s.f.id, x, yy, w, e, CAP.h / CAP.w));
  y = ap.closeSection(s, end) + 36; }

// ---------- 03 · Imagen + datos + frase para copiar ----------
{ const s = ap.section(h.B, h.x, y, h.iw, '03', '⌨️', 'Cuatro gestos que conviene saber', 'Ficha con imagen: nombre, traducción en verde, datos y, con fondo verde, lo que hay que teclear.');
  const list = [
    { src: 'ejemplo_cerebro.webp', ...CAP, name: 'CEREBRO IA', es: 'Abrir el chat', datos: 'Dónde: botón inferior central\nPara qué: preguntar y pedir apuntes', prompt: 'Ctrl + K' },
    { src: 'ejemplo_busqueda.webp', ...CAP, name: 'GLOBAL SEARCH', es: 'Buscar en todos los tableros', datos: 'Dónde: barra de búsqueda, «En todos»\nPara qué: encontrar algo sin saber dónde está', prompt: 'Ctrl + Shift + F' },
    { src: 'ejemplo_frescura.webp', ...CAP, name: 'DUPLICATE', es: 'Duplicar arrastrando', datos: 'Dónde: sobre lo seleccionado\nPara qué: copiar sin pasar por el portapapeles', prompt: 'Alt + arrastrar' },
    { src: 'ejemplo_copias.webp', ...CAP, name: 'UNDO', es: 'Deshacer', datos: 'Dónde: en cualquier tablero\nPara qué: recuperar lo que acabas de cambiar', prompt: 'Ctrl + Z' }
  ];
  const end = ap.grid(list, s.x, s.cy, s.w, 4, 24, (x, yy, w, a) => ap.fichaPlano(s.f.id, x, yy, w, a));
  y = ap.closeSection(s, end) + 36; }

// ---------- 04 · Lista larga por grupos ----------
{ const s = ap.section(h.B, h.x, y, h.iw, '04', '📋', 'Atajos por grupos', 'Una columna por grupo. En cada fila: número y nombre, traducción, lo que se teclea y para qué sirve.');
  const groups = [
    { group: 'NAVEGAR', rows: [
      { name: '01 · FIND', es: 'Buscar en el tablero', prompt: 'Ctrl + F', para: 'Busca en textos, títulos y descripciones de tarjetas.' },
      { name: '02 · FIND ALL', es: 'Buscar en todos', prompt: 'Ctrl + Shift + F', para: 'El mismo buscador, en todos los tableros a la vez.' },
      { name: '03 · BRAIN', es: 'Cerebro IA', prompt: 'Ctrl + K', para: 'Abre el chat del asistente.' }] },
    { group: 'ORDENAR', rows: [
      { name: '04 · FORWARD', es: 'Traer adelante', prompt: ']', para: 'Con Shift, al frente del todo.' },
      { name: '05 · BACKWARD', es: 'Enviar atrás', prompt: '[', para: 'Con Shift, al fondo del todo.' },
      { name: '06 · DUPLICATE', es: 'Duplicar', prompt: 'Alt + arrastrar', para: 'Deja una copia en el sitio y mueve la otra.' }] },
    { group: 'COPIAR Y RECUPERAR', rows: [
      { name: '07 · COPY', es: 'Copiar', prompt: 'Ctrl + C', para: 'También copia una carpeta desde el Explorador.' },
      { name: '08 · PASTE', es: 'Pegar', prompt: 'Ctrl + V', para: 'Enlaces, imágenes, rutas de carpetas y bloques de apuntes.' },
      { name: '09 · UNDO', es: 'Deshacer', prompt: 'Ctrl + Z', para: 'También deshace alinear, ordenar y puntuar.' }] }
  ];
  const end = ap.columnasLista(s.f.id, s.x, s.cy, s.w, groups);
  y = ap.closeSection(s, end) + 36; }

// ---------- 05 y 06 · Reglas y errores, lado a lado ----------
{ const hw = (h.iw - 36) / 2;
  const s5 = ap.section(h.B, h.x, y, hw, '05', '✍️', 'Cómo hacer unos apuntes con esta librería', 'Filas numeradas y, al final, un ejemplo en verde.');
  let ty = ap.filas(s5.f.id, s5.x, s5.cy, s5.w, [
    '1.  Saca el tablero de destino con leer_tablero.js y decide la zona.',
    '2.  Escribe un script como este: cabecera, secciones y fichas.',
    '3.  Ejecútalo: las alturas de los textos se miden solas en una copia aislada de la app.',
    '4.  Pásalo por probar.js y mira las capturas en oscuro y en claro.',
    '5.  Entrégalo con entregar.js y pégalo en el tablero con Ctrl+V.'
  ]) + 18;
  const lb = T(s5.f.id, s5.x, ty, s5.w, 'EJEMPLO', { fs: 19, bold: true, color: C.muted }); ty = bottom(lb) + 2;
  const e5 = bottom(ap.ejemplo(s5.f.id, s5.x, ty, s5.w, 'node scripts/apuntes/ejemplo.js salida.json'));
  const s6 = ap.section(h.B, h.x + hw + 36, y, hw, '06', '⚠️', 'Errores típicos', 'Filas con casilla, para repasar antes de entregar.');
  const e6 = ap.filas(s6.f.id, s6.x, s6.cy, s6.w, [
    '☐ Calcular a ojo el alto de los textos: se salen de su caja.',
    '☐ Ampliar una imagen a más de 1,3 veces su tamaño real.',
    '☐ Usar colores que no están en la leyenda.',
    '☐ Fichas con partes distintas o en otro orden.',
    '☐ Poner flechas entre fichas.'
  ]);
  const end = Math.max(e5, e6);
  ap.closeSection(s5, end); y = ap.closeSection(s6, end) + 36; }

// ---------- 07 y 08 · Tabla clave → valor y explicación con imagen ----------
{ const hw = (h.iw - 36) / 2, IW = 450, IH = Math.round(IW * CAP.h / CAP.w);
  const s7 = ap.section(h.B, h.x, y, hw, '07', '🎨', 'Qué significa cada color');
  const ty = ap.tablaClaveValor(s7.f.id, s7.x, s7.cy, s7.w, [
    ['Color', 'Significa'],
    ['Verde', 'Término real o correcto; con fondo, frase para copiar'],
    ['Ámbar', 'Nombre aproximado, idea central y cabeceras de grupo'],
    ['Rojo', 'Lo que no es y los errores'],
    ['Azul', 'Números de «Lo esencial» y añadidos propios']
  ]);
  const ln = T(s7.f.id, s7.x, ty + 10, s7.w, '➕ Los colores van fijos: el bloque se ve igual en el tema claro y en el oscuro.', { fs: FS.body, bold: true, color: C.cyan, fill: C.cyanBg });
  const s8 = ap.section(h.B, h.x + hw + 36, y, hw, '08', '📐', 'Explicación con imagen grande');
  IMG(s8.f.id, s8.x, s8.cy, IW, IH, 'ejemplo_frescura.webp');
  const tx = s8.x + IW + 30;
  const note = T(s8.f.id, tx, s8.cy - 6, s8.x + s8.w - tx, 'Para la teoría: imagen a la izquierda y un párrafo a la derecha, en letra de 28.\n\nEl bloque mide 4400 de ancho para leerse alejado, en tres niveles: el título, «Lo esencial» con los títulos de sección y, de cerca, cada ficha.', { fs: 28, color: C.text });
  const end = Math.max(bottom(ln), s8.cy + IH, bottom(note));
  ap.closeSection(s7, end); y = ap.closeSection(s8, end) + 36; }

// ---------- 09 · Chuleta ----------
{ const s = ap.section(h.B, h.x, y, h.iw, '09', '🧭', 'Chuleta: qué pieza para qué contenido', 'Pares en dos columnas: a la izquierda lo que tienes, a la derecha la función de la librería.');
  const end = ap.chuleta(s.f.id, s.x, s.cy, s.w, [
    ['Muchos términos con imagen pequeña', 'fichaConcepto, 2 por fila'],
    ['Lista de estilos o ejemplos', 'fichaCatalogo, 10 por fila'],
    ['Algo que se pide con una frase', 'fichaPlano, 4 por fila'],
    ['Lista larga por grupos', 'columnasLista, una columna por grupo'],
    ['Pasos, consejos o errores', 'filas, con ejemplo al final'],
    ['Datos clave → valor', 'tablaClaveValor']
  ]);
  y = ap.closeSection(s, end) + 36; }

// ---------- Cierre ----------
const fin = ap.enUnaFrase(h.B, h.x, y, h.iw, 'unos buenos apuntes se entienden a tres distancias: el título, lo esencial y cada ficha.');
ap.closeBlock(h.B, bottom(fin) + 10);
ap.finish(out);
