/* Start de echte app en loopt de belangrijkste stappen na.
   node test.js            de app uit deze map
   node test.js <Bonnie.exe>   een geïnstalleerde versie
   De database is nagemaakt, behalve bij de laatste stap: die logt met een fout wachtwoord in op de echte. */
const { _electron } = require('playwright-core');
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const exe = process.argv[2], uit = process.env.SHOTS || path.join(__dirname, 'build', 'shots');
const zid = '11111111-1111-4111-8111-111111111111', uid = '22222222-2222-4222-8222-222222222222';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const docs = [];

async function nep(route) {
  const r = route.request(), u = new URL(r.url()), json = (b, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(b) });
  if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  const user = { id: uid, email: 'test@example.com', aud: 'authenticated', role: 'authenticated' };
  if (u.pathname.endsWith('/token')) return json({ access_token: 'x.' + Buffer.from(JSON.stringify({ sub: uid, exp: 4e9 })).toString('base64url') + '.x', token_type: 'bearer', expires_in: 36000, expires_at: 4e9, refresh_token: 'r', user });
  if (u.pathname.endsWith('/leden')) return json([{ zaak_id: zid, rol: 'eigenaar' }]);
  if (u.pathname.endsWith('/zaken')) return json({ id: zid, naam: 'Testzaak', owner: uid, proef_tot: '2099-01-01T00:00:00Z', licentie_tot: null });
  if (u.pathname.endsWith('/docs')) {
    if (r.method() === 'GET') return json(docs);
    docs.push(...[].concat(r.postDataJSON() || [])); return json(null, 201);
  }
  return json({});
}

(async () => {
  fs.mkdirSync(uit, { recursive: true });
  const profiel = fs.mkdtempSync(path.join(os.tmpdir(), 'bonnie-test-'));
  const args = ['--user-data-dir=' + profiel, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])];
  const start = () => _electron.launch(exe ? { executablePath: exe, args } : { args: [__dirname, ...args] });
  const login = async (p, pw) => { await p.waitForSelector('#cf'); 
    // Echt typen, toets voor toets, en kijken of het er staat.
    const typ = async (s, t) => { await p.click(s); await p.keyboard.type(t, { delay: 20 }); assert.equal(await p.inputValue(s), t, 'typen in ' + s) };
    await typ('#c-mail', 'test123@example.com'); await typ('#c-pw', pw); await p.keyboard.press('Enter') };

  let app = await start(), p = await app.firstWindow(), fouten = [];
  p.on('pageerror', e => fouten.push(String(e)));
  await p.context().route('https://*.supabase.co/**', nep);
  assert.equal(p.url(), 'bonnie://app/index.html');
  await login(p, 'geheim123');
  await p.waitForSelector('#cloud', { state: 'detached', timeout: 30000 });
  await p.waitForTimeout(4000);
  await p.screenshot({ path: path.join(uit, '1-start.png') });
  console.log('ok   inloggen en kassa openen');

  // De inlogcode van het personeel moet ook met het toetsenbord werken.
  for (const c of '1011234') { await p.keyboard.press(c); await p.waitForTimeout(120) }
  await p.waitForSelector('#nav [data-v]', { state: 'visible', timeout: 10000 });
  await p.waitForTimeout(1000);
  await p.screenshot({ path: path.join(uit, '1b-kassa.png') });
  console.log('ok   personeelscode typen');

  // Printen en opslaan: kijk wat er bij Windows aankomt, zonder echt venster.
  await app.evaluate(({ dialog, app }) => {
    global.nagekeken = { prints: [] };
    dialog.showSaveDialog = async (w, o) => { global.nagekeken.save = o.defaultPath; return { filePath: require_path(app.getPath('temp')) } };
    function require_path(t) { return t + '/bonnie-test-export.csv' }
    app.on('web-contents-created', (e, wc) => { wc.print = (o, cb) => { wc.capturePage().catch(() => {}); global.nagekeken.prints.push({ titel: wc.getTitle(), url: wc.getURL() }); cb(true) } });
  });
  await p.evaluate(async () => { const d = await claude.use('downloads'); await d.save({ filename: 'bon-1.html', data: '<!DOCTYPE html><title>Bon 1</title><p>€ 5,00</p><script>print()</script>' }); await d.save({ filename: 'bonnen.csv', data: '\ufeffBon;€ 5' }) });
  await p.waitForTimeout(3000);
  const n = await app.evaluate(({ app }) => ({ ...global.nagekeken, temp: app.getPath('temp') }));
  assert.equal(n.prints.length, 1); assert.equal(n.prints[0].titel, 'Bon 1');
  assert.ok(n.save.endsWith('bonnen.csv'));
  assert.equal(fs.readFileSync(path.join(n.temp, 'bonnie-test-export.csv'), 'utf8'), '\ufeffBon;€ 5');
  console.log('ok   printen en opslaan');

  await p.evaluate(() => { location.href = 'https://example.invalid/' }).catch(() => {});
  await p.waitForTimeout(500);
  assert.equal(p.url(), 'bonnie://app/index.html');
  console.log('ok   vreemde pagina openen kan niet');
  await app.close();

  // Opnieuw starten: nog ingelogd, ook als er geen internet is.
  app = await start(); p = await app.firstWindow();
  p.on('pageerror', e => fouten.push(String(e)));
  await p.context().route('https://*.supabase.co/**', r => r.abort());
  await p.reload();
  await p.waitForFunction(() => window.bonnieCloud?.zaak?.naam === 'Testzaak' && !document.getElementById('cloud'), null, { timeout: 60000 });
  console.log('ok   opnieuw starten zonder internet');
  await p.evaluate(() => localStorage.clear());
  await app.close();

  app = await start(); p = await app.firstWindow();
  await login(p, 'fout-wachtwoord');
  await p.waitForSelector('.cm.bad', { timeout: 30000 });
  const m = await p.textContent('.cm.bad');
  await p.screenshot({ path: path.join(uit, '2-inlog.png') });
  assert.equal(m, 'E-mail of wachtwoord klopt niet.');
  console.log('ok   de echte database antwoordt');
  await app.close();
  assert.deepEqual(fouten, []);
})().catch(e => { console.error(e); process.exit(1) });
