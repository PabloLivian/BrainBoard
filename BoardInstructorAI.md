# BoardInstructorAI.md — Guía Maestra para la Creación de Tableros en Brain Board

> **Propósito de este documento:**  
> Este archivo sirve como directriz técnica, estética y operativa para el asistente de IA al generar, estructurar o enriquecer nuevos tableros (`app_bundle/boards/*.json`) en **Brain Board**. Define las reglas visuales, dimensionamiento, paletas cromáticas y estándares de contenido para garantizar siempre un resultado profesional, limpio y equilibrado.
>
> **Apuntes de un reel o de un tema:** cuando el usuario pide «hazme apuntes de…», se sigue la **sección 7** (estructura de apuntes v2). En lo que no coincida con las secciones 1 a 3 (colores, tamaños de letra, tamaño de los marcos), para los apuntes manda la sección 7.

---

## 1. Paleta Cromática y Dirección de Arte

Queda terminantemente prohibido el uso de colores saturados estridentes, marcos multicolor desconectados (verde chillón, púrpura eléctrico, azul rey desentonado) o notas adhesivas pastel estilo arcoíris (amarillo chillón, rosa pastel, menta).

### Paleta Oficial: Grises, Negros y Grises Azulados (Slate / Charcoal / Deep Space)

| Elemento | Código HEX | Descripción |
| :--- | :--- | :--- |
| **Fondo General del Lienzo** | `#0c0f14` / `#0f1316` | Negro carbón cósmico de alto contraste |
| **Fondo de Marcos Contenedores** | `#12161f` / `#131722` | Gris pizarra azulado ultra-oscuro |
| **Borde de Marcos** | `#1e2637` / `#232b3d` | Gris acero sutil (1px a 1.5px) |
| **Pestaña del Marco (`tabColor`)** | `#1a202c` | Gris grafito |
| **Texto de Pestaña del Marco** | `#cbd5e1` / `#e2e8f0` | Blanco humo legible |
| **Fondo de Tarjetas de Apuntes** | `#161b26` / `#19202e` | Gris grafito azulado |
| **Borde de Tarjetas** | `#262e40` / `#2d374d` | Ribete sutil para dar volumen |
| **Títulos de Sección / Destacados** | `#38bdf8` / `#60a5fa` | Cian tecnológico / Azul hielo suave |
| **Texto Principal de Lectura** | `#f1f5f9` | Blanco limpio de alto contraste |
| **Subtítulos y Metadatos** | `#94a3b8` / `#64748b` | Gris medio metálico |

---

## 2. Organización Espacial y Marcos Contenedores (`frames`)

1. **Agrupación Temática Estricta:**
   - Todo el contenido debe pertenecer a un marco contenedor (`frame`) con su correspondiente `parentId`.
   - **Títulos Claros en la Cabecera:** Cada marco debe llevar un título descriptivo en mayúsculas acompañado de un icono representativo (ej. `🚀 BLOQUE I: SPACEX & REUTILIZACIÓN`).
2. **Estructura en Cuadrícula Modular Simétrica:**
   - Disponer los marcos en cuadrícula limpia (ej. una cabecera Hero superior `3300 × 320 px`, seguida de una rejilla 2×2 con marcos de ancho `1620 px` y separación uniforme de `60 px`).
   - Evitar bloques asimétricos desproporcionados o columnas vacías.
3. **Márgenes y Padding Interior:**
   - Mantener un margen interior mínimo de **40 px** respecto a los bordes del marco contenedor.
   - Dejar un espacio de entre **30 px y 40 px** entre filas y columnas de tarjetas.
   - Ningún elemento puede solaparse ni salirse de las fronteras físicas de su marco.

---

## 3. Dimensionamiento y Reglas de Componentes

### 3.1. Widgets y Enlaces Web / YouTube (`type: 'embed'`)
- **Prohibido hacer tarjetas gigantes:** Los widgets de vídeo y páginas web deben tener un tamaño compacto y comedido.
- **Dimensiones recomendadas para embeds:**
  - En rejilla de 2 columnas dentro de un marco: **Ancho ~740 a 755 px** por **Alto ~360 a 390 px**.
  - En rejilla compacta o lateral: **Ancho ~360 px** por **Alto ~240 a 280 px**.
- **Propiedades obligatorias:**
  - `title`: Título claro y conciso del vídeo o recurso.
  - `domain`: Dominio en mayúsculas (ej. `YOUTUBE.COM`, `NASA.GOV`).
  - `url`: Enlace funcional directo.
  - `src`: Para YouTube, miniatura oficial verificada (`https://img.youtube.com/vi/<id>/hqdefault.jpg`).
  - `description`: Resumen de 1 o 2 líneas explicativas.

### 3.2. Imágenes (`type: 'image'`)
- **Acompañamiento Texto-Imagen:** Cada bloque temático debe combinar texto explicativo con una imagen o vídeo adyacente para facilitar la lectura visual simultánea. La imagen aporta el dato visual empírico y el texto desglosa los conceptos técnicos.
- **Proporciones Estándar:** Mantener proporciones coherentes (preferente 16:9, ej. `745 × 390 px` o `745 × 420 px`, o la proporción nativa del diagrama si es vertical). **Prohibido estirar imágenes** en formatos panorámicos deformados (ej. 1600×200 px).
- **Almacenamiento Local (100% Offline):** Para evitar fallos de red, bloqueos por hotlinking (403 Forbidden) o enlaces rotos futuros (404), las imágenes deben residir físicamente en el entorno local (ej. `../extracted_board/<archivo>` o `assets/<tablero>/<archivo>`).

### 3.3. Tarjetas de Texto y Apuntes (`type: 'text'`)
- **Jerarquía y Formato:**
  - Fondo relleno (`fillColor: '#161b26'`) con texto claro (`textColor: '#f1f5f9'`).
  - Encabezados internos con viñetas destacadas (•) y guiones descriptivos (-).
  - Títulos de tarjeta en tamaño `15-16px` negrita y cuerpo de lectura en `13-14px`.
  - **Alineación a la izquierda:** El texto de apuntes técnicos siempre debe leerse alineado a la izquierda para máxima legibilidad.

### 3.4. Flechas y Conectores (`type: 'connector'`)
- **REGLA ESTRICTA:** **NO USAR FLECHAS POR DEFECTO.**
- Las flechas cruzan el lienzo de forma caótica si hay muchos elementos. Solo se admitirán conectores locales cortos si el usuario lo solicita explícitamente para un diagrama de flujo puntual muy concreto. En caso de duda, **omitir conectores** y confiar en la cuadrícula visual.

---

## 4. Metodología de Obtención de Imágenes y Generación de Contenidos

Para garantizar tableros de máxima calidad, específicos y consistentes en cualquier área del conocimiento (sin depender de fotos genéricas de stock ni sufrir caídas de enlaces externos), se establece la siguiente metodología:

### 4.1. Flujo Preferente: Aportación de Imágenes por el Usuario + Análisis Multimodal de la IA

Este es el método estándar recomendado para crear tableros personalizados de alto valor:

1. **Recepción de Imágenes:**
   - El usuario proporciona las imágenes directamente en el chat o las deposita en una carpeta local del proyecto (ej. `app_bundle/assets/<nombre_tablero>/`).
   - Pueden ser capturas de pantalla, infografías, esquemas de arquitectura, fotos de apuntes, diagramas de flujo o ilustraciones técnicas.
2. **Análisis Multimodal con Visión Artificial:**
   - La IA examina cada imagen en detalle: lee textos incrustados, etiquetas, ecuaciones, componentes y relaciones lógicas del diagrama.
3. **Redacción de Contenido Contextual Asociado:**
   - La IA redacta notas técnicas explicativas adaptadas exactamente al contenido de cada imagen.
   - La imagen y su tarjeta de texto se colocan en disposición paralela (lado a lado o imagen arriba y texto abajo) dentro del marco temático correspondiente.
4. **Persistencia Local Garantizada:**
   - La IA guarda la imagen en la estructura local del proyecto y la referencia en el JSON con su ruta relativa. Así el tablero carga al instante y funciona **100% offline**, idéntico a los tableros importados de Miro.

### 4.2. Flujo Secundario: Búsqueda Asistida y Descarga Local por la IA

Si el usuario no dispone de imágenes y solicita que la IA las localice:

1. **Evitar Enlaces Frágiles de la Web Abierta:**
   - No usar URLs de blogs o páginas comerciales con protección Cloudflare o anti-hotlinking (que causan pantallas blancas o errores 403/404).
2. **Uso de Archivos Abiertos Estructurados:**
   - Recurrir a APIs públicas y abiertas con repositorios estables:
     - **Wikimedia Commons API:** Millones de esquemas, diagramas científicos, mapas e ilustraciones de dominio público para casi cualquier disciplina (física, historia, software, biología).
     - **Repositorios Científicos Abiertos:** Como la API oficial de la NASA (`images.nasa.gov`), arXiv o bibliotecas públicas.
3. **Descarga Física en Disco Obligatoria:**
   - La IA debe ejecutar un script en Node.js que descargue los archivos `.jpg`/`.png` físicamente al almacenamiento local antes de generar el JSON, verificando que el archivo existe y es válido.

### 4.3. Estructuración y Curación de Secciones

Todo tablero debe respetar la siguiente organización temática:
- **Hero Superior:** Resumen ejecutivo + 6 píldoras de datos, fórmulas o métricas clave.
- **Bloques Principales (2 a 4 secciones temáticas):** Marcos contenedores con títulos claros donde cada imagen va acompañada de su análisis técnico.
- **Bloque de Recursos / Divulgación:** Canales especializados, documentales y enlaces interactivos en tarjetas compactas.
- **Bloque Teórico / Fundamentos:** Leyes, principios o síntesis final del tema.

---

## 5. Especificaciones Técnicas y Ciclo de Vida del JSON

1. **Estructura Raíz Obligatoria:**
   ```json
   {
     "name": "NombreDelTablero",
     "title": "NombreDelTablero",
     "updatedAt": "2026-10-14T12:00:00.000Z",
     "seedVersion": 8,
     "userModified": false,
     "items": []
   }
   ```
2. **Incrementar siempre `seedVersion`:**
   - Al regenerar o actualizar un tablero de semilla, incrementar `seedVersion` para que `board_app.js` purgue la caché local de IndexedDB.
3. **Archivo en Disco:**
   - Escribir el JSON en `app_bundle/boards/<id>.json` (la carpeta `boards/` de la raíz ya no existe).
4. **Registro en el Catálogo de la App (`app_bundle/whiteboard/board_app.js`):**
   - Registrar la miniatura en `DEFAULT_BOARD_THUMBNAILS['<id>']`.
   - Añadir la entrada del tablero a `defaultBoards` dentro de `loadWorkspaceBoards()`.
   - Comprobar la condición de purga en `loadInitialBoard` y `switchBoard` para el nuevo `id`.
5. **Distribución:**
   - Solo hace falta recompilar si el tablero va dentro del instalador (`npm run pack:installer`; ver `electron-builder.yml`).

---

## 6. Lista de Verificación Rápida (Checklist Pre-Entrega)

- [ ] ¿Todos los colores pertenecen a la gama de grises, negros y grises azulados?
- [ ] ¿Se han eliminado por completo las notas pastel amarillo/verde/rosa y los marcos saturados?
- [ ] ¿Los marcos tienen títulos claros e identificables en la cabecera?
- [ ] ¿Las tarjetas de enlaces y vídeos de YouTube tienen un tamaño compacto y no gigante?
- [ ] ¿Las imágenes acompañan a los textos de forma balanceada con ratio 16:9 o su proporción nativa?
- [ ] ¿Las imágenes están almacenadas en local o descargadas en disco (100% offline, sin URLs rotas ni 403)?
- [ ] ¿Cada imagen ha sido analizada y cuenta con texto técnico complementario a su lado?
- [ ] ¿Se ha cumplido la regla de **NO poner flechas**?
- [ ] ¿El archivo JSON es sintácticamente válido y sin coordenadas `NaN`?
- [ ] ¿Se ha incrementado el `seedVersion` y guardado en `app_bundle/boards/`?

---

## 7. Apuntes de un reel o de un tema (estructura v2)

Se aplica cuando el usuario pide **apuntes** de un reel, de un vídeo, de varios o de un tema («hazme apuntes de…», «pásame esto a apuntes»). No es el «Apunte» rápido del Cerebro IA (`insert_knowledge`, un marco de 820 × 420 con tarjeta y nota): aquí se entrega un **bloque completo**, pensado para estudiarlo y volver a él.

### 7.1. Principios

1. **Tres niveles de lectura.** A zoom lejano se lee el título; a zoom medio, «Lo esencial» y los títulos de sección; de cerca, cada ficha. Nadie debería tener que leerlo todo para enterarse de qué va.
2. **Un bloque = un tema.** Varios temas son varios bloques del mismo ancho, colocados en mosaico (7.8).
3. **Fiel a la fuente.** No se inventa nada. Lo que no sale en el vídeo y se añade para completar va marcado en azul con «➕ Añadido mío». Las frases de prompt se copian tal cual, en su idioma.
4. **El color significa algo** y siempre lo mismo (7.2). Si un bloque usa colores, lleva su leyenda «Cómo leerlo».
5. **Fichas, no párrafos.** Cada concepto es una ficha con las mismas partes en el mismo orden, para poder comparar unas con otras de un vistazo.
6. **Igual en claro y en oscuro.** Todos los colores van fijos (`fillColorFixed` / `textColorFixed`), así que el bloque es una isla oscura idéntica en los dos temas. Solo cambian las tarjetas de enlace, que pinta la app.
7. **Sin flechas** y sin notas adhesivas. El orden lo dan la numeración y la rejilla.

### 7.2. Colores (todos fijos)

| Uso | HEX |
| :--- | :--- |
| Marco del bloque | `#101114` |
| Marco de sección (dentro del bloque) | `#15181e` |
| Banda del título del bloque / su texto | `#eef2f5` / `#0f172a` |
| Banda del título de sección | `#222835` |
| Texto destacado (nombres, entradilla) | `#f8fafc` |
| Texto de lectura | `#dbe2ea` |
| Texto secundario (etiquetas, subtítulos, pies de foto) | `#94a3b8` |
| Fondo de ficha / fila alterna / borde de ficha | `#1b1f28` / `#171a21` / `#2a303c` |
| Cabecera de tabla | `#2a3140` |

Acentos, cada uno con su fondo para las etiquetas rellenas:

| Color | Texto / fondo | Significa |
| :--- | :--- | :--- |
| Verde | `#86efac` / `#0f2a1c` | ✔ término real o correcto; con fondo, frase de prompt para copiar |
| Ámbar | `#fcd34d` / `#2a210c` | ≈ nombre descriptivo o aproximado; idea central; cabecera de grupo |
| Rojo | `#fca5a5` / `#2c1517` | ✖ lo que no es, errores |
| Azul | `#7dd3fc` / `#0d2533` | números de «Lo esencial», ➕ añadido propio, notas informativas |

### 7.3. Tamaños de letra

Son grandes a propósito: el bloque mide 4400 px de ancho y se lee alejado.

| Pieza | Tamaño | Estilo |
| :--- | :--- | :--- |
| Título del bloque (banda de 150 px de alto) | 80 | negrita, mayúsculas, con emoji delante |
| Título de sección (banda de 88 px) | 40 | negrita, `emoji  NN · TÍTULO` |
| Subtítulo de sección | 22 | secundario, una línea |
| Etiquetas («DE QUÉ VA», «FUENTES», «LO ESENCIAL», «CÓMO LEERLO») | 19 | negrita, secundario, mayúsculas |
| Entradilla «De qué va» | 30 | destacado |
| Idea central / «En una frase» | 26 / 28 | negrita, ámbar con fondo |
| Tarjetas de «Lo esencial» | número 52 azul + texto 25 | |
| Nombre de ficha | 28-30 (23 en fichas estrechas) | negrita |
| Línea de color de la ficha (✔ / ≈ / ✖) | 20 (17 en fichas estrechas) | negrita |
| Explicación de ficha | 22 (20 en fichas estrechas) | |
| Texto largo junto a una imagen grande | 28 | |
| Reglas y listas | 23 | filas con fondo alterno |
| Frase de prompt | 20 | negrita, verde con fondo |
| Pie de foto | 15 | secundario |

### 7.4. Anatomía de un bloque

Ancho **4400**, margen interior **50**. De arriba abajo:

1. **Banda de título:** texto con `isIndexTitle` y `fitToFrameWidth`, a 24 px del borde del marco. Así el bloque sale en el índice de secciones y la etiqueta del marco enseña el título.
2. **De qué va:** 2-3 frases: de dónde sale (cuenta, fecha, cuántos vídeos) y qué contiene («44 luces ordenadas en 6 familias»). Si el tema tiene una idea que lo resume, debajo va «💡 LA IDEA CENTRAL · …» en ámbar.
3. **Fuentes:** tarjetas de enlace compactas (`embed` de 560 × 135, `src: ""`). Con una o dos, en columna a la derecha de la entradilla; con tres o más, en una fila debajo a todo el ancho (hasta 840 px cada una, 20 de separación). Etiqueta «FUENTE» o «FUENTES · N REELS».
4. **Lo esencial:** 3 o 4 tarjetas en fila, numeradas, con las ideas que hay que llevarse (una frase cada una, sacada de los propios apuntes). Se omite en los catálogos puros (una lista de estilos, por ejemplo), donde no hay nada que resumir.
5. **Cómo leerlo:** una fila de etiquetas de color que explican el código que usan las fichas. Solo si el bloque usa colores con significado.
6. **Secciones numeradas** (7.5), separadas 36 px.
7. **Cierre**, cuando el tema lo pide: una chuleta (pares «intención → qué usar») o «🧠 EN UNA FRASE · …» en ámbar a todo el ancho.

El alto del marco se ajusta al final: último elemento + 40 px.

### 7.5. Secciones

Cada sección es un **marco hijo** del bloque (`parentId` del bloque, fondo `#15181e`) con:

- Banda de título a 20 px del borde: `📐  01 · LOS 20 ÁNGULOS Y PLANOS` (40, negrita, `isIndexTitle` + `fitToFrameWidth`).
- Subtítulo de una línea que dice qué hay y cómo leer cada ficha.
- Contenido con 40 px de margen interior.

Dos secciones cortas pueden ir lado a lado (mitad de ancho cada una, 36 de separación) con el mismo alto. Las secciones se ordenan de lo general a lo concreto y, al final, lo práctico (cómo pedirlo, errores, chuleta).

### 7.6. Tipos de ficha

Una ficha es un fondo (`shape` `rounded`, relleno `#1b1f28`, borde `#2a303c` de 1 px) más sus partes, todas con el mismo `linkGroup` para que se muevan y se copien juntas. Las fichas van en rejilla y **cada fila iguala su alto** al de la ficha más alta.

| Ficha | Cuándo | Composición |
| :--- | :--- | :--- |
| **Concepto con miniaturas** | Muchos términos con una o varias imágenes pequeñas (tipos de luz, técnicas) | 2 por fila, 24 de separación. Izquierda (620 px): nombre 30 → línea de color 20 → explicación 22. Derecha: miniaturas de 168 px de alto con su pie «@cuenta · fecha». |
| **Catálogo** | Lista de estilos o ejemplos, una imagen por elemento | 10 por fila, 20 de separación. Imagen arriba a todo el ancho de la ficha, `NN · NOMBRE` 23, línea de color 17, explicación 20. Si la fuente anuncia más elementos de los que enseña, una ficha hueco con «?» en gris. |
| **Imagen + datos + prompt** | Planos, ángulos, ajustes: algo que se pide con una frase | 4 por fila. Imagen de 300 px a la izquierda; a la derecha, nombre 28, «✔ traducción» en verde 22, dos o tres líneas de datos 21 y la frase de prompt en verde con fondo, alineada con el pie de la imagen. |
| **Fila de lista con prompt** | Listas largas agrupadas (movimientos, comandos) | Una columna por grupo (cabecera ámbar de 52 px). Cada fila: `NN · NOMBRE` 24 y «✔ traducción» a la izquierda; a la derecha, la frase de prompt y debajo para qué sirve. |
| **Reglas / errores** | Pasos, consejos, errores típicos | Filas de texto 23 con fondo alterno (`#1b1f28` / `#171a21`), numeradas (`1.`) o con casilla (`☐`). Un ejemplo completo va al final en verde con fondo (24, negrita). |
| **Chuleta** | Cierre práctico | Pares en dos columnas, filas de 60 px: etiqueta verde con fondo (520 px, 22 negrita) + valor 22 con fondo alterno. |
| **Explicación con imagen grande** | Conceptos que necesitan un párrafo (teoría) | Sección de media anchura: imagen(es) a la izquierda (hasta 450 × 500) y texto de 28 a la derecha. Si son datos «clave → valor», tabla con cabecera `#2a3140`, clave en verde (300 px) y filas alternas de 58 px. |

La **línea de color** resume el veredicto de la ficha en pocas palabras: «✔ Término real», «≈ Nombre descriptivo», «≈ Combinación de dos estilos», «✖ No es iluminación: es etalonaje». Lo demás va en la explicación.

### 7.7. Imágenes

- Fotogramas o capturas del propio vídeo, guardados en `%APPDATA%\BrainBoard\extracted_board` antes de entregar (el tablero solo guarda el nombre del archivo).
- Como mucho a **1,3 veces** su tamaño real: un fotograma de reel ampliado se ve borroso. Siempre con su proporción.
- Cada imagen pertenece a una ficha (mismo `linkGroup`). Si un concepto sale en varios vídeos, se ponen todas sus miniaturas con el pie «@cuenta · fecha».

### 7.8. Varios bloques: mosaico

- Todos los bloques miden **4400** de ancho, con **160** entre ellos, en columnas alineadas por arriba. Los bloques cortos se apilan en la misma columna para igualar alturas.
- Si el usuario da una zona (coordenadas copiadas del tablero), el mosaico se centra en ella, a 120 px del borde superior, y debe caber dentro. Si no la da, va en un hueco libre: `x = maxRight + 160`, `y = minTop` de lo que ya hay.
- 4400 es el ancho con el que se ha probado todo. Si se cambia, hay que recalcular las rejillas y volver a comprobarlo en la app.

### 7.9. Redacción

- Frases cortas que empiezan con mayúscula; una idea por línea; sin viñetas dentro de una ficha.
- El nombre original (en inglés si la fuente lo da así) es el nombre de la ficha; la traducción va en la línea verde.
- Se dice de dónde sale cada cosa: cuenta, fecha, y si un dato no aparece en el vídeo («los prompts no salen: los manda por mensaje»).
- «Lo esencial» no repite el índice: son las 3-4 ideas con las que alguien podría trabajar sin leer el resto.
- Si se corrige a la fuente (un término mal usado), se dice en la línea de color (≈ o ✖) y se da el término correcto en la explicación.

### 7.10. Los elementos, en JSON

```json
{ "type": "frame", "title": "Título del bloque", "fillColor": "#101114", "fillColorFixed": true }
{ "type": "text", "text": "🎬 TÍTULO DEL BLOQUE", "fontSize": 80, "isBold": true,
  "color": "#0f172a", "textColor": "#0f172a", "textColorFixed": true,
  "fillColor": "#eef2f5", "fillColorFixed": true, "isIndexTitle": true, "fitToFrameWidth": true }
{ "type": "shape", "shape": "rounded", "text": "", "fillColor": "#1b1f28", "fillColorFixed": true,
  "strokeColor": "#2a303c", "strokeWidth": 1, "linkGroup": "grp_1" }
{ "type": "text", "text": "slow dolly in, steady", "fontSize": 20, "isBold": true,
  "color": "#86efac", "textColor": "#86efac", "textColorFixed": true,
  "fillColor": "#0f2a1c", "fillColorFixed": true, "linkGroup": "grp_1" }
{ "type": "embed", "url": "https://…", "domain": "INSTAGRAM.COM", "title": "…", "description": "…", "src": "", "width": 560, "height": 135 }
```

- Todo elemento lleva `parentId` (el marco del bloque o el de su sección) y coordenadas globales dentro de él.
- `zIndex` creciente en el orden de creación: marco, fondo de ficha y después sus textos e imágenes.
- Un texto con fondo y alto fijo (bandas, etiquetas, filas de tabla) lleva `"textAlignVertical": "middle"`.
- **Alto de un texto:** líneas × `round(fontSize × 1,35)` + 8, y 20 más si tiene fondo (el fondo quita además 28 px de ancho útil). Un cálculo aproximado se queda corto: las alturas se miden con el motor real (`engine.measureTextItemHeight`) antes de colocar lo que va debajo.

### 7.11. Cómo se entrega

Los tableros reales viven en la base de datos de la app, no en archivos, así que los apuntes se entregan **para pegar**:

1. Leer el tablero de destino en la última copia automática (`Documentos\BrainBoard\Copias automáticas\`), para saber qué hay y dónde hay sitio. El tablero real no se toca.
2. Generar con un script de Node (con la librería de `scripts/apuntes/`, ver 7.13) el bloque de portapapeles:
   ```json
   { "source": "brainboard", "version": 1, "boardId": "<id>", "timestamp": 0,
     "bounds": { "minX": 0, "minY": 0, "maxX": 0, "maxY": 0, "width": 0, "height": 0, "centerX": 0, "centerY": 0 },
     "items": [] }
   ```
3. Probarlo en una copia aislada de la app (nunca con los datos del usuario): pegar con Ctrl+V, comprobar la lista de 7.12 y hacer capturas en claro y en oscuro.
4. Guardarlo en `Documentos\BrainBoard\apuntes_<tema>_<tablero>.json` y dejarlo en el portapapeles, avisando de que se sobrescribe lo que hubiera copiado.
5. El usuario lo pega con Ctrl+V con el ratón en el centro de la zona: el pegado se centra en el ratón, renueva los ids y pone la fecha de hoy a todo. Si sustituye a unos apuntes antiguos, los borra él antes (o pega al lado para comparar).

### 7.12. Lista de comprobación de unos apuntes

- [ ] ¿Cada bloque tiene título, «De qué va» y fuentes, y «Lo esencial» si hay algo que resumir?
- [ ] ¿Las secciones están numeradas, con subtítulo, y salen en el índice?
- [ ] ¿Cada ficha tiene las mismas partes en el mismo orden y comparte `linkGroup` con su fondo?
- [ ] ¿Los colores significan lo que dice la leyenda y todos van fijos?
- [ ] ¿Ningún texto se sale de su caja ni ningún elemento de su marco (medido en la app, no a ojo)?
- [ ] ¿Todos los `parentId` existen y todas las imágenes cargan?
- [ ] ¿Ninguna imagen pasa de 1,3 veces su tamaño real?
- [ ] ¿Está todo el contenido de la fuente y lo añadido está marcado?
- [ ] ¿Se ha mirado en claro y en oscuro?
- [ ] ¿Cero flechas?

### 7.13. Herramientas: `scripts/apuntes/`

El generador está en el repositorio, sin rutas ni contenido personal. Todo se ejecuta desde la raíz del proyecto.

| Archivo | Para qué |
| :--- | :--- |
| `apuntes_lib.js` | La librería de maquetación: colores y tamaños de 7.2 y 7.3, `blockHeader`, `section`, `grid`, las fichas (`fichaConcepto`, `fichaCatalogo`, `fichaPlano`), `columnasLista`, `filas`, `ejemplo`, `chuleta`, `tablaClaveValor`, `enUnaFrase`, `mosaicOrigin` y `finish`, que escribe el bloque. |
| `ejemplo.js` | Un bloque de ejemplo que usa todas las piezas, con contenido sobre la propia app y las imágenes de `app_bundle/assets`. Es la plantilla para unos apuntes nuevos. |
| `leer_tablero.js` | Saca un tablero de la última copia automática (y dice qué hay en una zona). Su salida lleva apuntes del usuario: va a una carpeta temporal, nunca al repositorio. |
| `measure.js` | Mide los textos en el motor real. Lo lanza `finish()` cuando faltan medidas; no se ejecuta a mano. |
| `probar.js` | Pega el bloque con Ctrl+V en una copia aislada de la app (sobre un tablero vacío o sobre el de destino), comprueba la lista de 7.12 y hace capturas en oscuro y en claro. Termina con error si algo falla. |
| `entregar.js` | Guarda el bloque en `Documentos\BrainBoard\` y, con `--portapapeles`, lo deja listo para pegar. Avisa si falta alguna imagen. |
| `iso_app.js` | La copia aislada que usan `measure.js` y `probar.js`: copia `app_bundle/` a una carpeta temporal con su propio perfil. |

```powershell
$env:ELECTRON_31_EXE = "<ruta a electron.exe 31.2.0>"   # sin ella, instala electron@31.2.0 en la carpeta temporal
node scripts/apuntes/leer_tablero.js <id> <temp>\tablero.json --zona x,y,ancho,alto
node <temp>\mis_apuntes.js <temp>\bloque.json            # un script como ejemplo.js
node scripts/apuntes/probar.js <temp>\bloque.json --tablero <temp>\tablero.json
node scripts/apuntes/entregar.js <temp>\bloque.json apuntes_<tema>_<tablero> --portapapeles
```

- El script de unos apuntes concretos lleva el contenido del usuario, así que se escribe en una carpeta temporal y carga la librería por su ruta (`require("<repo>/scripts/apuntes/apuntes_lib.js")`).
- La carpeta de trabajo (caché de medidas y copia aislada) es `%TEMP%\brainboard_apuntes`; se cambia con la variable `BB_APUNTES_WORK`.
- La copia aislada abre una ventana visible de Brain Board: no hay que tocarla. Comparte el portapapeles de Windows, así que `probar.js` guarda el texto que hubiera copiado y lo devuelve al terminar (una imagen copiada sí se pierde).
- Si se cambia una medida o un color de la librería, hay que cambiarlo también en 7.2 a 7.6, y volver a pasar `ejemplo.js` por `probar.js`.
