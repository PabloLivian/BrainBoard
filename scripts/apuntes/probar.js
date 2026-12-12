// Prueba un bloque de apuntes en la copia aislada de la app: lo pega con Ctrl+V de verdad, comprueba que
// todo cabe y hace capturas en oscuro y en claro. No toca los datos del usuario.
//
//   node probar.js <bloque.json> [--tablero <tablero.json>] [--quitar <ids.json>] [--capturas <capturas.json>] [--salida <carpeta>]
//
//   --tablero   JSON del tablero de destino (el que saca leer_tablero.js), para ver el bloque en su sitio.
//               Sin él, se pega en un tablero vacío.
//   --quitar    lista de ids del tablero que el bloque sustituye (se quitan solo en la copia).
//   --capturas  [{ name, cx, cy, zoom, dark, wait }]: centro en coordenadas del tablero. Sin él: vista general
//               en oscuro y en claro, y un detalle del principio del primer bloque.
//   --salida    carpeta de las capturas (por defecto, la del bloque).
//
// Termina con error si algún texto no cabe en su caja, algo se sale de su marco, hay un parentId
// sin marco, no se ha pegado todo o falta alguna imagen.
const fs = require('fs');
const path = require('path');
const { start } = require('./iso_app.js');

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const payloadFile = args[0];
if (!payloadFile || payloadFile.startsWith('--')) { console.error('Uso: node probar.js <bloque.json> [--tablero t.json] [--quitar ids.json] [--capturas c.json] [--salida carpeta]'); process.exit(2); }

(async () => {
  const payloadText = fs.readFileSync(payloadFile, 'utf8');
  const payload = JSON.parse(payloadText), P = payload.bounds;
  const outDir = opt('--salida') || path.dirname(path.resolve(payloadFile));
  fs.mkdirSync(outDir, { recursive: true });
  const boardFile = opt('--tablero');
  const board = boardFile ? JSON.parse(fs.readFileSync(boardFile, 'utf8')) : { id: 'prueba_apuntes', name: 'Prueba de apuntes', items: [] };
  const boardId = board.id || payload.boardId || 'prueba_apuntes';
  const app = await start({ name: 'probar', port: 9353, board, boardId, images: payload.items.filter(i => i.type === 'image' && i.src && !i.src.startsWith('data:')).map(i => i.src) });
  const { send, ev, sleep } = app;
  let ok = true;
  try {
    console.log('tablero cargado:', await ev('engine.items.length'), 'elementos');
    if (opt('--quitar')) {
      const ids = fs.readFileSync(opt('--quitar'), 'utf8');
      console.log('tras quitar lo que se sustituye:', await ev(`(() => { const s = new Set(${ids}); engine.items = engine.items.filter(i => !s.has(i.id)); engine.render(); return engine.items.length; })()`));
    }
    // Pegar como lo hará el usuario: bloque en el portapapeles (el de la copia aislada no existe aparte:
    // es el de Windows, así que se guarda lo que hubiera y se devuelve al terminar), ratón en el centro y Ctrl+V
    const prev = await ev(`require('electron').clipboard.readText()`);
    await ev(`require('electron').clipboard.writeText(${JSON.stringify(payloadText)}), true`);
    await ev(`(() => { engine.camera = { x: -(${P.centerX}), y: -(${P.centerY}), zoom: 0.05 }; engine.renderNow(); return true; })()`);
    const cx = await ev('engine.width / 2'), cy = await ev('engine.height / 2');
    const rect = await ev(`(() => { const r = engine.canvas.getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x + cx, y: rect.y + cy });
    await sleep(300);
    const n0 = await ev('engine.items.length');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2 });
    await sleep(3500);
    await ev(`require('electron').clipboard.writeText(${JSON.stringify(prev || '')}), true`);
    const pasted = (await ev('engine.items.length')) - n0;
    console.log(`pegados ${pasted} de ${payload.items.length}`);
    if (pasted !== payload.items.length) ok = false;
    // Llevar lo pegado a su posición exacta (el pegado se centra en el ratón) y quitar el aviso de pegado
    const sel = await ev(`(() => { const s = [...engine.selectedItemIds].map(id => engine.getItemById(id)).filter(Boolean); let a = 1e9, b = 1e9; s.forEach(i => { a = Math.min(a, i.x); b = Math.min(b, i.y); }); return { n: s.length, a, b }; })()`);
    await ev(`(() => { const s = [...engine.selectedItemIds].map(id => engine.getItemById(id)).filter(Boolean); const dx = ${P.minX} - (${sel.a}), dy = ${P.minY} - (${sel.b}); s.forEach(i => { i.x += dx; i.y += dy; }); window.__pasted = new Set(s.map(i => i.id)); engine.selectedItemIds = new Set(); if (engine.onSelectionChange) engine.onSelectionChange([]); [...document.querySelectorAll('button')].filter(b => /Entendido/.test(b.textContent)).forEach(b => b.click()); engine.render(); return true; })()`);
    await ev(`Promise.all([document.fonts.load('700 20px OpenSans'), document.fonts.load('400 20px OpenSans')]).then(() => true)`);
    const chk = await ev(`(() => { const P = window.__pasted; const its = engine.items.filter(i => P.has(i.id));
      const noCabe = its.filter(i => i.type === 'text').map(i => ({ t: (i.text || '').slice(0, 36), h: Math.round(i.height), need: Math.round(engine.measureTextItemHeight(i)), fs: i.fontSize, w: i.width })).filter(o => o.need > o.h + 1);
      const byId = new Map(its.map(i => [i.id, i]));
      const fuera = its.filter(i => i.parentId && byId.has(i.parentId)).filter(i => { const f = byId.get(i.parentId); return i.x < f.x - 1 || i.y < f.y - 1 || i.x + i.width > f.x + f.width + 1 || i.y + i.height > f.y + f.height + 1; }).map(i => i.type + ':' + (i.text || i.src || i.title || '').slice(0, 30));
      const sinPadre = its.filter(i => i.parentId && !engine.getItemById(i.parentId)).length;
      const grupos = new Set(its.map(i => i.linkGroup).filter(Boolean)).size;
      return { noCabe: noCabe.length, noCabeEj: noCabe.slice(0, 12), fuera: fuera.length, fueraEj: fuera.slice(0, 8), sinPadre, grupos }; })()`);
    console.log(`textos que no caben: ${chk.noCabe} · fuera de su marco: ${chk.fuera} · parentId sin marco: ${chk.sinPadre} · grupos unidos: ${chk.grupos}`);
    if (chk.noCabe) console.log('  no caben:', JSON.stringify(chk.noCabeEj));
    if (chk.fuera) console.log('  fuera:', JSON.stringify(chk.fueraEj));
    if (chk.noCabe || chk.fuera || chk.sinPadre) ok = false;

    let shots;
    if (opt('--capturas')) shots = JSON.parse(fs.readFileSync(opt('--capturas'), 'utf8'));
    else {
      // Vista general con margen, para que las barras de la app no tapen el título
      const zoom = Math.min(cx * 2 / (P.width * 1.08), cy * 2 / (P.height * 1.18));
      const first = payload.items.find(i => i.type === 'frame' && !i.parentId) || { x: P.minX, y: P.minY };
      // Detalle: el principio del primer bloque, dejando sitio a las barras de la app (arriba y a la izquierda)
      const dz = 0.42, dcx = first.x + (cx - 90) / dz, dcy = first.y + (cy - 110) / dz;
      shots = [
        { name: 'apuntes_general_oscuro.png', cx: P.centerX, cy: P.centerY, zoom, dark: true, wait: 12000 },
        { name: 'apuntes_detalle_oscuro.png', cx: dcx, cy: dcy, zoom: dz, dark: true, wait: 8000 },
        { name: 'apuntes_detalle_claro.png', cx: dcx, cy: dcy, zoom: dz, dark: false, wait: 8000 },
        { name: 'apuntes_general_claro.png', cx: P.centerX, cy: P.centerY, zoom, dark: false, wait: 6000 }
      ];
    }
    for (const s of shots) {
      await ev(`document.body.classList.toggle('dark-theme', ${!!s.dark}); engine.isDarkMode = ${!!s.dark}; engine.camera = { x: ${-s.cx}, y: ${-s.cy}, zoom: ${s.zoom} }; engine.render(); true`);
      await sleep(s.wait || 6000);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(outDir, s.name), Buffer.from(shot.result.data, 'base64'));
      console.log('captura', path.join(outDir, s.name));
    }
    const imgs = await ev(`(() => { const P = window.__pasted; const im = engine.items.filter(i => P.has(i.id) && i.type === 'image'); return [im.length, im.filter(i => i.imgElement && i.imgElement.complete && i.imgElement.naturalWidth).length]; })()`);
    console.log(`imágenes cargadas: ${imgs[1]} de ${imgs[0]}`);
    if (imgs[1] !== imgs[0]) ok = false;
    console.log(ok ? 'TODO BIEN' : 'HAY FALLOS: revisar arriba');
  } catch (e) { console.error(e); ok = false; } finally { app.kill(); }
  process.exit(ok ? 0 : 1);
})();
