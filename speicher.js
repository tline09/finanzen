'use strict';
// Verbindung zum privaten Daten-Repo. In diesem öffentlichen Code stehen weder Zahlen noch Schlüssel.
// Der Schlüssel liegt nur auf dem Gerät, verschlüsselt mit dem Passwort (PBKDF2 und AES-GCM).
(() => {
  const LS = 'finanzen-zugang-v1', RUNDEN = 600000, SPERRE_NACH = 30 * 60 * 1000;
  const START = {jahr: '', bereich: '', p_gp: 2, p_s1: 2, p_ws: 0, p_hz: 2, p_sh: 4, p_fix: 50, p_var: 10, p_ht: 20, p_hf: 10, p_res: 25};
  const SAMMLUNGEN = {buchungen: 'eigene', ziele: 'ziele', aufwand: 'aufwand', ansicht: 'ansicht'};
  const $ = (id) => document.getElementById(id);
  let zugang = null, offen = false, erp = {}, eigenes = {}, P = {...START}, cache = new Map(), kette = Promise.resolve(), planUhr = 0, geplant = false;
  const calcs = {}, zeichner = [], hoerer = [];

  /* Verschlüsselung */
  const b64 = (u) => { let s = ''; new Uint8Array(u).forEach((b) => { s += String.fromCharCode(b); }); return btoa(s); };
  const bytes = (s) => Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0));
  async function schluesselAus(pw, salz) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({name: 'PBKDF2', hash: 'SHA-256', salt: salz, iterations: RUNDEN}, k, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
  }
  async function merke(z, pw) {
    const salz = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const c = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await schluesselAus(pw, salz), new TextEncoder().encode(JSON.stringify(z)));
    localStorage.setItem(LS, JSON.stringify({salz: b64(salz), iv: b64(iv), daten: b64(c)}));
  }
  async function oeffne(pw) {
    const g = JSON.parse(localStorage.getItem(LS));
    const t = await crypto.subtle.decrypt({name: 'AES-GCM', iv: bytes(g.iv)}, await schluesselAus(pw, bytes(g.salz)), bytes(g.daten));
    return JSON.parse(new TextDecoder().decode(t));
  }

  /* GitHub */
  class Fehler extends Error { constructor(code, text) { super(text); this.code = code; } }
  const TEXTE = {401: 'Der GitHub-Schlüssel ist ungültig oder abgelaufen.', 403: 'Der Schlüssel darf das nicht. Er braucht «Contents: Read and write» für das Daten-Repo.', 404: 'Daten-Repo oder Datei nicht gefunden. Prüf den Repo-Namen und ob der Schlüssel Zugriff darauf hat.'};
  async function gh(pfad, opt = {}, z = zugang) {
    let r;
    try { r = await fetch('https://api.github.com/repos/' + z.repo + pfad, {...opt, cache: 'no-store', headers: {Authorization: 'Bearer ' + z.token, Accept: 'application/vnd.github+json', ...(opt.body ? {'Content-Type': 'application/json'} : {})}}); }
    catch (e) { throw new Fehler(0, 'Keine Verbindung zu GitHub.'); }
    if (!r.ok) throw new Fehler(r.status, TEXTE[r.status] || 'GitHub antwortet mit Fehler ' + r.status + '.');
    return r.json();
  }
  async function lies(datei) {
    const r = await gh('/contents/' + datei);
    return {sha: r.sha, inhalt: JSON.parse(new TextDecoder().decode(bytes(r.content)))};
  }
  const liesEigenes = async () => { try { return await lies('eigenes.json'); } catch (e) { if (e.code === 404) return {sha: undefined, inhalt: {}}; throw e; } };
  // Jede Änderung wird auf den neusten Stand angewendet, damit sich Handy und Computer nicht überschreiben.
  function aendere(fn) {
    const lauf = kette.then(async () => {
      for (let i = 0; ; i++) {
        const {sha, inhalt} = await liesEigenes(); fn(inhalt);
        try {
          await gh('/contents/eigenes.json', {method: 'PUT', body: JSON.stringify({message: 'Eintrag im Dashboard gespeichert', content: b64(new TextEncoder().encode(JSON.stringify(inhalt, null, 1) + '\n')), sha})});
          eigenes = inhalt; los(); return;
        } catch (e) { if (![409, 422].includes(e.code) || i >= 4) throw e; await new Promise((ok) => setTimeout(ok, 300 * (i + 1))); }
      }
    });
    kette = lauf.catch(() => {}); return lauf;
  }
  const setze = (name, id, zeile) => aendere((d) => { d[name] = {...(d[name] || {})}; if (zeile) d[name][id] = zeile; else delete d[name][id]; });

  /* Rechnen und Zeichnen */
  function quelle(id) {
    if (!offen) return {status: 'loading', data: []};
    if (['bank', 'rechnungen', 'offerten', 'preise'].includes(id)) return {status: 'ok', data: erp[id] || []};
    const s = Object.keys(SAMMLUNGEN).find((k) => SAMMLUNGEN[k] === id);
    return {status: 'ok', data: Object.entries(eigenes[s] || {}).map(([k, v]) => ({...v, id: k}))};
  }
  function data(id) {
    if (cache.has(id)) return cache.get(id);
    let g;
    if (!calcs[id]) g = quelle(id);
    else { const e = calcs[id].inputs.map(data); try { g = e.some((x) => x.status !== 'ok') ? {status: 'loading', data: null} : {status: 'ok', data: calcs[id].fn(...e.map((x) => x.data))}; } catch (err) { console.error(id, err); g = {status: 'error', data: null}; } }
    cache.set(id, g); return g;
  }
  function zeichne() {
    geplant = false; cache = new Map();
    hoerer.forEach((f) => f());
    zeichner.forEach(([n, f]) => document.querySelectorAll('[data-draw="' + n + '"]').forEach((el) => { if (!el.closest('[hidden]')) f(el); }));
  }
  function los() { if (!geplant) { geplant = true; requestAnimationFrame(zeichne); } }
  window.dash = {data, calc: (id, o) => { calcs[id] = o; }, draw: (n, f) => { zeichner.push([n, f]); los(); }, onData: (f) => { hoerer.push(f); los(); }, params: () => P, konfig: () => ({zielsatz: 0, ...(erp.konfig || {})}),
    setParams: (o) => { P = {...P, ...o}; los(); if (Object.keys(o).some((k) => k.startsWith('p_'))) { clearTimeout(planUhr); planUhr = setTimeout(() => setze('plan', 'aktuell', Object.fromEntries(Object.entries(P).filter(([k]) => k.startsWith('p_')))).catch(() => { document.querySelectorAll('#unsaved').forEach((e) => { e.hidden = false; }); }), 2500); } }};
  const db = {
    collection: (p) => ({add: (z) => setze(p.split('/').pop(), 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), z)}),
    doc: (p) => { const t = p.split('/'), id = t.pop(), s = t.pop(); return {set: (z) => setze(s, id, z), delete: () => setze(s, id, null)}; }};
  const downloads = {save: async ({filename, data: d}) => { const u = URL.createObjectURL(new Blob([d], {type: 'text/csv;charset=utf-8'})), a = document.createElement('a'); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); }};
  window.claude = {use: async (n) => ({db, downloads, user: {id: async () => 'ich'}})[n] || null};

  /* Anmelden */
  async function lade() {
    const [a, b] = await Promise.all([lies('erp.json'), liesEigenes()]);
    erp = a.inhalt; eigenes = b.inhalt;
    const plan = (eigenes.plan || {}).aktuell || {};
    Object.keys(START).filter((k) => k.startsWith('p_') && Number.isFinite(plan[k])).forEach((k) => { P[k] = plan[k]; });
    const [j, m, t] = String(erp.stand || '').slice(0, 10).split('-'); $('stand').textContent = t ? `${+t}.${+m}.${j}` : 'unbekannt';
    offen = true; $('tor').hidden = true; $('dash-root').hidden = false; los();
  }
  function zeigTor() { const da = !!localStorage.getItem(LS); $('tor-auf').hidden = !da; $('tor-neu').hidden = da; const f = $(da ? 'pw' : 'schluessel'); f.focus(); }
  const formular = (id, meldung, fn) => $(id).addEventListener('submit', async (ev) => {
    ev.preventDefault(); const k = ev.target.querySelector('[type=submit]'); k.disabled = true; $(meldung).textContent = '';
    try { await fn(); ev.target.querySelectorAll('[type=password]').forEach((e) => { e.value = ''; }); } catch (e) { zugang = null; $(meldung).textContent = e.message || 'Das hat nicht geklappt.'; }
    k.disabled = false;
  });
  formular('form-neu', 'meldung-neu', async () => {
    const z = {repo: $('repo').value.trim(), token: $('schluessel').value.trim()}, pw = $('pw-neu').value;
    if (!/^[\w.-]+\/[\w.-]+$/.test(z.repo)) throw new Error('Schreib das Repo als name/repo.');
    if (pw.length < 10) throw new Error('Das Passwort braucht mindestens 10 Zeichen.');
    if (pw !== $('pw-neu2').value) throw new Error('Die beiden Passwörter sind nicht gleich.');
    const info = await gh('', {}, z);
    if (info.private !== true) throw new Error('Dieses Repo ist öffentlich. Stell es auf GitHub zuerst auf privat.');
    zugang = z; await lade(); await merke(z, pw);
  });
  formular('form-auf', 'meldung-auf', async () => { let z; try { z = await oeffne($('pw').value); } catch (e) { throw new Error('Das Passwort stimmt nicht.'); } zugang = z; await lade(); });
  $('vergessen').addEventListener('click', () => { localStorage.removeItem(LS); zeigTor(); });
  const sperre = () => { Promise.race([kette, new Promise((ok) => setTimeout(ok, 5000))]).then(() => location.reload()); };
  document.querySelectorAll('#sperren').forEach((b) => b.addEventListener('click', sperre));
  document.querySelectorAll('#neu-laden').forEach((b) => b.addEventListener('click', async () => { b.disabled = true; try { await kette; await lade(); } catch (e) { alertZeile(e.message); } b.disabled = false; }));
  const alertZeile = (t) => { $('stand').textContent = t; };
  let zuletzt = Date.now(); ['pointerdown', 'keydown'].forEach((e) => addEventListener(e, () => { if (offen && Date.now() - zuletzt > SPERRE_NACH) return sperre(); zuletzt = Date.now(); }, true));
  setInterval(() => { if (offen && Date.now() - zuletzt > SPERRE_NACH) sperre(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && offen && Date.now() - zuletzt > SPERRE_NACH) sperre(); });
  addEventListener('resize', los);
  new MutationObserver((l) => { if (l.some((m) => (m.oldValue === null) === m.target.hasAttribute('hidden'))) los(); }).observe($('dash-root'), {subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['hidden']});
  zeigTor();
})();
