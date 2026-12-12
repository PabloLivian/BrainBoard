// Mide en el motor real de la app (engine.measureTextItemHeight) el alto que necesita cada texto
// pendiente (measure_req.json de la carpeta de trabajo) y lo guarda en measure_cache.json.
// Lo lanza apuntes_lib.js desde finish(); no hace falta ejecutarlo a mano.
const fs = require('fs');
const path = require('path');
const { WORK } = require('./apuntes_lib.js');
const { start } = require('./iso_app.js');

(async () => {
  const req = JSON.parse(fs.readFileSync(path.join(WORK, 'measure_req.json'), 'utf8'));
  const cacheFile = path.join(WORK, 'measure_cache.json');
  const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
  const app = await start({ name: 'measure', port: 9352 });
  try {
    // Sin las fuentes cargadas, las medidas salen con otra letra y los textos no caben después
    await app.ev(`Promise.all([document.fonts.load('700 20px OpenSans'), document.fonts.load('400 20px OpenSans'), document.fonts.ready]).then(() => true)`);
    await app.sleep(800);
    for (let i = 0; i < req.length; i += 200) {
      const chunk = req.slice(i, i + 200);
      const res = await app.ev(`(${JSON.stringify(chunk)}).map(r => engine.measureTextItemHeight({ type: 'text', text: r.text, width: r.w, fontSize: r.fs, isBold: r.bold, fillColor: r.fill ? '#111111' : null }))`);
      chunk.forEach((r, k) => { cache[r.key] = res[k]; });
    }
    fs.writeFileSync(cacheFile, JSON.stringify(cache));
    console.log(`medidos ${req.length} textos (${Object.keys(cache).length} en la caché)`);
  } catch (e) { console.error(e); process.exitCode = 1; } finally { app.kill(); }
})();
