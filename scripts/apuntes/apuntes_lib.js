// Librería de maquetación de apuntes (estructura v2, BoardInstructorAI.md §7).
// Genera un bloque de portapapeles de Brain Board que el usuario pega con Ctrl+V en su tablero.
//
//   const ap = require('./apuntes_lib.js').createApuntes({ boardId: 'mi_tablero' });
//   const h = ap.blockHeader(x, y, { emoji, title, intro, sources, essentials, legend });
//   const s = ap.section(h.B, h.x, h.y, h.iw, '01', '📐', 'Título de la sección', 'Subtítulo');
//   const end = ap.grid(lista, s.x, s.cy, s.w, 2, 24, (x, y, w, e) => ap.fichaConcepto(s.f.id, x, y, w, e));
//   ap.closeBlock(h.B, ap.closeSection(s, end));
//   ap.finish('salida.json');
//
// Las alturas de los textos se miden en el motor real de la app: si falta alguna, finish() lanza
// measure.js (copia aislada de la app) y vuelve a ejecutar el script que la ha llamado.
// Ejemplo completo: ejemplo.js.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

// Carpeta de trabajo (caché de medidas y copia aislada). Se puede cambiar con BB_APUNTES_WORK.
const WORK = process.env.BB_APUNTES_WORK || path.join(os.tmpdir(), 'brainboard_apuntes');

// ---------- Estilo (BoardInstructorAI.md §7.2 y §7.3) ----------
const C = {
  frame: '#101114', section: '#15181e',
  band: '#eef2f5', bandText: '#0f172a',
  secBand: '#222835', strong: '#f8fafc', text: '#dbe2ea', muted: '#94a3b8',
  card: '#1b1f28', cardAlt: '#171a21', cardLine: '#2a303c', head: '#2a3140',
  cyan: '#7dd3fc', cyanBg: '#0d2533',
  green: '#86efac', greenBg: '#0f2a1c',
  amber: '#fcd34d', amberBg: '#2a210c',
  red: '#fca5a5', redBg: '#2c1517'
};
const FS = { title: 80, section: 40, sub: 22, label: 19, lead: 30, read: 24, name: 30, body: 22, small: 20, cap: 15 };
const W = 4400, P = 50, GAP = 160;   // ancho de bloque, margen interior, separación entre bloques
const SP = 40;                       // margen interior de una sección

const bottom = (it) => it.y + it.height;
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Color de la línea de veredicto según su símbolo: ✔ verde, ✖ rojo, lo demás (≈) ámbar
const symColor = (s) => s.startsWith('✔') ? C.green : s.startsWith('✖') ? C.red : C.amber;
// Etiquetas de la leyenda «Cómo leerlo»
const LEG = {
  real: (t) => ({ text: t, color: C.green, bg: C.greenBg }),
  desc: (t) => ({ text: t, color: C.amber, bg: C.amberBg }),
  no: (t) => ({ text: t, color: C.red, bg: C.redBg }),
  info: (t) => ({ text: t, color: C.cyan, bg: C.cyanBg })
};

// Esquina superior izquierda de un mosaico de `cols` columnas centrado en la zona { x, y, w, h }
function mosaicOrigin(region, cols) {
  return { x: Math.round(region.x + (region.w - (cols * W + (cols - 1) * GAP)) / 2), y: region.y + 120 };
}

function createApuntes({ boardId, work = WORK } = {}) {
  if (!boardId) throw new Error('createApuntes: falta boardId');
  fs.mkdirSync(work, { recursive: true });
  const cacheFile = path.join(work, 'measure_cache.json');
  const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
  const missing = new Map();
  let z = 10, n = 0, g = 0;
  const items = [];
  const nid = (t) => `${t}_ap2_${(n++).toString(36)}`;
  const newGroup = () => `grp_ap2_${(g++).toString(36)}`;

  // Alto que necesita un texto. Si no está medido, lo apunta para measure.js y devuelve una estimación.
  function measure(text, w, fs_, bold, fill) {
    const key = `${fs_}|${bold ? 1 : 0}|${fill ? 1 : 0}|${Math.round(w)}|${text}`;
    if (cache[key] != null) return cache[key];
    missing.set(key, { key, text, w: Math.round(w), fs: fs_, bold: !!bold, fill: !!fill });
    const cpl = Math.max(6, Math.floor((w - (fill ? 28 : 0)) / (fs_ * 0.55)));
    const lines = String(text).split('\n').reduce((s, p) => s + Math.max(1, Math.ceil(p.length / cpl)), 0);
    return Math.ceil(lines * Math.round(fs_ * 1.35) + (fill ? 20 : 0) + 8);
  }

  // ---------- Piezas básicas ----------
  function frame(x, y, w, h, title, parentId, fill = C.frame) {
    const f = { id: nid('frame'), type: 'frame', x, y, width: w, height: h, title, fillColor: fill, fillColorFixed: true, zIndex: z++ };
    if (parentId) f.parentId = parentId;
    items.push(f); return f;
  }
  // Texto. o: fs, bold, color, fill, h (alto fijo), minH, mid (centrado vertical), align, group, index (título de índice)
  function T(parentId, x, y, w, text, o = {}) {
    const fs_ = o.fs || FS.body, bold = !!o.bold, fill = o.fill || null;
    const need = measure(text, w, fs_, bold, !!fill);
    const t = { id: nid('text'), type: 'text', parentId, x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.max(o.h || 0, o.minH || 0, o.h ? 0 : need),
      text, fontSize: fs_, isBold: bold, textAlign: o.align || 'left', color: o.color || C.text, textColor: o.color || C.text, textColorFixed: true, zIndex: z++ };
    if (o.h && need > o.h) t.height = need;
    if (fill) { t.fillColor = fill; t.fillColorFixed = true; }
    if (o.mid) t.textAlignVertical = 'middle';
    if (o.group) t.linkGroup = o.group;
    if (o.index) { t.isIndexTitle = true; t.fitToFrameWidth = true; }
    items.push(t); return t;
  }
  function IMG(parentId, x, y, w, h, src, group) {
    const i = { id: nid('image'), type: 'image', parentId, x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h), src, zIndex: z++ };
    if (group) i.linkGroup = group;
    items.push(i); return i;
  }
  // Fondo redondeado de una ficha
  function BG(parentId, x, y, w, h, group, fill = C.card) {
    const s = { id: nid('shape'), type: 'shape', shape: 'rounded', parentId, x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h),
      fillColor: fill, fillColorFixed: true, strokeColor: C.cardLine, strokeWidth: 1, text: '', zIndex: z++ };
    if (group) s.linkGroup = group;
    items.push(s); return s;
  }
  // Tarjeta de enlace compacta. e: url, title, description, domain, rating
  function EMBED(parentId, x, y, w, h, e) {
    const it = { id: nid('embed'), type: 'embed', parentId, x: Math.round(x), y: Math.round(y), width: w, height: h, url: e.url, domain: e.domain || 'INSTAGRAM.COM', title: e.title, description: e.description, src: '', zIndex: z++ };
    if (e.rating) it.rating = e.rating;
    items.push(it); return it;
  }

  // ---------- Cabecera de un bloque ----------
  // o: emoji, title, intro, idea (frase central), sources[], sourcesLabel, essentials[], legend[{text,color,bg}]
  // Devuelve { B (marco del bloque), x, iw (ancho interior), y (donde empieza la primera sección) }
  function blockHeader(bx, by, o) {
    const B = frame(bx, by, W, 100, o.title);
    T(B.id, bx + 24, by + 24, W - 48, `${o.emoji} ${o.title.toUpperCase()}`, { fs: FS.title, bold: true, color: C.bandText, fill: C.band, h: 150, index: true });
    const x = bx + P, iw = W - 2 * P;
    let y = by + 24 + 150 + 46;
    const src = o.sources || [];
    const srcWord = o.sourcesLabel || 'REELS';
    const rowSrc = src.length > 2, cols = 1, EH = 135;
    const EW = rowSrc ? Math.min(840, Math.floor((iw - (src.length - 1) * 20) / src.length)) : 560;
    const SW = src.length && !rowSrc ? EW : 0;
    const LW = iw - (SW ? SW + 70 : 0);
    // Izquierda: de qué va (+ idea central)
    T(B.id, x, y, 400, 'DE QUÉ VA', { fs: FS.label, bold: true, color: C.muted });
    let ly = y + 40;
    const intro = T(B.id, x, ly, LW, o.intro, { fs: FS.lead, color: C.strong });
    ly = bottom(intro) + 14;
    if (o.idea) { const idea = T(B.id, x, ly + 6, LW, `💡 LA IDEA CENTRAL  ·  ${o.idea}`, { fs: 26, bold: true, color: C.amber, fill: C.amberBg }); ly = bottom(idea) + 14; }
    // Fuentes: en fila debajo si son más de dos; si no, en columna a la derecha
    let ry = y;
    if (src.length && rowSrc) {
      ly += 16;
      T(B.id, x, ly, 400, `FUENTES · ${src.length} ${srcWord}`, { fs: FS.label, bold: true, color: C.muted });
      src.forEach((e, i) => EMBED(B.id, x + i * (EW + 20), ly + 40, EW, EH, e));
      ly += 40 + EH + 14;
    } else if (src.length) {
      const sx = x + iw - SW;
      T(B.id, sx, y, 400, src.length > 1 ? `FUENTES · ${src.length} ${srcWord}` : 'FUENTE', { fs: FS.label, bold: true, color: C.muted });
      src.forEach((e, i) => EMBED(B.id, sx + (i % cols) * (EW + 20), y + 40 + Math.floor(i / cols) * (EH + 16), EW, EH, e));
      ry = y + 40 + Math.ceil(src.length / cols) * (EH + 16) - 16 + 14;
    }
    y = Math.max(ly, ry) + 26;
    // Lo esencial
    if (o.essentials && o.essentials.length) {
      T(B.id, x, y, 600, 'LO ESENCIAL', { fs: FS.label, bold: true, color: C.muted });
      y += 40;
      const N = o.essentials.length, gp = 24, cw = (iw - (N - 1) * gp) / N;
      const cards = o.essentials.map((txt, i) => {
        const grp = newGroup(), cx = x + i * (cw + gp);
        const bg = BG(B.id, cx, y, cw, 100, grp);
        const num = T(B.id, cx + 24, y + 18, 70, String(i + 1), { fs: 52, bold: true, color: C.cyan, group: grp });
        const tx = T(B.id, cx + 24 + 62, y + 24, cw - 24 - 62 - 24, txt, { fs: 25, color: C.strong, group: grp });
        return { bg, b: Math.max(bottom(num), bottom(tx)) + 18 };
      });
      const mb = Math.max(...cards.map(c => c.b));
      cards.forEach(c => { c.bg.height = mb - y; });
      y = mb + 30;
    }
    // Leyenda
    if (o.legend && o.legend.length) {
      T(B.id, x, y, 600, 'CÓMO LEERLO', { fs: FS.label, bold: true, color: C.muted });
      y += 40;
      const N = o.legend.length, gp = 20, cw = (iw - (N - 1) * gp) / N;
      const chips = o.legend.map((l, i) => T(B.id, x + i * (cw + gp), y, cw, l.text, { fs: FS.small, bold: true, color: l.color, fill: l.bg, minH: 56, mid: true }));
      const mh = Math.max(...chips.map(c => c.height)); chips.forEach(c => { c.height = mh; });
      y += mh + 30;
    }
    return { B, y: y + 14, x, iw };
  }
  // Ajusta el alto del bloque. y = parte de abajo de lo último que contiene
  function closeBlock(B, y) { B.height = Math.round(y + P - 10 - B.y); return B; }
  // Cierre «En una frase» a todo el ancho; devuelve el texto creado
  function enUnaFrase(B, x, y, w, text) {
    return T(B.id, x, y, w, `🧠 EN UNA FRASE  ·  ${text}`, { fs: 28, bold: true, color: C.amber, fill: C.amberBg });
  }

  // ---------- Sección numerada (marco hijo del bloque) ----------
  // Devuelve { f (marco), x, w (zona útil), cy (donde empieza el contenido) }
  function section(parent, x, y, w, num, emoji, title, sub) {
    const f = frame(x, y, w, 100, title, parent.id, C.section);
    T(f.id, x + 20, y + 20, w - 40, `${emoji}  ${num} · ${title.toUpperCase()}`, { fs: FS.section, bold: true, color: C.strong, fill: C.secBand, h: 88, index: true });
    let cy = y + 20 + 88 + 16;
    if (sub) { const s = T(f.id, x + SP, cy, w - 2 * SP, sub, { fs: FS.sub, color: C.muted }); cy = bottom(s) + 4; }
    return { f, x: x + SP, w: w - 2 * SP, cy: cy + 14 };
  }
  // Ajusta el alto de la sección y devuelve su borde inferior. y = parte de abajo de su contenido
  function closeSection(s, y) { s.f.height = Math.round(y + SP - s.f.y); return bottom(s.f); }

  // Rejilla de fichas: draw(x, y, w, item, index) devuelve { bg, b }; cada fila iguala su alto.
  // Devuelve la parte de abajo de la última fila.
  function grid(list, x, y, w, cols, gap, draw) {
    const cw = (w - (cols - 1) * gap) / cols;
    for (let r = 0; r < list.length; r += cols) {
      const row = list.slice(r, r + cols).map((it, k) => draw(x + k * (cw + gap), y, cw, it, r + k));
      const mb = Math.max(...row.map(o => o.b));
      row.forEach(o => { if (o.bg) o.bg.height = Math.round(mb - y); if (o.after) o.after(mb); });
      y = mb + gap;
    }
    return y - gap;
  }

  // ---------- Fichas (BoardInstructorAI.md §7.6). Todas devuelven { bg, b } para grid() ----------

  // Concepto con miniaturas (2 por fila). e: name, badge («✔ …», «≈ …», «✖ …»), desc, imgs[{ src, w, h, cap }]
  function fichaConcepto(pid, x, yy, w, e) {
    const grp = newGroup(), pad = 22, TW = 620;
    const bg = BG(pid, x, yy, w, 100, grp);
    const nm = T(pid, x + pad, yy + pad - 4, TW, e.name, { fs: FS.name, bold: true, color: C.strong, group: grp });
    const bd = T(pid, x + pad, bottom(nm) - 2, TW, e.badge, { fs: FS.small, bold: true, color: symColor(e.badge), group: grp });
    const ds = T(pid, x + pad, bottom(bd) + 2, TW, e.desc, { fs: FS.body, color: C.text, group: grp });
    let tx = x + pad + TW + 30; const TH = 168;
    (e.imgs || []).forEach(im => {
      const tw = Math.round(TH * im.w / im.h);
      IMG(pid, tx, yy + pad, tw, TH, im.src, grp);
      if (im.cap) T(pid, tx, yy + pad + TH + 6, tw, im.cap, { fs: FS.cap, color: C.muted, group: grp });
      tx += tw + 14;
    });
    return { bg, b: Math.max(bottom(ds), yy + pad + TH + 6 + 28) + pad - 6 };
  }

  // Catálogo (10 por fila): imagen arriba, nombre, veredicto y explicación.
  // e: src, name, badge, desc — o un hueco { placeholder: true, name, note }. imgRatio = alto / ancho de la imagen
  function fichaCatalogo(pid, x, yy, w, e, imgRatio = 1) {
    const grp = newGroup(), pad = 14, iw = w - 2 * pad, ih = Math.round(iw * imgRatio);
    const bg = BG(pid, x, yy, w, 100, grp, e.placeholder ? C.cardAlt : C.card);
    const ty = yy + pad + ih + 12;
    if (e.placeholder) {
      T(pid, x + pad, yy + pad, iw, '?', { fs: 150, bold: true, color: C.cardLine, align: 'center', h: ih, mid: true, group: grp });
      const nm = T(pid, x + pad, ty, iw, e.name, { fs: 23, bold: true, color: C.muted, group: grp });
      const ds = T(pid, x + pad, bottom(nm), iw, e.note, { fs: FS.small, color: C.muted, group: grp });
      return { bg, b: bottom(ds) + pad - 4 };
    }
    IMG(pid, x + pad, yy + pad, iw, ih, e.src, grp);
    const nm = T(pid, x + pad, ty, iw, e.name, { fs: 23, bold: true, color: C.strong, group: grp });
    const bd = T(pid, x + pad, bottom(nm) - 2, iw, e.badge, { fs: 17, bold: true, color: symColor(e.badge), group: grp });
    const ds = T(pid, x + pad, bottom(bd) + 2, iw, e.desc, { fs: FS.small, color: C.text, group: grp });
    return { bg, b: bottom(ds) + pad - 4 };
  }

  // Imagen + datos + prompt (4 por fila). a: src, w, h (tamaño real de la imagen), name, es (traducción),
  // datos (una o varias líneas), prompt (frase para copiar, en verde con fondo)
  function fichaPlano(pid, x, yy, w, a) {
    const grp = newGroup(), pad = 20, IW = 300, IH = Math.round(IW * a.h / a.w);
    const bg = BG(pid, x, yy, w, 100, grp);
    IMG(pid, x + pad, yy + pad, IW, IH, a.src, grp);
    const tx = x + pad + IW + 24, tw = w - pad - (tx - x);
    const nm = T(pid, tx, yy + pad - 4, tw, a.name, { fs: 28, bold: true, color: C.strong, group: grp });
    const e2 = T(pid, tx, bottom(nm) - 2, tw, `✔ ${a.es}`, { fs: FS.body, bold: true, color: C.green, group: grp });
    const fl = T(pid, tx, bottom(e2) + 4, tw, a.datos, { fs: 21, color: C.text, group: grp });
    const pr = T(pid, tx, 0, tw, a.prompt, { fs: FS.small, bold: true, color: C.green, fill: C.greenBg, group: grp });
    const b = Math.max(yy + pad + IH, bottom(fl) + 10 + pr.height) + pad;
    pr.y = Math.round(Math.max(bottom(fl) + 10, yy + pad + IH - pr.height));
    return { bg, b };
  }

  // ---------- Listas y tablas (devuelven la parte de abajo de lo último que dibujan) ----------

  // Lista larga en columnas, una por grupo. groups: [{ group, rows: [{ name, es, prompt, para }] }]
  function columnasLista(pid, x0, y0, w, groups, gc = 24) {
    const cw = (w - (groups.length - 1) * gc) / groups.length;
    let end = y0;
    groups.forEach((grp, gi) => {
      const x = x0 + gi * (cw + gc); let ty = y0;
      T(pid, x, ty, cw, grp.group, { fs: 21, bold: true, color: C.amber, fill: C.amberBg, h: 52, mid: true });
      ty += 52 + 12;
      grp.rows.forEach(r => {
        const g3 = newGroup(), pad = 14, NW = 400;
        const bg = BG(pid, x, ty, cw, 100, g3);
        const nm = T(pid, x + pad, ty + pad - 4, NW, r.name, { fs: 24, bold: true, color: C.strong, group: g3 });
        const e2 = T(pid, x + pad, bottom(nm) - 4, NW, `✔ ${r.es}`, { fs: FS.small, bold: true, color: C.green, group: g3 });
        const rx = x + pad + NW + 16, rw = cw - pad - (rx - x);
        const pr = T(pid, rx, ty + pad, rw, r.prompt, { fs: FS.small, bold: true, color: C.green, fill: C.greenBg, group: g3 });
        const pq = T(pid, rx + 14, bottom(pr) + 2, rw - 14, r.para, { fs: FS.small, color: C.text, group: g3 });
        const bb = Math.max(bottom(e2), bottom(pq)) + pad - 6;
        bg.height = Math.round(bb - ty); ty = bb + 10;
      });
      end = Math.max(end, ty - 10);
    });
    return end;
  }

  // Filas de texto con fondo alterno (reglas, errores). lines: textos ya numerados o con casilla
  function filas(pid, x, y, w, lines, fs_ = 23) {
    let ty = y, last = y;
    lines.forEach((l, i) => { const t = T(pid, x, ty, w, l, { fs: fs_, color: C.text, fill: i % 2 ? C.cardAlt : C.card }); last = bottom(t); ty = last + 4; });
    return last;
  }

  // Frase de ejemplo o de prompt destacada en verde con fondo; devuelve el texto creado
  function ejemplo(pid, x, y, w, text, fs_ = FS.read) {
    return T(pid, x, y, w, text, { fs: fs_, bold: true, color: C.green, fill: C.greenBg });
  }

  // Chuleta en dos columnas. pairs: [[etiqueta, valor], …]
  function chuleta(pid, x0, y0, w, pairs, labelW = 520) {
    const half = Math.ceil(pairs.length / 2), cw = (w - 36) / 2; let end = y0;
    pairs.forEach((p, i) => {
      const col = i < half ? 0 : 1, row = i < half ? i : i - half;
      const x = x0 + col * (cw + 36), yy = y0 + row * 64;
      T(pid, x, yy, labelW, p[0], { fs: FS.body, bold: true, color: C.green, fill: C.greenBg, h: 60, mid: true });
      const v = T(pid, x + labelW + 4, yy, cw - labelW - 4, p[1], { fs: FS.body, color: C.text, fill: row % 2 ? C.cardAlt : C.card, h: 60, mid: true });
      end = Math.max(end, bottom(v));
    });
    return end;
  }

  // Tabla clave → valor. rows: [[clave, valor], …]; la primera fila es la cabecera. Devuelve la y siguiente
  function tablaClaveValor(pid, x, y, w, rows, keyW = 300) {
    let ty = y;
    rows.forEach((r, i) => {
      const head = i === 0, fill = head ? C.head : i % 2 ? C.card : C.cardAlt;
      const a = T(pid, x, ty, keyW, r[0], { fs: FS.read, bold: true, color: head ? C.strong : C.green, fill, h: 58, mid: true });
      const v = T(pid, x + keyW + 4, ty, w - keyW - 4, r[1], { fs: FS.read, bold: head, color: head ? C.strong : C.text, fill, h: 58, mid: true });
      const mh = Math.max(a.height, v.height); a.height = v.height = mh; ty += mh + 4;
    });
    return ty;
  }

  // ---------- Salida ----------
  // Escribe el bloque de portapapeles. Si faltan medidas, lanza measure.js y repite el script que llama.
  function finish(out) {
    if (missing.size) {
      fs.writeFileSync(path.join(work, 'measure_req.json'), JSON.stringify([...missing.values()]));
      if (process.env.BB_APUNTES_NO_MEASURE) { console.error(`Siguen faltando ${missing.size} medidas de texto.`); process.exit(1); }
      console.log(`Midiendo ${missing.size} textos en la copia aislada de la app…`);
      const env = { ...process.env, BB_APUNTES_WORK: work };
      const r = spawnSync(process.execPath, [path.join(__dirname, 'measure.js')], { stdio: 'inherit', env });
      if (r.status !== 0) process.exit(1);
      const again = spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...env, BB_APUNTES_NO_MEASURE: '1' } });
      process.exit(again.status == null ? 1 : again.status);
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    items.forEach(i => { minX = Math.min(minX, i.x); minY = Math.min(minY, i.y); maxX = Math.max(maxX, i.x + i.width); maxY = Math.max(maxY, i.y + i.height); });
    const bounds = { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY, centerX: (minX + maxX) / 2, centerY: (minY + maxY) / 2 };
    fs.writeFileSync(out, JSON.stringify({ source: 'brainboard', version: 1, boardId, timestamp: Date.now(), bounds, items }));
    const t = {}; items.forEach(i => { t[i.type] = (t[i.type] || 0) + 1; });
    console.log(`${items.length} elementos`, JSON.stringify(t));
    items.filter(i => i.type === 'frame' && !i.parentId).forEach(b => console.log(`  bloque «${b.title}»: ${b.width} × ${b.height} en ${b.x}, ${b.y}`));
    console.log(`zona ocupada: ${bounds.width} × ${bounds.height} desde ${minX}, ${minY}`);
    console.log('guardado en', out);
    return { items, bounds };
  }

  return { C, FS, W, P, GAP, SP, items, bottom, cap1, symColor, LEG, newGroup,
    frame, T, IMG, BG, EMBED, blockHeader, closeBlock, enUnaFrase, section, closeSection, grid,
    fichaConcepto, fichaCatalogo, fichaPlano, columnasLista, filas, ejemplo, chuleta, tablaClaveValor, finish };
}

module.exports = { createApuntes, mosaicOrigin, C, FS, W, P, GAP, SP, LEG, WORK, bottom, cap1, symColor };
