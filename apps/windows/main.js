/* Bonnie op Windows. De kassa zelf zit in de app (www/) en draait in een eigen venster.
   Dit bestand regelt het venster, printen, opslaan en het scherm aan laten staan. */
const { app, BrowserWindow, Menu, dialog, ipcMain, net, powerSaveBlocker, protocol, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const WWW = path.join(__dirname, 'www');
const START = 'bonnie://app/index.html';
let win = null, wakker = null;

// Een eigen adres in plaats van file://, zodat opslag en beveiliging werken als op een gewone website.
protocol.registerSchemesAsPrivileged([{ scheme: 'bonnie', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } });
  app.whenReady().then(start);
  app.on('window-all-closed', () => app.quit());
}

function start() {
  Menu.setApplicationMenu(null);
  protocol.handle('bonnie', r => {
    const f = path.join(WWW, decodeURIComponent(new URL(r.url).pathname));
    if (!f.startsWith(WWW + path.sep) || !fs.existsSync(f)) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(f).toString());
  });
  // Bonnie heeft geen camera, microfoon of locatie nodig; kopiëren en volledig scherm wel.
  session.defaultSession.setPermissionRequestHandler((w, p, cb) => cb(['clipboard-sanitized-write', 'fullscreen'].includes(p)));

  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 360, minHeight: 560, show: false,
    title: 'Bonnie', backgroundColor: '#ff5a36', icon: path.join(WWW, 'icon-512.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false }
  });
  win.maximize();
  win.show();
  win.on('closed', () => { win = null });

  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => { buiten(url); return { action: 'deny' } });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith('bonnie://app/')) { e.preventDefault(); buiten(url) } });
  wc.on('render-process-gone', () => { if (win) win.loadURL(START) });
  // F11 is volledig scherm, F5 is opnieuw laden.
  wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault() }
    else if (i.key === 'F5') { wc.reload(); e.preventDefault() }
  });
  win.loadURL(START);
}

function buiten(url) { if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url) }

const vanBonnie = e => win && e.sender === win.webContents;

ipcMain.on('print', async (e, html, naam) => {
  if (!vanBonnie(e)) return;
  // De bon komt in een onzichtbaar venster zonder scripts; Windows toont daarna het printvenster.
  const p = new BrowserWindow({ show: false, title: naam, webPreferences: { javascript: false } });
  const f = path.join(app.getPath('temp'), 'bonnie-print-' + process.pid + '-' + Date.now() + '.html');
  const klaar = () => { if (!p.isDestroyed()) p.destroy(); fs.rm(f, { force: true }, () => {}) };
  try {
    fs.writeFileSync(f, html);
    await p.loadFile(f);
    p.webContents.print({ silent: false, printBackground: true }, (ok, reden) => {
      klaar();
      if (!ok && !/cancel/i.test(reden || '')) fout('Printen lukt niet', 'Controleer of er een printer is ingesteld in Windows.');
    });
  } catch { klaar(); fout('Printen lukt niet', 'Probeer het nog eens.') }
});

ipcMain.on('save', async (e, naam, base64) => {
  if (!vanBonnie(e)) return;
  const { filePath } = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), path.basename(naam)) });
  if (!filePath) return;
  try { fs.writeFileSync(filePath, Buffer.from(base64, 'base64')) }
  catch { fout('Opslaan lukt niet', 'Kies een andere map, of sluit het bestand als het nog open staat.') }
});

ipcMain.on('keepOn', (e, aan) => {
  if (!vanBonnie(e)) return;
  if (aan && wakker === null) wakker = powerSaveBlocker.start('prevent-display-sleep');
  else if (!aan && wakker !== null) { powerSaveBlocker.stop(wakker); wakker = null }
});

function fout(titel, tekst) { if (win) dialog.showMessageBox(win, { type: 'warning', title: 'Bonnie', message: titel, detail: tekst }) }
