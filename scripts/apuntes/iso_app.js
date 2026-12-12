// Copia aislada de Brain Board para medir y probar apuntes sin tocar los datos del usuario.
// Copia app_bundle/ a la carpeta de trabajo, con su propio perfil (appData y Documentos), y la controla por CDP.
// Exporta start(), que devuelve { ev, send, kill, sleep }.
//
// Electron: la versión del instalador (31.2.0). Se coge de la variable ELECTRON_31_EXE; si no está,
// se instala electron@31.2.0 en la carpeta de trabajo (unos 100 MB, solo la primera vez).
// La ventana de prueba es visible: no hay que tocarla mientras trabaja.
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync, execSync } = require('child_process');
const { WORK } = require('./apuntes_lib.js');

const REPO = path.resolve(__dirname, '..', '..');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function ensureElectron(work) {
  if (process.env.ELECTRON_31_EXE && fs.existsSync(process.env.ELECTRON_31_EXE)) return process.env.ELECTRON_31_EXE;
  const dir = path.join(work, 'electron31');
  const exe = path.join(dir, 'node_modules', 'electron', 'dist', 'electron.exe');
  if (!fs.existsSync(exe)) {
    console.log('Instalando electron@31.2.0 (solo la primera vez)…');
    fs.mkdirSync(dir, { recursive: true });
    execSync(`npm install electron@31.2.0 --prefix "${dir}" --no-audit --no-fund`, { stdio: 'inherit' });
  }
  return exe;
}

// name: nombre de la copia (carpeta isoapp_<name>; nunca igual que un script de esa carpeta)
// board + boardId: JSON de un tablero para abrirlo en la copia (por ejemplo, el que saca leer_tablero.js)
// images: nombres de archivo que hay que traer de las imágenes del usuario (solo se leen)
async function start({ name = 'run', port = 9351, board = null, boardId = null, images = [], width = 1900, height = 1300, work = WORK } = {}) {
  fs.mkdirSync(work, { recursive: true });
  const exe = ensureElectron(work);
  const ISO = path.join(work, 'isoapp_' + name);
  fs.rmSync(ISO, { recursive: true, force: true });
  const src = path.join(REPO, 'app_bundle');
  // Sin las semillas de tableros del usuario: solo la de Ejemplo, que va en el instalador
  fs.cpSync(src, path.join(ISO, 'app_bundle'), { recursive: true, filter: p => {
    const rel = path.relative(src, p).replace(/\\/g, '/');
    return !rel.startsWith('boards/') || rel === 'boards/ejemplo.json';
  } });
  const appData = path.join(ISO, 'profile', 'appdata');
  const docs = path.join(ISO, 'profile', 'docs');
  const img = path.join(appData, 'BrainBoard', 'extracted_board');
  fs.mkdirSync(img, { recursive: true });
  fs.mkdirSync(docs, { recursive: true });
  fs.mkdirSync(path.join(ISO, 'app_bundle', 'boards'), { recursive: true });

  const wanted = new Set(images.map(f => path.basename(f)));
  let meta = null;
  if (board) {
    const b = typeof board === 'string' ? JSON.parse(fs.readFileSync(board, 'utf8')) : board;
    b.userModified = false; b.seedVersion = 999;
    fs.writeFileSync(path.join(ISO, 'app_bundle', 'boards', boardId + '.json'), JSON.stringify(b));
    (b.items || []).forEach(i => { if (i.type === 'image' && i.src && !i.src.startsWith('data:')) wanted.add(path.basename(i.src)); });
    meta = { id: boardId, title: b.name || b.title || boardId, category: 'General', icon: '📋', thumbnail: null };
  }
  // Las imágenes se copian (nunca se mueven) desde la carpeta de imágenes del usuario; las de app_bundle/assets ya van en la copia
  const userImg = path.join(process.env.APPDATA || '', 'BrainBoard', 'extracted_board');
  const bundled = path.join(src, 'assets');
  let copied = 0, inBundle = 0; const notFound = [];
  for (const f of wanted) {
    const p = path.join(userImg, f);
    if (fs.existsSync(p)) { fs.copyFileSync(p, path.join(img, f)); copied++; }
    else if (fs.existsSync(path.join(bundled, f))) inBundle++;
    else notFound.push(f);
  }
  if (wanted.size) console.log(`imágenes: ${copied} copiadas, ${inBundle} de la app, ${notFound.length} sin encontrar${notFound.length ? ' (' + notFound.slice(0, 5).join(', ') + ')' : ''}`);

  const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(ISO, 'package.json'), JSON.stringify({ name: 'bb-iso', productName: 'Brain Board', version: pkg.version, main: 'launcher.js' }));
  fs.writeFileSync(path.join(ISO, 'launcher.js'), `
const { app } = require('electron');
process.env.NODE_PATH = ${JSON.stringify(path.join(REPO, 'node_modules'))};
require('module').Module._initPaths();
process.env.APPDATA = ${JSON.stringify(appData)};
app.setPath('appData', ${JSON.stringify(appData)});
app.setPath('documents', ${JSON.stringify(docs)});
app.commandLine.appendSwitch('remote-debugging-port', '${port}');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
require('./app_bundle/main.js');
`);
  const proc = spawn(exe, ['.'], { cwd: ISO, stdio: 'ignore' });
  const kill = () => spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F']);
  try {
    let wsUrl;
    for (let i = 0; i < 80 && !wsUrl; i++) {
      try { const t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); wsUrl = (t.find(x => x.type === 'page' && /index\.html/.test(x.url)) || {}).webSocketDebuggerUrl; } catch (e) {}
      if (!wsUrl) await sleep(500);
    }
    if (!wsUrl) throw new Error('la copia aislada no arrancó');
    const ws = new WebSocket(wsUrl);
    await new Promise(r => { ws.onopen = r; });
    let seq = 0; const pend = new Map();
    ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
    const send = (method, params = {}) => new Promise(r => { const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 800));
      return r.result.result.value;
    };
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    for (let i = 0; i < 60; i++) { if (await ev('!!(window.engine && window.switchBoard && window.workspaceBoards)')) break; await sleep(500); }
    await sleep(1500);
    if (meta) {
      await ev(`(() => { if (!workspaceBoards.find(b => b.id === ${JSON.stringify(boardId)})) workspaceBoards.push(${JSON.stringify(meta)}); return true; })()`);
      await ev(`switchBoard(${JSON.stringify(boardId)})`);
      await sleep(4000);
    }
    return { send, ev, kill, sleep, dir: ISO };
  } catch (e) { kill(); throw e; }
}

module.exports = { start, sleep, REPO };
