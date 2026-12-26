/* Bonnie in de cloud: login per zaak en opslag in Supabase.
   Dit bestand geeft de kassa dezelfde opslag-functies als binnen Claude
   (claude.use('db') en claude.use('downloads')), maar dan met Supabase. */
(function () {
  const URL = 'https://zpduvgvwewxzznvdqjgs.supabase.co';
  const KEY = 'sb_publishable_yXR01o6OKtfHPG601eEczw_eJhZlupR';
  const sb = window.supabase.createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const cacheKey = z => 'bonnie-cache-' + z;

  const cloud = { sb, zaak: null, user: null, signOut };
  /* Alleen dit apparaat uitloggen; de andere apparaten van de zaak werken door.
     Zonder internet gebeurt er niets (geeft false), want dan kun je ook niet opnieuw inloggen. */
  async function signOut() {
    const { error, status } = await sb.from('zaken').select('id').limit(1);
    if (error && !status) return false;
    await sb.auth.signOut({ scope: 'local' });
    try {
      localStorage.removeItem('bonnie-pend');
      if (cloud.zaak) localStorage.removeItem(cacheKey(cloud.zaak.id));
      if (cloud.user) localStorage.removeItem('bonnie-zaak-' + cloud.user.id);
    } catch {}
    location.reload();
    return true;
  }
  window.bonnieCloud = cloud;
  // De Android- en Windows-app (map apps/) geven dit mee: print, save en keepOn. In de browser bestaat het niet.
  const app = window.BonnieApp || null;


  /* ---------- Opmaak inlogscherm ---------- */
  const st = document.createElement('style');
  st.textContent = `
#cloud{position:fixed;inset:0;z-index:9000;display:grid;place-items:center;padding:20px;overflow:auto;background:#ff5a36;font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d1f23}
#cloud .cb{width:100%;max-width:400px;background:#fff;border-radius:22px;padding:30px 28px 22px;box-shadow:0 24px 60px rgba(60,15,0,.28)}
#cloud .ch{display:flex;align-items:center;gap:10px;margin-bottom:18px}
#cloud .ch svg{width:40px;height:40px;flex:none}
#cloud .ch b{font-size:22px;letter-spacing:-.01em}
#cloud h1,#cloud h2{font-size:21px;margin:0 0 4px;line-height:1.25}
#cloud .cs{margin:0 0 18px;color:#5d636d;font-size:14px}
#cloud form{display:grid;gap:12px}
#cloud label{display:grid;gap:5px;font-size:13px;font-weight:600;color:#3a3f47}
#cloud input{font:inherit;font-weight:400;width:100%;box-sizing:border-box;padding:12px 14px;border:1.5px solid #dcdfe4;border-radius:12px;background:#fafbfc;color:inherit;outline:none;transition:border-color .15s,box-shadow .15s}
#cloud input:focus{border-color:#ff5a36;background:#fff;box-shadow:0 0 0 4px rgba(255,90,54,.15)}
#cloud .cp{margin-top:6px;font:inherit;font-weight:700;padding:13px;border:0;border-radius:12px;background:#ff5a36;color:#fff;cursor:pointer;transition:filter .15s}
#cloud .cp:hover{filter:brightness(.95)}#cloud .cp:disabled{opacity:.6;cursor:wait}
#cloud .cm{margin:0;padding:10px 12px;border-radius:10px;background:#eaf6ee;color:#1e6b3a;font-size:14px}
#cloud .cm.bad{background:#fdecea;color:#a3261b}
#cloud .cl{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:16px;padding-top:14px;border-top:1px solid #eef0f2}
#cloud .cl button{font:inherit;font-size:14px;background:none;border:0;padding:4px 0;color:#d6431f;font-weight:600;cursor:pointer}
#cloud .cl button:hover{text-decoration:underline}
#cloud .cw{display:grid;place-items:center;gap:14px;color:#fff;font-weight:600}
#cloud .cw i{width:34px;height:34px;border-radius:50%;border:3px solid rgba(255,255,255,.35);border-top-color:#fff;animation:cspin .8s linear infinite}
@keyframes cspin{to{transform:rotate(360deg)}}`;
  document.head.append(st);

  /* ---------- Inlogscherm ---------- */
  // De kassa eronder vangt alle toetsen op voor de personeelscode. Dit bestand laadt eerder, dus deze
  // regel gaat voor: toetsen op het inlogscherm van de zaak komen gewoon in het invulveld.
  addEventListener('keydown', e => { if (e.target.closest?.('#cloud')) e.stopImmediatePropagation() }, true);

  let mode = 'in';
  function screen(msg = '', err = false) {
    let el = $('cloud');
    if (!el) { el = document.createElement('div'); el.id = 'cloud'; document.body.append(el) }
    el.innerHTML = `<div class="cb"><div class="ch"><svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="13" fill="#ff5a36"/><path fill="#fff" fill-rule="evenodd" d="M13 9h14.500a8.200 8.200 0 0 1 5.600 14.200A9.500 9.500 0 0 1 37 31v9l-4-3.600-4 3.600-4-3.600-4 3.600-4-3.600-4 3.600zM20 15.200a1.900 1.900 0 0 0 0 3.800h6a1.900 1.900 0 0 0 0-3.800zM20 26a1.900 1.900 0 0 0 0 3.800h8.500a1.900 1.900 0 0 0 0-3.800z"/></svg><b>Bonnie</b></div>
      <h1>${mode === 'in' ? 'Log in met je zaak' : mode === 'new' ? 'Start je zaak' : 'Wachtwoord vergeten'}</h1>
      <p class="cs">${mode === 'in' ? 'Dit doe je één keer per apparaat. Daarna log je in met je eigen code.' : mode === 'new' ? '30 dagen gratis proberen. Geen betaalgegevens nodig.' : 'Je krijgt een mail met een link om een nieuw wachtwoord te kiezen.'}</p>
      <form id="cf">${mode === 'new' ? '<label>Naam van je zaak<input id="c-zaak" required autocomplete="organization" placeholder="Café De Hoek"></label>' : ''}
      <label>E-mail<input id="c-mail" type="email" required autocomplete="email" placeholder="jij@jouwzaak.nl"></label>
      ${mode !== 'reset' ? `<label>Wachtwoord<input id="c-pw" type="password" required minlength="8" autocomplete="${mode === 'new' ? 'new-password' : 'current-password'}" placeholder="${mode === 'new' ? 'Minstens 8 tekens' : ''}"></label>` : ''}
      ${msg ? `<p class="cm ${err ? 'bad' : ''}" role="status">${esc(msg)}</p>` : ''}
      <button class="cp" type="submit">${mode === 'in' ? 'Inloggen' : mode === 'new' ? 'Zaak aanmaken' : 'Stuur de mail'}</button></form>
      <div class="cl">${mode === 'in' ? '<button data-cm="new">Nieuwe zaak starten</button><button data-cm="reset">Wachtwoord vergeten?</button>' : '<button data-cm="in">Ik heb al een account</button>'}</div></div>`;
    el.querySelectorAll('[data-cm]').forEach(b => b.onclick = () => { mode = b.dataset.cm; screen() });
    $('cf').onsubmit = submit;
    const f = el.querySelector('input'); if (f) f.focus();
  }
  // In de app bestaat er geen webadres om naar terug te gaan; dan kiest Supabase de standaard-site.
  const terug = app ? {} : { emailRedirectTo: location.origin + location.pathname };
  async function submit(e) {
    e.preventDefault();
    const mail = $('c-mail').value.trim(), pw = $('c-pw')?.value || '', btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      if (mode === 'in') {
        const { error } = await sb.auth.signInWithPassword({ email: mail, password: pw });
        if (error) throw new Error(/confirm/i.test(error.message) ? 'Bevestig eerst je e-mailadres via de link in je mail.' : 'E-mail of wachtwoord klopt niet.');
      } else if (mode === 'new') {
        const naam = $('c-zaak').value.trim();
        localStorage.setItem('bonnie-nieuwe-zaak', naam);
        const { data, error } = await sb.auth.signUp({ email: mail, password: pw, options: terug });
        if (error) throw new Error(/registered|exists/i.test(error.message) ? 'Dit e-mailadres heeft al een account. Log in.' : 'Aanmelden lukt niet: ' + error.message);
        if (!data.session) { mode = 'in'; return screen('Check je mail en klik op de link. ' + (app ? 'Kom daarna terug naar deze app en log in. Zie je na de link een foutpagina? Dat geeft niet.' : 'Daarna kun je inloggen.')) }
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(mail, app ? {} : { redirectTo: location.origin + location.pathname });
        if (error) throw new Error('Dat lukt nu niet. Probeer het zo nog eens.');
        mode = 'in'; return screen('Kijk in je mail voor de link.');
      }
    } catch (x) { screen(x.message, true); return }
    finally { btn.disabled = false }
  }

  /* ---------- Zaak zoeken of aanmaken ---------- */
  async function findZaak(user) {
    const { data: L, error } = await sb.from('leden').select('zaak_id, rol').eq('user_id', user.id).limit(1);
    if (error) throw error;
    let zid = L && L[0] && L[0].zaak_id;
    if (!zid) {
      const naam = localStorage.getItem('bonnie-nieuwe-zaak') || 'Mijn zaak';
      zid = crypto.randomUUID();
      const { error: e2 } = await sb.from('zaken').insert({ id: zid, naam, owner: user.id });
      if (e2) throw e2;
      localStorage.removeItem('bonnie-nieuwe-zaak');
      await sb.from('docs').upsert({ zaak_id: zid, col: 'settings', id: 'zaak', data: { name: naam, addr: '', pc: '', city: '', tel: '', mail: user.email || '', web: '', kvk: '', btw: '', iban: '', head: '', wifi: '', foot: 'Bedankt en tot ziens!', float: 15000 } });
    }
    const { data: Z, error: e3 } = await sb.from('zaken').select('*').eq('id', zid).single();
    if (e3) throw e3;
    return Z;
  }

  /* ---------- Opslag zoals claude.use('db') ---------- */
  function makeDb(zid) {
    const M = {}, subs = {};
    const emit = c => (subs[c] || []).forEach(cb => cb(snap(c)));
    const snap = c => ({ docs: Object.entries(M[c] || {}).map(([id, v]) => ({ id, data: () => v })), metadata: { fromCache: false } });
    const save = () => { try { localStorage.setItem(cacheKey(zid), JSON.stringify(M)) } catch {} };
    let loaded = false;
    const ready = (async () => {
      try {
        const rows = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await sb.from('docs').select('col,id,data').eq('zaak_id', zid).range(from, from + 999);
          if (error) throw error;
          rows.push(...data);
          if (data.length < 1000) break;
        }
        rows.forEach(r => { (M[r.col] = M[r.col] || {})[r.id] = r.data });
        save();
      } catch (e) {
        // Geen internet: werk verder met wat er de vorige keer was.
        try { Object.assign(M, JSON.parse(localStorage.getItem(cacheKey(zid)) || '{}')) } catch {}
      }
      loaded = true;
      Object.keys(subs).forEach(emit);
    })();
    sb.channel('docs-' + zid).on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'zaak_id=eq.' + zid }, p => {
      const r = p.eventType === 'DELETE' ? p.old : p.new;
      if (!r || !r.col) return;
      M[r.col] = M[r.col] || {};
      if (p.eventType === 'DELETE') delete M[r.col][r.id]; else M[r.col][r.id] = r.data;
      save(); if (loaded) emit(r.col);
    }).subscribe();
    return {
      ready,
      collection: c => ({ onSnapshot(cb) { (subs[c] = subs[c] || []).push(cb); if (loaded) cb(snap(c)); return () => {} } }),
      doc: p => {
        const i = p.indexOf('/'), col = p.slice(0, i), id = p.slice(i + 1);
        return {
          async set(v) {
            const { error } = await sb.from('docs').upsert({ zaak_id: zid, col, id, data: v });
            if (error) { if (error.code === 'P0001') { console.warn('Bonnie:', error.message); return } throw error }
            (M[col] = M[col] || {})[id] = v; save();
          },
          async delete() {
            const { error } = await sb.from('docs').delete().match({ zaak_id: zid, col, id });
            if (error) { if (error.code === 'P0001') { console.warn('Bonnie:', error.message); return } throw error }
            if (M[col]) delete M[col][id]; save();
          }
        };
      }
    };
  }

  /* ---------- Downloads ---------- */
  const downloads = {
    async save({ filename, data }) {
      if (app) {
        if (/\.html?$/.test(filename)) return app.print(data instanceof Blob ? await data.text() : data, filename.replace(/\.html?$/, ''));
        const d = await new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(data instanceof Blob ? data : new Blob([data])) });
        return app.save(filename, d.slice(d.indexOf(',') + 1));
      }
      const b = data instanceof Blob ? data : new Blob([data], { type: /\.csv$/.test(filename) ? 'text/csv;charset=utf-8' : /\.html?$/.test(filename) ? 'text/html' : 'application/octet-stream' });
      if (/\.html?$/.test(filename)) { const u = URL_.createObjectURL(b), w = window.open(u, '_blank'); if (w) { setTimeout(() => URL_.revokeObjectURL(u), 60000); return } }
      const u = URL_.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL_.revokeObjectURL(u), 10000);
    }
  };
  const URL_ = window.URL;

  /* ---------- Licentie ----------
     De stand (actief, gepauzeerd, geblokkeerd, einddatum) staat in zaken en verandert alleen vanuit de licentiemaker.
     Zonder internet geldt de laatst bekende stand. */
  let ververs = async () => {};
  function volgLicentie(zk) {
    const zet = z => {
      if (!z || z.id !== cloud.zaak.id) return;
      const anders = ['licentie_status', 'licentie_tot', 'proef_tot'].some(k => String(z[k] ?? '') !== String(cloud.zaak[k] ?? ''));
      cloud.zaak = z;
      try { localStorage.setItem(zk, JSON.stringify(z)) } catch {}
      if (anders) cloud.opZaak?.();
    };
    ververs = async () => { const { data } = await sb.from('zaken').select('*').eq('id', cloud.zaak.id).maybeSingle(); zet(data) };
    const stil = () => ververs().catch(() => {});
    sb.channel('zaak-' + cloud.zaak.id).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'zaken', filter: 'id=eq.' + cloud.zaak.id }, stil).subscribe();
    setInterval(stil, 5 * 60000);
    addEventListener('online', stil);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) stil() });
  }
  cloud.activeer = async code => {
    const { error } = await sb.rpc('licentie_activeren', { p_zaak: cloud.zaak.id, p_code: code });
    if (error) throw new Error(error.code === 'P0001' ? error.message : 'Activeren lukt nu niet. Controleer je internet en probeer het opnieuw.');
    await ververs();
  };

  /* ---------- Koppelen aan de kassa ---------- */
  let dbP = null;
  async function boot() {
    let { data: { session } } = await sb.auth.getSession();
    if (!session) {
      screen();
      session = await new Promise(res => { const { data } = sb.auth.onAuthStateChange((ev, s) => { if (s) { data.subscription.unsubscribe(); res(s) } }) });
    }
    cloud.user = session.user;
    const zk = 'bonnie-zaak-' + session.user.id;
    try { cloud.zaak = await findZaak(session.user); localStorage.setItem(zk, JSON.stringify(cloud.zaak)) }
    catch (e) {
      // Geen internet: gebruik de zaak van de vorige keer, dan blijft de kassa werken.
      try { cloud.zaak = JSON.parse(localStorage.getItem(zk) || 'null') } catch {}
      if (!cloud.zaak) { console.error(e); screen('Je zaak laden lukt niet. Controleer je internet en herlaad de pagina.', true); throw e }
    }
    const el = $('cloud'); if (el) el.remove();
    volgLicentie(zk);
    const db = makeDb(cloud.zaak.id); await db.ready; return db;
  }
  window.claude = { use: async n => n === 'db' ? (dbP = dbP || boot()) : n === 'downloads' ? downloads : null };

  // Kassa-, keuken- en barschermen gaan niet uit; een obertelefoon mag wel op slot.
  if (app) {
    const wakker = () => app.keepOn(!(localStorage.getItem('bonnie-rol') || '').includes('ober'));
    wakker(); addEventListener('click', () => setTimeout(wakker));
  }

  // De apps hebben alle bestanden al bij zich.
  if (!app && 'serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
