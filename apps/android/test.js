/* Loopt de Android-app na op een namaaktelefoon (emulator) of een toestel in ontwikkelmodus.
   Gebruik: node test.js <Bonnie.apk>. Nodig: adb en Node 22 of nieuwer.
   De database is nagemaakt, behalve bij de stap met het foute wachtwoord: die gaat naar de echte. */
const { execFileSync } = require('child_process');
const assert = require('assert'), fs = require('fs'), path = require('path');
process.exitCode = 1; // pas goed als het einde echt gehaald is
const PAK = 'nl.bonnie.kassa', uit = process.env.SHOTS || path.join(__dirname, 'build', 'shots');
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 26 });
const sh = c => adb('shell', c).toString();
const wacht = ms => new Promise(r => setTimeout(r, ms));
async function tot(naam, f, ms = 60000) {
  for (const t = Date.now(); Date.now() - t < ms;) { try { const r = await f(); if (r) return r } catch {} await wacht(500) }
  foto('mislukt'); throw new Error('Duurt te lang: ' + naam + '. Op het scherm: ' + voor() + ' ' + (stand ? JSON.stringify(await stand().catch(String)) : ''));
}
const foto = n => fs.writeFileSync(path.join(uit, n + '.png'), adb('exec-out', 'screencap', '-p'));
const voor = () => (sh('dumpsys activity activities').match(/(?:topResumedActivity|mResumedActivity|ResumedActivity)[^\n]*/) || [''])[0];
const ok = t => console.log('ok   ' + t);

const zid = '11111111-1111-4111-8111-111111111111', uid = '22222222-2222-4222-8222-222222222222';
function nep(methode, url) {
  const p = new URL(url).pathname;
  if (p.endsWith('/token')) return { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: uid, exp: 4e9 })).toString('base64url') + '.x', token_type: 'bearer', expires_in: 36000, expires_at: 4e9, refresh_token: 'r', user: { id: uid, email: 'test@example.com', aud: 'authenticated', role: 'authenticated' } };
  if (p.endsWith('/leden')) return [{ zaak_id: zid, rol: 'eigenaar' }];
  if (p.endsWith('/zaken')) return { id: zid, naam: 'Testzaak', owner: uid, proef_tot: '2099-01-01T00:00:00Z', licentie_tot: null };
  return p.endsWith('/docs') ? (methode === 'GET' ? [] : null) : {};
}

const fouten = [];
let stand = null; // wat er op de pagina staat, voor de foutmelding
async function pagina() {
  const doel = await tot('pagina', async () => {
    const pid = sh('pidof ' + PAK).trim();
    adb('forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + pid);
    return (await (await fetch('http://127.0.0.1:9333/json')).json()).find(x => x.url.endsWith('/index.html'));
  });
  const w = new WebSocket(doel.webSocketDebuggerUrl), P = {}; let n = 0;
  await new Promise((r, x) => { w.onopen = r; w.onerror = x });
  let dicht = false;
  w.onclose = () => { dicht = true; Object.values(P).forEach(f => f({ dicht })) };
  const stuur = (method, params = {}) => new Promise((r, x) => { if (dicht) return x(new Error('De pagina is weg')); P[++n] = m => m.dicht ? x(new Error('De pagina is weg')) : r(m); w.send(JSON.stringify({ id: n, method, params })) });
  w.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) { P[m.id]?.(m); delete P[m.id]; return }
    if (m.method === 'Runtime.exceptionThrown') fouten.push(m.params.exceptionDetails.exception?.description);
    if (m.method === 'Fetch.requestPaused') stuur('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200,
      responseHeaders: Object.entries({ 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' }).map(([name, value]) => ({ name, value })),
      body: Buffer.from(JSON.stringify(nep(m.params.request.method, m.params.request.url))).toString('base64') });
  };
  await stuur('Runtime.enable');
  const js = async x => {
    const r = await stuur('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description);
    return r.result.result.value;
  };
  // Tikken zoals een vinger: de plek op de pagina omgerekend naar de plek op het scherm.
  const { screenX, screenY } = JSON.parse(doel.description);
  const tik = async el => {
    const [x, y] = await js(`(() => { const r = (${el}).getBoundingClientRect(), d = devicePixelRatio; return [(r.left + r.width / 2) * d, (r.top + r.height / 2) * d] })()`);
    sh(`input tap ${Math.round(x + screenX)} ${Math.round(y + screenY)}`);
  };
  stand = () => js(`[document.activeElement?.id, document.hasFocus(), [...document.querySelectorAll('#cloud input')].map(i => i.value), document.querySelector('.cm')?.textContent]`);
  return { js, tik, nepAan: () => stuur('Fetch.enable', { patterns: [{ urlPattern: 'https://*.supabase.co/*' }] }), nepUit: () => stuur('Fetch.disable') };
}

process.on('unhandledRejection', e => mis(e));
function mis(e) {
  let log = ''; try { log = sh('logcat -d -b crash,main | grep -E "FATAL|signal|Abort|chromium|AndroidRuntime|Renderer" | tail -15') } catch {}
  console.log('::error::' + (String(e.stack || e) + ' | ' + fouten.join(' | ')).replace(/\n/g, ' ')); console.log(log); process.exit(1);
}

(async () => {
  fs.mkdirSync(uit, { recursive: true });
  try { adb('uninstall', PAK) } catch {}
  adb('install', process.argv[2]);
  sh(`am start -n ${PAK}/.MainActivity`);
  let p;
  await tot('inlogscherm', async () => (p = await pagina()).js('!!document.getElementById("cf") && document.readyState === "complete"'));
  await wacht(4000); foto('1-inlog'); ok('app start met het inlogscherm');
  assert.equal(await p.js('[typeof BonnieApp.print, typeof BonnieApp.save, typeof BonnieApp.keepOn, isSecureContext].join()'), 'function,function,function,true');

  const inloggen = async pw => {
    for (const [s, t] of [['c-mail', 'test123@example.com'], ['c-pw', pw]]) {
      await p.js(`document.getElementById('${s}').value = ''`);
      await p.tik(`document.getElementById('${s}')`); await wacht(1500);
      sh(`input text '${t}'`);
      await tot('typen in ' + s, () => p.js(`document.getElementById('${s}').value === '${t}'`), 15000);
    }
    sh('input keyevent 66');
  };
  await inloggen('fout-wachtwoord');
  await tot('antwoord van de echte database', () => p.js('document.querySelector(".cm.bad")?.textContent === "E-mail of wachtwoord klopt niet."'));
  ok('typen werkt en de echte database antwoordt');

  await p.nepAan();
  await inloggen('geheim123');
  await tot('kassa open', () => p.js('!document.getElementById("cloud") && window.bonnieCloud.zaak?.naam === "Testzaak"'));
  await wacht(4000); foto('2-personeelscode');
  for (const c of '1011234') { await p.tik(`[...document.querySelectorAll('#login button')].find(b => b.textContent.trim() === '${c}')`); await wacht(250) }
  await tot('personeelscode', () => p.js('!!document.querySelector("#nav [data-v]")?.offsetParent'), 20000);
  await wacht(1000); foto('3-kassa'); ok('inloggen met personeelscode');
  assert.match(sh('dumpsys window windows'), /KEEP_SCREEN_ON/); ok('scherm blijft aan');

  await p.js(`claude.use('downloads').then(d => d.save({ filename: 'bon-1.html', data: '<!DOCTYPE html><meta charset="utf-8"><p>Testbon € 5,00</p>' }))`);
  await tot('printvenster', () => /printspooler/.test(voor())); await wacht(2500); foto('4-printen'); ok('printvenster van Android opent');
  sh('input keyevent 4'); await tot('terug in Bonnie', () => voor().includes(PAK));

  await p.js(`claude.use('downloads').then(d => d.save({ filename: 'bonnen.csv', data: 'Bon;5' }))`);
  await tot('opslaanvenster', () => /documentsui/i.test(voor())); await wacht(2000); foto('5-opslaan'); ok('opslaanvenster van Android opent');
  while (!voor().includes(PAK)) { sh('input keyevent 4'); await wacht(1500) }

  await p.js('document.querySelector("dialog").showModal()');
  sh('input keyevent 4');
  await tot('venster dicht', () => p.js('!document.querySelector("dialog[open]")'), 10000);
  assert.ok(voor().includes(PAK)); ok('terugknop sluit eerst een venster');
  sh('input keyevent 4');
  await tot('naar achtergrond', () => !voor().includes(PAK), 10000); ok('daarna gaat de app naar de achtergrond');

  sh('svc wifi disable; svc data disable'); sh('am force-stop ' + PAK); sh(`am start -n ${PAK}/.MainActivity`);
  // De WebView wisselt bij het starten nog van pagina, dus elke keer opnieuw verbinden.
  await tot('kassa zonder internet', async () => (p = await pagina()).js('window.bonnieCloud?.zaak?.naam === "Testzaak" && !document.getElementById("cloud")'), 90000);
  await wacht(3000); foto('6-zonder-internet');
  ok('opnieuw starten zonder internet');
  sh('svc wifi enable; svc data enable');
  assert.deepEqual(fouten, []);
  process.exit(0);
})().catch(mis);
