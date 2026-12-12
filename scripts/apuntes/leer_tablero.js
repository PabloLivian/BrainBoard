// Saca un tablero de la última copia automática de Brain Board (Documentos\BrainBoard\Copias automáticas),
// que es la manera de leer un tablero real sin abrir ni tocar la base de datos de la app.
//
//   node leer_tablero.js                      lista los tableros de la última copia
//   node leer_tablero.js <id> <salida.json>   guarda ese tablero en salida.json
//   node leer_tablero.js <id> <salida.json> --zona x,y,ancho,alto   y dice qué hay dentro de esa zona
//
// La salida lleva los apuntes del usuario: guardarla fuera del repositorio (carpeta temporal).
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function documentsDir() {
  // La carpeta Documentos real (puede estar en OneDrive)
  const r = spawnSync('powershell', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('MyDocuments')"], { encoding: 'utf8' });
  const d = (r.stdout || '').trim();
  if (!d) throw new Error('No se ha podido averiguar la carpeta Documentos');
  return d;
}
function latestBackup() {
  const dir = path.join(documentsDir(), 'BrainBoard', 'Copias automáticas');
  const files = fs.readdirSync(dir).filter(f => /^BrainBoard_copia_\d.*\.json$/.test(f) && !/antes-de-restaurar/.test(f)).sort();
  if (!files.length) throw new Error('No hay copias automáticas en ' + dir);
  return path.join(dir, files[files.length - 1]);
}

if (require.main === module) {
  const [id, out] = process.argv.slice(2);
  const file = latestBackup();
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  console.log('copia:', path.basename(file));
  if (!id) {
    backup.boards.forEach(b => console.log(`  ${b.id}  ·  ${(b.data && b.data.name) || ''}  ·  ${((b.data && b.data.items) || []).length} elementos`));
    process.exit(0);
  }
  const b = backup.boards.find(x => x.id === id);
  if (!b) { console.error(`No hay ningún tablero con id «${id}» en la copia`); process.exit(1); }
  const data = { ...b.data, id };
  if (!out) { console.error('Falta el archivo de salida'); process.exit(2); }
  fs.writeFileSync(out, JSON.stringify(data));
  const items = data.items || [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  // Los conectores y algunos trazos no tienen x / y propios
  items.filter(i => Number.isFinite(i.x) && Number.isFinite(i.y)).forEach(i => { minX = Math.min(minX, i.x); minY = Math.min(minY, i.y); maxX = Math.max(maxX, i.x + (i.width || 0)); maxY = Math.max(maxY, i.y + (i.height || 0)); });
  console.log(`«${data.name}»: ${items.length} elementos, de ${Math.round(minX)}, ${Math.round(minY)} a ${Math.round(maxX)}, ${Math.round(maxY)}`);
  const zi = process.argv.indexOf('--zona');
  if (zi >= 0) {
    const [x, y, w, h] = process.argv[zi + 1].split(',').map(Number);
    const inside = items.filter(i => { const cx = i.x + (i.width || 0) / 2, cy = i.y + (i.height || 0) / 2; return cx >= x && cx <= x + w && cy >= y && cy <= y + h; });
    const t = {}; inside.forEach(i => { t[i.type] = (t[i.type] || 0) + 1; });
    console.log(`en la zona: ${inside.length} elementos`, JSON.stringify(t));
    inside.filter(i => i.type === 'frame').forEach(f => console.log(`  marco «${f.title || ''}»: ${Math.round(f.width)} × ${Math.round(f.height)} en ${Math.round(f.x)}, ${Math.round(f.y)}`));
  }
  console.log('guardado en', out);
}

module.exports = { documentsDir, latestBackup };
