// Entrega un bloque de apuntes ya probado: lo guarda en Documentos\BrainBoard\<nombre>.json y, con
// --portapapeles, lo deja en el portapapeles de Windows para pegarlo en el tablero con Ctrl+V.
//
//   node entregar.js <bloque.json> <nombre> [--portapapeles]
//
// Antes de entregar: las imágenes del bloque tienen que estar en %APPDATA%\BrainBoard\extracted_board
// (o en app_bundle/assets); el script avisa de las que falten.
// --portapapeles sobrescribe lo que el usuario tuviera copiado: avisarle.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { documentsDir } = require('./leer_tablero.js');

const args = process.argv.slice(2);
const [src, name] = args;
if (!src || !name) { console.error('Uso: node entregar.js <bloque.json> <nombre> [--portapapeles]'); process.exit(2); }

const text = fs.readFileSync(src, 'utf8');
const payload = JSON.parse(text);
if (payload.source !== 'brainboard' || !Array.isArray(payload.items)) { console.error('No es un bloque de portapapeles de Brain Board'); process.exit(1); }

const userImg = path.join(process.env.APPDATA || '', 'BrainBoard', 'extracted_board');
const bundled = path.resolve(__dirname, '..', '..', 'app_bundle', 'assets');
const missing = [...new Set(payload.items.filter(i => i.type === 'image' && i.src && !i.src.startsWith('data:')).map(i => path.basename(i.src)))]
  .filter(f => !fs.existsSync(path.join(userImg, f)) && !fs.existsSync(path.join(bundled, f)));
if (missing.length) { console.error(`Faltan ${missing.length} imágenes en ${userImg}: ${missing.slice(0, 8).join(', ')}`); process.exit(1); }

const dir = path.join(documentsDir(), 'BrainBoard');
fs.mkdirSync(dir, { recursive: true });
const dest = path.join(dir, name.replace(/\.json$/i, '') + '.json');
fs.writeFileSync(dest, text);
console.log(`guardado: ${dest} (${payload.items.length} elementos)`);

if (args.includes('--portapapeles')) {
  const r = spawnSync('powershell', ['-NoProfile', '-Command', 'Set-Clipboard -Value ([IO.File]::ReadAllText($env:BB_APUNTES_FILE, [Text.Encoding]::UTF8)); $c = Get-Clipboard -Raw; if ($c -eq [IO.File]::ReadAllText($env:BB_APUNTES_FILE, [Text.Encoding]::UTF8)) { "portapapeles: listo para pegar con Ctrl+V" } else { "portapapeles: NO coincide con el archivo"; exit 1 }'],
    { encoding: 'utf8', env: { ...process.env, BB_APUNTES_FILE: dest } });
  process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');
  if (r.status !== 0) process.exit(1);
}
