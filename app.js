'use strict';
{

const AHV = 2500, MWST = 100000;
const MON = ['Jan','Feb','Mär','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez'];
const chf = (v) => { const n = Number(v) || 0; return (n < 0 ? '-' : '') + d3.format(Number.isInteger(n) ? ',.0f' : ',.2f')(Math.abs(n)).replace(/,/g, '’'); };
const chf2 = (v) => { const n = Number(v) || 0; return (n < 0 ? '-' : '') + d3.format(',.2f')(Math.abs(n)).replace(/,/g, '’'); };
const dat = (s) => { const p = String(s).slice(0, 10).split('-'); return p.length === 3 ? `${+p[2]}.${+p[1]}.${p[0]}` : '—'; };
const mon = (s) => `${MON[+s.slice(5, 7) - 1]} ${s.slice(2, 4)}`;
const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

dash.calc('buchungen', {inputs: ['bank', 'eigene'], title: 'Alle Buchungen', description: 'Bankbuchungen und eigene Einträge zusammen. Ein Datum in der Zukunft gilt als geplant.', fn: (bank, eigene) => {
  const own = eigene.map((r) => ({id: r.id, datum: r.datum, text: r.text, art: r.art, kategorie: r.kategorie, bereich: r.bereich === 'Teams-Schulung' ? 'Teams-Schulung und Workshop' : r.bereich, betrag: (r.art === 'Ausgabe' || r.art === 'Privatbezug' ? -1 : 1) * Math.abs(Number(r.betrag)), rechnung: r.rechnung || '', eigen: 'ja'}));
  const d = new Date(), jetzt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return [...bank.map((r) => ({...r, betrag: Number(r.betrag), rechnung: '', eigen: ''})), ...own].map((r) => ({...r, status: r.datum > jetzt ? 'geplant' : 'gebucht'})).sort((a, b) => a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0);
}});
dash.calc('offene', {inputs: ['rechnungen', 'buchungen'], title: 'Offene Rechnungen', description: 'Gesendete Rechnungen, die noch nicht als bezahlt gebucht sind. Tage bis zur Fälligkeit.', fn: (rechnungen, buchungen) => {
  const d = new Date(), jetzt = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const bezahlt = new Set((buchungen || []).map((b) => b.rechnung).filter(Boolean));
  return rechnungen.filter((r) => r.status === 'Gesendet' && !bezahlt.has(r.nummer)).map((r) => ({...r, betrag: Number(r.betrag), tage: Math.round((Date.parse(r.faellig) - jetzt) / 864e5)}));
}});
dash.calc('konto', {inputs: ['buchungen', 'offene'], title: 'Kontostand', description: 'Summe aller Buchungen bis heute, dazu die offenen Rechnungen.', fn: (buchungen, offene) => {
  const saldo = (buchungen || []).filter((r) => r.status === 'gebucht').reduce((s, r) => s + r.betrag, 0), offen = (offene || []).reduce((s, r) => s + r.betrag, 0);
  return [{saldo: Math.round(saldo * 100) / 100, offen}];
}});
dash.calc('kennzahlen', {inputs: ['buchungen'], title: 'Kennzahlen', description: 'Einnahmen, Ausgaben, Ergebnis und Rücklage gemäss Filter, nur bezahlte Beträge.', fn: (buchungen) => {
  const p = dash.params(), ok = (r) => (!p.jahr || r.datum.startsWith(p.jahr)) && (!p.bereich || r.bereich === p.bereich);
  const b = (buchungen || []).filter((r) => r.status === 'gebucht' && ok(r)), sum = (rows) => Math.round(rows.reduce((s, r) => s + r.betrag, 0) * 100) / 100;
  const einnahmen = sum(b.filter((r) => r.art === 'Einnahme')), ausgaben = Math.abs(sum(b.filter((r) => r.art === 'Ausgabe')));
  const privat = sum(b.filter((r) => r.art.startsWith('Privat')));
  const ergebnis = Math.round((einnahmen - ausgaben) * 100) / 100;
  return [{einnahmen, ausgaben, ergebnis, privat, ruecklage: Math.round(Math.max(0, ergebnis) * Number(p.p_res) / 100)}];
}});
dash.calc('monate', {inputs: ['buchungen'], title: 'Monate', description: 'Einnahmen, Ausgaben und Privates pro Monat gemäss Filter.', fn: (buchungen) => {
  const p = dash.params(), alle = (buchungen || []).filter((r) => r.status === 'gebucht');
  if (!alle.length) return [];
  const d = new Date(), jetzt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const ms = alle.map((r) => r.datum.slice(0, 7)).concat(jetzt).sort();
  let [y, m] = ms[0].split('-').map(Number); const out = [], ende = ms[ms.length - 1];
  for (let i = 0; i < 600; i++) {
    const k = `${y}-${String(m).padStart(2, '0')}`; if (k > ende) break;
    if (!p.jahr || k.startsWith(p.jahr)) {
      const b = alle.filter((r) => r.datum.startsWith(k) && (!p.bereich || r.bereich === p.bereich)), s = (f) => b.filter(f).reduce((t, r) => t + r.betrag, 0);
      out.push({monat: k, einnahmen: s((r) => r.art === 'Einnahme'), ausgaben: -s((r) => r.art === 'Ausgabe'), privat: s((r) => r.art.startsWith('Privat'))});
    }
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}});
dash.calc('verlauf', {inputs: ['buchungen', 'offene', 'ziele'], title: 'Kontoverlauf und Prognose', description: 'Stand nach jeder Buchung, dann 90 Tage voraus mit offenen Rechnungen, geplanten Buchungen und den Fixkosten aus dem Jahresziel am Monatsersten.', fn: (buchungen, offene, ziele) => {
  const iso = (t) => new Date(t).toISOString().slice(0, 10), d = new Date(), t0 = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()), jetzt = iso(t0), ende = iso(t0 + 90 * 864e5);
  const alle = [...(buchungen || [])].reverse(), b = alle.filter((r) => r.status === 'gebucht');
  if (!alle.length) return [];
  let s = 0; const out = [], neu = (datum, text, betrag, art) => { s = Math.round((s + betrag) * 100) / 100; out.push({datum, saldo: s, text, art}); };
  for (const r of b) neu(r.datum, r.text, r.betrag, 'ist');
  if (!out.length || out[out.length - 1].datum < jetzt) neu(jetzt, 'Heute', 0, 'ist');
  const kommt = [...alle.filter((r) => r.status === 'geplant'), ...(offene || []).map((r) => ({datum: r.faellig < jetzt ? jetzt : r.faellig, text: r.text, betrag: r.betrag}))];
  for (let i = 1; i <= 4; i++) { const m = iso(Date.UTC(d.getFullYear(), d.getMonth() + i, 1)), z = ziele.find((q) => q.id === m.slice(0, 4)); if (z && Number(z.fix)) kommt.push({datum: m, text: 'Fixkosten', betrag: -Number(z.fix)}); }
  for (const r of kommt.filter((q) => q.datum <= ende).sort((x, y) => x.datum < y.datum ? -1 : 1)) neu(r.datum, r.text, r.betrag, 'erwartet');
  if (out[out.length - 1].datum < ende) neu(ende, 'In 90 Tagen', 0, 'erwartet');
  return out;
}});
dash.calc('prognose', {inputs: ['verlauf'], title: 'Prognose 90 Tage', description: 'Letzter und tiefster Stand der nächsten 90 Tage.', fn: (verlauf) => {
  const v = verlauf || []; if (!v.length) return [];
  const i = v.map((r) => r.art).lastIndexOf('ist'), w = v.slice(i);
  return [{in90: w[w.length - 1].saldo, tief: Math.min(...w.map((r) => r.saldo))}];
}});
dash.calc('bereiche', {inputs: ['buchungen', 'offene', 'offerten'], title: 'Umsatz nach Bereich', description: 'Bezahlt, offen und offeriert pro Bereich, gemäss Jahr.', fn: (buchungen, offene, offerten) => {
  const p = dash.params(), j = (r) => !p.jahr || r.datum.startsWith(p.jahr), sum = (rows) => rows.reduce((s, r) => s + Number(r.betrag), 0);
  return ['Teams-Schulung und Workshop', 'Fotografie'].map((b) => ({bereich: b,
    bezahlt: sum((buchungen || []).filter((r) => r.status === 'gebucht' && j(r) && r.bereich === b && r.art === 'Einnahme')),
    offen: sum((offene || []).filter((r) => j(r) && r.bereich === b)),
    offeriert: sum(offerten.filter((r) => j(r) && r.bereich === b && ['Entwurf', 'Versendet', 'Angenommen'].includes(r.status)))}));
}});
dash.calc('kategorien', {inputs: ['buchungen'], title: 'Ausgaben nach Kategorie', description: 'Summe der Ausgaben pro Kategorie gemäss Filter.', fn: (buchungen) => {
  const p = dash.params(), m = new Map();
  for (const r of buchungen || []) if (r.status === 'gebucht' && r.art === 'Ausgabe' && (!p.jahr || r.datum.startsWith(p.jahr)) && (!p.bereich || r.bereich === p.bereich)) m.set(r.kategorie, (m.get(r.kategorie) || 0) - r.betrag);
  return [...m].map(([kategorie, betrag]) => ({kategorie, betrag: Math.round(betrag * 100) / 100})).sort((a, b) => b.betrag - a.betrag);
}});
dash.calc('plan', {inputs: ['preise'], title: 'Jahresplan', description: 'Mengen aus den Reglern mal deine Preise.', fn: (preise) => {
  const p = dash.params(), x = (id) => Number((preise.find((r) => r.id === id) || {preis: 0}).preis);
  const teams = p.p_gp * x('GP') + p.p_s1 * x('S1') + (p.p_ws || 0) * x('W1'), foto = p.p_hz * x('FH2') + p.p_sh * x('FS2');
  const umsatz = teams + foto, fix = p.p_fix * 12, variabel = Math.round(umsatz * p.p_var / 100), gewinn = umsatz - fix - variabel, reserve = Math.round(Math.max(0, gewinn) * p.p_res / 100);
  const stunden = (p.p_gp + p.p_s1 + (p.p_ws || 0)) * p.p_ht + (p.p_hz + p.p_sh) * p.p_hf;
  return [{teams, foto, umsatz, fix, variabel, gewinn, reserve, bleibt: gewinn - reserve, stunden, satz: stunden ? Math.round(gewinn / stunden) : 0}];
}});
dash.calc('schwelle', {inputs: ['preise'], title: 'Gewinnschwelle', description: 'Fixkosten im Jahr geteilt durch das, was pro Auftrag nach variablen Kosten bleibt, aufgerundet.', fn: (preise) => {
  const p = dash.params();
  return preise.map((r) => { const beitrag = Math.round(Number(r.preis) * (100 - p.p_var)) / 100; return {id: r.id, name: r.name, preis: Number(r.preis), beitrag, anzahl: Math.ceil(p.p_fix * 12 / beitrag)}; });
}});
dash.calc('auftraege', {inputs: ['rechnungen', 'buchungen', 'aufwand'], title: 'Stundenlohn pro Auftrag', description: 'Betrag minus direkte Kosten, geteilt durch die erfassten Stunden.', fn: (rechnungen, buchungen, aufwand) => {
  const frei = (buchungen || []).filter((r) => r.art === 'Einnahme' && r.status === 'gebucht' && !r.rechnung).map((r) => ({id: r.id, text: r.text, bereich: r.bereich, betrag: r.betrag}));
  return [...rechnungen.map((r) => ({id: r.nummer, text: r.text, bereich: r.bereich, betrag: Number(r.betrag)})), ...frei].map((r) => {
    const a = aufwand.find((q) => q.auftrag === r.id), stunden = a ? Number(a.stunden) : null, kosten = a ? Number(a.kosten) : null;
    return {...r, kosten, stunden, satz: stunden ? Math.round((r.betrag - kosten) / stunden * 100) / 100 : null};
  });
}});
dash.calc('zielvergleich', {inputs: ['ziele', 'buchungen'], title: 'Jahresziel', description: 'Bezahlte Beträge im Zieljahr neben dem gespeicherten Plan.', fn: (ziele, buchungen) => {
  const p = dash.params(), jetzt = String(new Date().getFullYear()), zs = [...ziele].sort((a, b) => a.id < b.id ? -1 : 1);
  const z = p.jahr ? zs.find((q) => q.id === p.jahr) : zs.find((q) => q.id >= jetzt) || zs[zs.length - 1];
  if (!z) return [];
  const sum = (art) => Math.abs((buchungen || []).filter((r) => r.status === 'gebucht' && r.art === art && r.datum.startsWith(z.id)).reduce((s, r) => s + r.betrag, 0));
  const u = sum('Einnahme'), k = sum('Ausgabe');
  return [['Umsatz', u, z.umsatz], ['Kosten', k, z.kosten], ['Gewinn', u - k, z.umsatz - z.kosten]].map(([posten, ist, ziel]) => ({posten, jahr: z.id, ist: Math.round(ist * 100) / 100, ziel: Number(ziel)}));
}});
dash.calc('abschluss', {inputs: ['buchungen', 'rechnungen'], title: 'Jahresabschluss', description: 'Einnahmen, Ausgaben, Privates und Vermögen eines Jahres, nach Zahlungseingang.', fn: (buchungen, rechnungen) => {
  const p = dash.params(), jahr = p.jahr || String(new Date().getFullYear()), ende = jahr + '-12-31', alle = (buchungen || []).filter((r) => r.status === 'gebucht'), b = alle.filter((r) => r.datum.startsWith(jahr));
  const sum = (rows) => Math.round(rows.reduce((s, r) => s + r.betrag, 0) * 100) / 100, art = (a) => b.filter((r) => r.art === a), out = [], z = (position, betrag, typ = '') => out.push({position, betrag, typ});
  const d = new Date(), jetzt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, prov = jetzt <= ende ? ' (provisorisch)' : '';
  z('Erfolg', null, 'kopf');
  for (const k of ['Teams-Schulung und Workshop', 'Fotografie', 'Allgemein']) { const v = sum(art('Einnahme').filter((r) => r.bereich === k)); if (v || k !== 'Allgemein') z('Einnahmen ' + k, v); }
  for (const k of [...new Set(art('Ausgabe').map((r) => r.kategorie))].sort()) z('Ausgaben ' + k, sum(art('Ausgabe').filter((r) => r.kategorie === k)));
  const gewinn = sum([...art('Einnahme'), ...art('Ausgabe')]); z(gewinn < 0 ? 'Verlust' : 'Gewinn', gewinn, 'tot');
  z('Konto', null, 'kopf'); z('Stand am 1. Januar ' + jahr, sum(alle.filter((r) => r.datum < jahr + '-01-01'))); z('Gewinn oder Verlust', gewinn); z('Privateinlagen', sum(art('Privateinlage'))); z('Privatbezüge', sum(art('Privatbezug')));
  z('Stand am 31. Dezember ' + jahr + prov, sum(alle.filter((r) => r.datum <= ende)), 'tot');
  z('Zusätzlich', null, 'kopf');
  z('Offene Rechnungen am 31. Dezember ' + jahr + prov, rechnungen.filter((r) => r.status === 'Gesendet' && r.datum <= ende && !alle.some((q) => q.rechnung === r.nummer && q.datum <= ende)).reduce((s, r) => s + Number(r.betrag), 0));
  return out;
}});

const zahl = (name, id, field) => dash.draw(name, (el) => { const g = dash.data(id); el.textContent = g.status === 'ok' && g.data && g.data[0] ? chf(g.data[0][field]) : '—'; });
['saldo', 'offen'].forEach((f) => zahl(f, 'konto', f));
['in90', 'tief'].forEach((f) => zahl(f, 'prognose', f));
['einnahmen', 'ausgaben', 'ergebnis', 'privat', 'ruecklage'].forEach((f) => zahl(f, 'kennzahlen', f));
[['pl_teams','teams'],['pl_foto','foto'],['pl_fix','fix'],['pl_res','reserve'],['pl_bleibt','bleibt'],['pl_gewinn','gewinn'],['pl_umsatz','umsatz'],['pl_var','variabel'],['pl_std','stunden'],['pl_satz','satz']].forEach(([n, f]) => zahl(n, 'plan', f));
['p_gp', 'p_s1', 'p_ws', 'p_hz', 'p_sh', 'p_fix', 'p_var', 'p_ht', 'p_hf', 'p_res'].forEach((n) => dash.draw(n, (el) => { const v = dash.params()[n]; el.textContent = v == null ? '—' : chf(v); }));
const balken = (name, field, max) => dash.draw(name, (el) => { const g = dash.data('plan'); const b = document.createElement('b'); b.style.width = g.status === 'ok' ? Math.max(0, Math.min(100, g.data[0][field] / max * 100)) + '%' : '0'; el.replaceChildren(b); });
balken('bar_ahv', 'gewinn', AHV); balken('bar_mwst', 'umsatz', MWST);

const zeig = (id, an) => document.querySelectorAll('#' + id).forEach((e) => { e.hidden = !an; });
dash.onData(() => {
  const k = dash.data('konto'), pl = dash.data('plan'), p = dash.params();
  const zi = dash.data('ziele'), zv = dash.data('zielvergleich'); if (zi.status === 'ok') zeig('ohne-fix', !zi.data.length); if (zv.status === 'ok') zeig('ziel-leer', !zv.data.length);
  zeig('ab-prov', heute() <= (p.jahr || heute().slice(0, 4)) + '-12-31');
  if (k.status === 'ok') { const o = k.data[0].offen > 0; zeig('lead-offen', o); zeig('lead-ohne', !o); }
  if (pl.status === 'ok') { const r = pl.data[0]; zeig('ahv-drunter', r.gewinn <= AHV); zeig('ahv-drueber', r.gewinn > AHV); zeig('mwst-drunter', r.umsatz < MWST); zeig('mwst-drueber', r.umsatz >= MWST); }
  document.querySelectorAll('[data-p]').forEach((i) => { if (document.activeElement !== i && p[i.dataset.p] != null) i.value = p[i.dataset.p]; });
  document.querySelectorAll('#f-ber').forEach((s) => { s.value = p.bereich || ''; });
});
document.querySelectorAll('[data-p]').forEach((i) => i.addEventListener('input', () => dash.setParams({[i.dataset.p]: Number(i.value)})));
document.querySelectorAll('#f-ber').forEach((s) => s.addEventListener('change', () => dash.setParams({bereich: s.value})));
dash.draw('jahr', (sel) => {
  const g = dash.data('buchungen'), js = [...new Set((g.status === 'ok' ? g.data : []).map((r) => r.datum.slice(0, 4)))].sort().reverse();
  sel.replaceChildren(new Option('Alle Jahre', ''), ...js.map((j) => new Option(j, j)));
  sel.value = dash.params().jahr || ''; sel.onchange = () => dash.setParams({jahr: sel.value});
});

/* Speichern */
async function mitDb(fn) {
  let ok = true;
  try { const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]); await fn(db, `data/users/${await user.id()}/finanzen`); } catch (e) { ok = false; }
  zeig('unsaved', !ok); return ok;
}
document.querySelectorAll('#n-datum').forEach((e) => { e.value = heute(); });
document.querySelectorAll('#fx-form').forEach((f) => f.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const v = (id) => { const e = document.querySelector('#' + id); return e ? e.value : ''; };
  const row = {art: v('n-art'), datum: v('n-datum'), betrag: Number(v('n-betrag')), bereich: v('n-bereich'), kategorie: v('n-art').startsWith('Privat') ? v('n-art') : v('n-kat'), text: v('n-text').trim()};
  if (!row.datum || !(row.betrag > 0) || !row.text) return;
  const btn = f.querySelector('button'); if (btn) btn.disabled = true;
  const ok = await mitDb((db, path) => db.collection(path + '/buchungen').add(row));
  if (btn) btn.disabled = false;
  if (ok) document.querySelectorAll('#n-betrag,#n-text').forEach((e) => { e.value = ''; });
}));

const wert = (id) => { const e = document.querySelector('#' + id); return e ? e.value : ''; };
document.querySelectorAll('#fx-aufwand').forEach((f) => f.addEventListener('submit', async (ev) => {
  ev.preventDefault(); const auftrag = wert('a-id'), stunden = Number(wert('a-std')), kosten = Number(wert('a-kost'));
  if (!auftrag || !(stunden > 0) || !(kosten >= 0)) return;
  const ok = await mitDb((db, path) => db.doc(`${path}/aufwand/${auftrag.replace(/[^A-Za-z0-9_-]/g, '-')}`).set({auftrag, stunden, kosten}));
  if (ok) document.querySelectorAll('#a-std').forEach((e) => { e.value = ''; });
}));
document.querySelectorAll('#fx-ziel').forEach((f) => f.addEventListener('submit', (ev) => {
  ev.preventDefault(); const g = dash.data('plan'), jahr = wert('z-jahr'); if (g.status !== 'ok' || !jahr) return;
  const r = g.data[0]; mitDb((db, path) => db.doc(`${path}/ziele/${jahr}`).set({umsatz: r.umsatz, kosten: r.fix + r.variabel, fix: r.fix / 12}));
}));

/* Ansicht */
const KARTEN = {"kontostand": 4, "verlauf-karte": 8, "kpis": 12, "monate-karte": 7, "bereiche-karte": 5, "offen-karte": 7, "erfassen": 5, "stundenlohn": 7, "ziel": 5, "planer": 12, "abschluss": 5, "buchungen-karte": 7};
const GRUND = {'weiss': '#ffffff', 'hellgrau': '#eceded', 'grau': '#c9cbcd', 'dunkelgrau': '#4a4d50', 'anthrazit': '#26282b', 'schwarz': '#0c0c0d', 'sand': '#efe6d8', 'salbei': '#dbe5da', 'himmel': '#dbe7f3', 'nacht': '#14203a'};
const WAHL = {hero: ['dunkel', 'grau', 'farbe', 'verlauf', 'hell'], karten: ['rahmen', 'schatten', 'flach'], ausgaben: ['neutral', 'grau', 'rot', 'blau'], schrift: ['system', 'ubuntu', 'serif', 'mono'], groesse: ['klein', 'normal', 'gross'], dichte: ['kompakt', 'normal', 'luftig'], ecken: ['eckig', 'normal', 'rund']};
const KLASSE = {hero: 'h-', karten: 'k-', ausgaben: 'a-', schrift: 's-', dichte: 'd-', ecken: 'e-'};
const DESIGN = {farbe: '#f07d1a', grund: 'auto', hero: 'dunkel', karten: 'rahmen', ausgaben: 'neutral', schrift: 'system', groesse: 'normal', dichte: 'normal', ecken: 'normal'};
const THEMEN = {collab: {farbe: '#f07d1a', grund: 'weiss', hero: 'dunkel', schrift: 'ubuntu'}, ruhig: {farbe: '#5f7486', grund: 'hellgrau', hero: 'grau', karten: 'schatten', ausgaben: 'grau'}, dunkel: {farbe: '#f07d1a', grund: 'anthrazit', hero: 'farbe', karten: 'flach'}, natur: {farbe: '#2f9e6b', grund: 'salbei', hero: 'verlauf', karten: 'flach', ausgaben: 'grau', ecken: 'rund'}, nacht: {farbe: '#5aa2f5', grund: 'nacht', hero: 'verlauf', ecken: 'rund'}, heiss: {farbe: '#e2521d', grund: 'heiss', hero: 'dunkel', karten: 'schatten', ecken: 'rund'}};
const HEX = /^#[0-9a-f]{6}$/i;
const helligkeit = (hex) => { const n = parseInt(hex.slice(1), 16), l = (c) => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; return .2126 * l(n >> 16) + .7152 * l(n >> 8 & 255) + .0722 * l(n & 255); };
const STANDARD = () => ({...DESIGN, reihe: Object.keys(KARTEN), weg: [], breite: {...KARTEN}});
const VORLAGEN = {alles: Object.keys(KARTEN), ueberblick: ['kontostand', 'verlauf-karte', 'kpis', 'monate-karte', 'bereiche-karte'], buchhaltung: ['kontostand', 'verlauf-karte', 'offen-karte', 'erfassen', 'abschluss', 'buchungen-karte'], planung: ['kontostand', 'verlauf-karte', 'stundenlohn', 'ziel', 'planer']};
let A = STANDARD(), offenSp = 0, uhr = 0;
const alleEl = (s, f) => document.querySelectorAll(s).forEach(f);
const pruefe = (r) => { const s = STANDARD(), ids = Object.keys(KARTEN), aus = (v, l, d) => l.includes(v) ? v : d;
  const reihe = [...new Set((Array.isArray(r.reihe) ? r.reihe : []).filter((k) => ids.includes(k)))];
  return {farbe: HEX.test(r.farbe) ? r.farbe : s.farbe, grund: r.grund === 'auto' || r.grund === 'heiss' || GRUND[r.grund] || HEX.test(r.grund) ? r.grund : s.grund, ...Object.fromEntries(Object.entries(WAHL).map(([k, l]) => [k, aus(r[k], l, s[k])])),
    reihe: [...reihe, ...ids.filter((k) => !reihe.includes(k))], weg: (Array.isArray(r.weg) ? r.weg : []).filter((k) => ids.includes(k)), breite: Object.fromEntries(ids.map((k) => [k, [4, 5, 6, 7, 8, 12].includes(Number((r.breite || {})[k])) ? Number(r.breite[k]) : s.breite[k]]))}; };
function zeigAnsicht() {
  const ton = A.grund === 'heiss' ? '#ffb03c' : GRUND[A.grund] || (HEX.test(A.grund) ? A.grund : null), hell = ton && helligkeit(ton) > .19;
  alleEl('.fx', (e) => {
    e.style.setProperty('--o', A.farbe); e.style.setProperty('--ot', helligkeit(A.farbe) > .19 ? '#161412' : '#ffffff');
    e.style.setProperty('--grund', A.grund === 'heiss' ? 'linear-gradient(150deg,#ffc857 0%,#ff9a3c 45%,#ff6a3d 100%)' : ton || 'transparent');
    e.classList.toggle('t-hell', !!ton && hell); e.classList.toggle('t-dunkel', !!ton && !hell);
    Object.entries(KLASSE).forEach(([k, p]) => WAHL[k].forEach((v) => e.classList.toggle(p + v, A[k] === v)));
  });
  document.body.style.backgroundColor = ton || ''; document.documentElement.style.fontSize = {klein: '90%', normal: '', gross: '115%'}[A.groesse];
  alleEl('[data-grund]', (b) => b.setAttribute('aria-pressed', String(b.dataset.grund === A.grund))); alleEl('#an-grund', (i) => { if (ton) i.value = ton; });
  A.reihe.forEach((k, i) => {
    alleEl('#' + k, (e) => { e.style.order = i; e.style.setProperty('--w', A.breite[k]); e.hidden = A.weg.includes(k); });
    alleEl(`[data-k="${k}"]`, (z) => { z.style.order = i; z.querySelectorAll('[data-sicht]').forEach((c) => { c.checked = !A.weg.includes(k); }); z.querySelectorAll('[data-breite]').forEach((s) => { s.value = String(A.breite[k]); }); z.querySelectorAll('[data-hoch]').forEach((b) => { b.disabled = i === 0; }); z.querySelectorAll('[data-runter]').forEach((b) => { b.disabled = i === A.reihe.length - 1; }); });
  });
  alleEl('[data-farbe]', (b) => b.setAttribute('aria-pressed', String(b.dataset.farbe === A.farbe)));
  alleEl('#an-farbe', (i) => { i.value = A.farbe; }); alleEl('[data-an]', (s) => { s.value = A[s.dataset.an]; });
}
function aendere(neu) {
  A = pruefe({...A, ...neu}); zeigAnsicht(); clearTimeout(uhr); const nr = ++offenSp;
  uhr = setTimeout(async () => { await mitDb((db, path) => db.doc(path + '/ansicht/aktuell').set(A)); if (nr === offenSp) offenSp = 0; }, 500);
}
dash.onData(() => { const g = dash.data('ansicht'); if (g.status === 'ok' && !offenSp) { A = g.data[0] ? pruefe(g.data[0]) : A; zeigAnsicht(); } });
alleEl('#an-auf', (b) => b.addEventListener('click', () => { const auf = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(auf)); zeig('ansicht', auf); }));
alleEl('#an-zu', (b) => b.addEventListener('click', () => { zeig('ansicht', false); alleEl('#an-auf', (e) => { e.setAttribute('aria-expanded', 'false'); e.focus(); }); }));
alleEl('[data-farbe]', (b) => b.addEventListener('click', () => aendere({farbe: b.dataset.farbe})));
alleEl('#an-farbe', (i) => i.addEventListener('input', () => aendere({farbe: i.value})));
alleEl('[data-grund]', (b) => b.addEventListener('click', () => aendere({grund: b.dataset.grund})));
alleEl('#an-grund', (i) => i.addEventListener('input', () => aendere({grund: i.value})));
alleEl('[data-thema]', (b) => b.addEventListener('click', () => aendere({...DESIGN, ...THEMEN[b.dataset.thema]})));
alleEl('[data-an]', (s) => s.addEventListener('change', () => aendere({[s.dataset.an]: s.value})));
alleEl('[data-vorlage]', (b) => b.addEventListener('click', () => aendere({weg: Object.keys(KARTEN).filter((k) => !VORLAGEN[b.dataset.vorlage].includes(k))})));
alleEl('#an-reset', (b) => b.addEventListener('click', () => aendere(STANDARD())));
alleEl('[data-k]', (z) => { const k = z.dataset.k, tausch = (d) => { const l = [...A.reihe], i = l.indexOf(k), j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; aendere({reihe: l}); };
  z.querySelectorAll('[data-sicht]').forEach((c) => c.addEventListener('change', () => aendere({weg: c.checked ? A.weg.filter((x) => x !== k) : [...A.weg, k]})));
  z.querySelectorAll('[data-breite]').forEach((s) => s.addEventListener('change', () => aendere({breite: {...A.breite, [k]: Number(s.value)}})));
  z.querySelectorAll('[data-hoch]').forEach((b) => b.addEventListener('click', () => tausch(-1))); z.querySelectorAll('[data-runter]').forEach((b) => b.addEventListener('click', () => tausch(1)));
});

/* Export */
document.querySelectorAll('#export').forEach((btn) => btn.addEventListener('click', async () => {
  zeig('export-ok', false); zeig('export-nein', false);
  const ab = dash.data('abschluss'), bu = dash.data('buchungen'), re = dash.data('rechnungen');
  if ([ab, bu, re].some((g) => g.status !== 'ok')) return zeig('export-nein', true);
  const jahr = dash.params().jahr || String(new Date().getFullYear()), ende = jahr + '-12-31', gebucht = bu.data.filter((r) => r.status === 'gebucht');
  const txt = (v) => { const s = String(v ?? ''); return '"' + (/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"'; }, geld = (v) => (Number(v) || 0).toFixed(2);
  const offen = re.data.filter((r) => r.status === 'Gesendet' && r.datum <= ende && !gebucht.some((q) => q.rechnung === r.nummer && q.datum <= ende));
  const z = [[txt('Einzelfirma collabatwork, Jahresabschluss ' + jahr)], [txt('Entwurf nach Zahlungseingang, erstellt am ' + dat(heute()) + ', Beträge in CHF' + (heute() <= ende ? '. PROVISORISCH: Das Jahr läuft noch.' : ''))], [],
    [txt('ZUSAMMENFASSUNG')], [txt('Position'), txt('Betrag')], ...ab.data.map((r) => r.betrag == null ? [txt(r.position)] : [txt(r.position), geld(r.betrag)]), [],
    [txt('BUCHUNGEN')], ['Datum', 'Beschreibung', 'Art', 'Kategorie', 'Bereich', 'Rechnung', 'Betrag', 'Herkunft'].map(txt),
    ...gebucht.filter((r) => r.datum.startsWith(jahr)).reverse().map((r) => [txt(dat(r.datum)), txt(r.text), txt(r.art), txt(r.kategorie), txt(r.bereich), txt(r.rechnung), geld(r.betrag), txt(r.eigen ? 'selbst erfasst' : 'Bank')]), [],
    [txt('OFFENE RECHNUNGEN')], ['Nummer', 'Auftrag', 'Rechnungsdatum', 'Fällig', 'Betrag'].map(txt), ...offen.map((r) => [txt(r.nummer), txt(r.text), txt(dat(r.datum)), txt(dat(r.faellig)), geld(r.betrag)])];
  btn.disabled = true;
  try { const dl = await claude.use('downloads'); await dl.save({filename: `Einzelfirma_Jahresabschluss_${jahr}.csv`, data: '\ufeff' + z.map((r) => r.join(';')).join('\r\n')}); zeig('export-ok', true); } catch (e) { zeig('export-nein', true); }
  btn.disabled = false;
}));

/* Tabellen */
const td = (t, c) => { const e = document.createElement('td'); if (c) e.className = c; e.textContent = t; return e; };
const leer = (el, cols, g, text) => { const tr = document.createElement('tr'), c = td(g.status === 'loading' ? 'Lädt …' : g.status === 'ok' ? text : 'Konnte nicht geladen werden.', 'd'); c.colSpan = cols; tr.append(c); el.replaceChildren(tr); };
const zeile = (key, ...c) => { const tr = document.createElement('tr'); tr.dataset.key = encodeURIComponent(key); tr.append(...c); return tr; };
dash.draw('offene', (el) => {
  const g = dash.data('offene'); if (g.status !== 'ok' || !g.data.length) return leer(el, 5, g, 'Keine offenen Rechnungen.');
  el.replaceChildren(...g.data.map((r) => {
    const c = document.createElement('td'), b = document.createElement('button'); c.className = 'n'; b.className = 'fx-btn sm'; b.type = 'button'; b.textContent = 'Bezahlt';
    b.onclick = async () => { b.disabled = true; const ok = await mitDb((db, path) => db.doc(`${path}/buchungen/rechnung-${r.nummer.replace(/[^A-Za-z0-9_-]/g, '-')}`).set({art: 'Einnahme', datum: heute(), betrag: r.betrag, bereich: r.bereich, kategorie: 'Honorar', text: r.text, rechnung: r.nummer})); if (!ok) b.disabled = false; };
    c.append(b); const t = td(String(r.tage), 'n'); if (r.tage < 0) t.style.color = 'var(--color-bad)';
    return zeile(r.nummer, td(r.text), td(dat(r.faellig), 'd'), t, td(chf2(r.betrag), 'n'), c);
  }));
});
dash.draw('offerten', (el) => {
  const g = dash.data('offerten'); if (g.status !== 'ok' || !g.data.length) return leer(el, 4, g, 'Keine Offerten.');
  el.replaceChildren(...g.data.map((r) => zeile(r.id, td(r.text), td(dat(r.gueltig), 'd'), td(r.status), td(chf2(r.betrag), 'n'))));
});
dash.draw('buchungen', (el) => {
  const g = dash.data('buchungen'), p = dash.params(), rows = g.status === 'ok' ? g.data.filter((r) => (!p.jahr || r.datum.startsWith(p.jahr)) && (!p.bereich || r.bereich === p.bereich)) : [];
  if (!rows.length) return leer(el, 6, g, 'Keine Buchungen für diesen Filter.');
  el.replaceChildren(...rows.map((r) => {
    const c = document.createElement('td'); c.className = 'n';
    if (r.eigen) { const b = document.createElement('button'); b.type = 'button'; b.className = 'fx-x'; b.textContent = 'Löschen'; b.setAttribute('aria-label', 'Löschen: ' + r.text); b.onclick = () => mitDb((db, path) => db.doc(`${path}/buchungen/${r.id}`).delete()); c.append(b); }
    return zeile(r.id, td(dat(r.datum), 'd'), td(r.text + (r.status === 'geplant' ? ' (geplant)' : '')), td(r.kategorie), td(r.bereich), td(chf2(r.betrag), 'n'), c);
  }));
});

const oder = (v, f) => v == null ? '—' : f(v);
dash.draw('zielsatz', (el) => { el.textContent = chf(dash.konfig().zielsatz); });
dash.draw('auftraege', (el) => {
  const g = dash.data('auftraege'); if (g.status !== 'ok' || !g.data.length) return leer(el, 5, g, 'Noch keine Aufträge.');
  el.replaceChildren(...g.data.map((r) => { const s = td(oder(r.satz, chf2), 'n'); s.style.fontWeight = 600; if (r.satz != null && r.bereich === 'Fotografie') s.style.color = r.satz < dash.konfig().zielsatz ? 'var(--color-bad)' : 'var(--color-ok)';
    return zeile(r.id, td(r.text), td(chf2(r.betrag), 'n'), td(oder(r.kosten, chf2), 'n'), td(oder(r.stunden, String), 'n'), s); }));
});
dash.draw('auftragwahl', (sel) => { const g = dash.data('auftraege'), alt = sel.value; sel.replaceChildren(...(g.status === 'ok' ? g.data : []).map((r) => new Option(r.text, r.id))); if (alt && [...sel.options].some((o) => o.value === alt)) sel.value = alt; });
dash.draw('schwelle', (el) => { const g = dash.data('schwelle'); if (g.status !== 'ok' || !g.data.length) return leer(el, 4, g, 'Keine Preise.'); el.replaceChildren(...g.data.map((r) => zeile(r.id, td(r.name), td(chf2(r.preis), 'n'), td(chf2(r.beitrag), 'n'), td(String(r.anzahl), 'n')))); });
dash.draw('abjahr', (el) => { el.textContent = dash.params().jahr || String(new Date().getFullYear()); });
dash.draw('abschluss', (el) => { const g = dash.data('abschluss'); if (g.status !== 'ok' || !g.data.length) return leer(el, 2, g, 'Keine Buchungen.'); el.replaceChildren(...g.data.map((r) => { const t = zeile(r.position, td(r.position), td(r.betrag == null ? '' : chf2(r.betrag), 'n')); t.className = r.typ; return t; })); });
dash.draw('zieljahr', (el) => { const g = dash.data('zielvergleich'); el.textContent = g.status === 'ok' && g.data.length ? g.data[0].jahr : ''; });
dash.draw('ziel', (el) => {
  const g = dash.data('zielvergleich'); el.replaceChildren(); if (g.status !== 'ok') return;
  const mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  g.data.forEach((r) => { const w = mk('div', 'fx-m'), p = mk('p'), bar = mk('div', 'fx-bar'), b = mk('b'), a = r.ziel > 0 ? r.ist / r.ziel * 100 : 0;
    b.style.width = Math.max(0, Math.min(100, a)) + '%'; if (r.posten === 'Kosten') b.style.backgroundColor = a > 100 ? 'var(--color-bad)' : 'var(--aus)';
    p.append(mk('span', '', r.posten), mk('b', '', `${chf(r.ist)} von ${chf(r.ziel)}`)); bar.append(b); w.append(p, bar, mk('p', 'fx-s', r.ziel > 0 ? `${Math.round(a)} % erreicht` : '')); el.append(w); });
});

/* Grafiken */
function buehne(el, id, H, text) {
  const g = dash.data(id); el.replaceChildren();
  if (g.status !== 'ok' || !g.data || !g.data.length) { const p = document.createElement('p'); p.className = 'fx-s'; p.textContent = g.status === 'loading' ? 'Lädt …' : g.status === 'ok' ? text : 'Konnte nicht geladen werden.'; el.append(p); return null; }
  const W = Math.max(220, el.clientWidth), svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img');
  const tip = document.createElement('div'); tip.className = 'fx-tip'; el.append(tip);
  const show = (x, y, lines) => { tip.replaceChildren(...lines.map((l) => { const d = document.createElement('div'); d.textContent = l; return d; })); tip.style.opacity = 1; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x - tip.offsetWidth / 2)) + 'px'; const o = y - tip.offsetHeight - 12; tip.style.top = (o < 0 ? y + 14 : o) + 'px'; };
  return {rows: g.data, W, svg, show, hide: () => { tip.style.opacity = 0; }};
}
const yAchse = (svg, y, W, l, r, n = 4) => y.ticks(n).forEach((t) => {
  svg.append('line').attr('x1', l).attr('x2', W - r).attr('y1', y(t)).attr('y2', y(t)).style('stroke', t === 0 ? 'var(--cds-chart-axis)' : 'var(--cds-chart-grid)');
  svg.append('text').attr('x', l - 8).attr('y', y(t)).attr('dy', '.32em').attr('text-anchor', 'end').text(chf(t));
});
dash.draw('verlauf', (el) => {
  const H = 240, b = buehne(el, 'verlauf', H, 'Noch keine Buchungen.'); if (!b) return;
  const {rows, W, svg, show, hide} = b, l = 56, r = 48, P = d3.utcParse('%Y-%m-%d'), R = rows.map((d) => ({...d, t: P(d.datum)}));
  const dom = d3.extent(R, (d) => d.t); if (+dom[0] === +dom[1]) dom[1] = d3.utcDay.offset(dom[0], 30);
  const x = d3.scaleUtc(dom, [l, W - r]), y = d3.scaleLinear([Math.min(0, d3.min(R, (d) => d.saldo)), Math.max(10, d3.max(R, (d) => d.saldo))], [H - 28, 22]).nice(4);
  svg.attr('aria-label', `Kontoverlauf, letzter Stand ${chf(R[R.length - 1].saldo)} Franken`);
  yAchse(svg, y, W, l, r);
  let ticks = x.ticks(d3.utcMonth); const max = Math.max(2, Math.floor((W - l - r) / 60)); const s = Math.ceil(ticks.length / max); ticks = ticks.filter((_, i) => i % s === 0);
  ticks.forEach((t) => svg.append('text').attr('x', x(t)).attr('y', H - 8).attr('text-anchor', 'middle').text(`${MON[t.getUTCMonth()]} ${String(t.getUTCFullYear()).slice(2)}`));
  const ist = R.filter((d) => d.art === 'ist'), erw = [ist[ist.length - 1], ...R.filter((d) => d.art !== 'ist')];
  const line = d3.line((d) => x(d.t), (d) => y(d.saldo)).curve(d3.curveStepAfter);
  svg.append('path').attr('d', d3.area((d) => x(d.t), y(0), (d) => y(d.saldo)).curve(d3.curveStepAfter)(ist)).style('fill', 'var(--o)').style('opacity', .16);
  svg.append('path').attr('d', line(ist)).style('fill', 'none').style('stroke', 'var(--o)').style('stroke-width', 2.5);
  if (erw.length > 1) svg.append('path').attr('d', line(erw)).style('fill', 'none').style('stroke', 'var(--o)').style('stroke-width', 2).style('stroke-dasharray', '5 5');
  svg.selectAll('circle').data(R).join('circle').attr('cx', (d) => x(d.t)).attr('cy', (d) => y(d.saldo)).attr('r', 4.5).style('fill', (d) => d.art === 'ist' ? 'var(--o)' : 'var(--color-panel)').style('stroke', 'var(--o)').style('stroke-width', 2);
  const last = R[R.length - 1], cur = ist[ist.length - 1];
  [...new Set([cur, last])].forEach((d) => svg.append('text').attr('class', 'st').attr('x', x(d.t)).attr('y', y(d.saldo) - 11).attr('text-anchor', 'middle').text(chf(d.saldo)));
  svg.append('rect').attr('x', l).attr('width', W - l - r + 20).attr('height', H - 24).style('fill', 'transparent').on('pointermove pointerdown', (e) => {
    const mx = d3.pointer(e)[0], d = d3.least(R, (q) => Math.abs(x(q.t) - mx)); show(x(d.t), y(d.saldo), [`CHF ${chf(d.saldo)}`, `${dat(d.datum)} · ${d.text}${d.art === 'ist' ? '' : ' (erwartet)'}`]);
  }).on('pointerleave', hide);
});
dash.draw('monate', (el) => {
  const H = 270, b = buehne(el, 'monate', H, 'Keine Buchungen für diesen Filter.'); if (!b) return;
  const {rows, W, svg, show, hide} = b, l = 56, r = 8;
  const x = d3.scaleBand(rows.map((d) => d.monat), [l, W - r]).padding(.3), hoch = (d) => d.einnahmen + Math.max(0, d.privat), tief = (d) => d.ausgaben + Math.max(0, -d.privat);
  const y = d3.scaleLinear([-Math.max(d3.max(rows, tief), 0), Math.max(d3.max(rows, hoch), 10)], [H - 28, 14]).nice(5);
  svg.attr('aria-label', 'Einnahmen, Ausgaben und Privates pro Monat'); yAchse(svg, y, W, l, r, 5);
  const bw = Math.min(56, x.bandwidth()), bx = (d) => x(d.monat) + (x.bandwidth() - bw) / 2;
  const bar = (d, a, c, f) => { if (a === c) return; const t = Math.min(y(a), y(c)); svg.append('rect').attr('x', bx(d)).attr('width', bw).attr('y', t).attr('height', Math.max(2, Math.abs(y(a) - y(c)))).attr('rx', 2).style('fill', f); };
  const st = Math.ceil(rows.length / Math.max(1, Math.floor((W - l) / 52)));
  rows.forEach((d, i) => {
    bar(d, 0, d.einnahmen, 'var(--o)'); bar(d, d.einnahmen, d.einnahmen + Math.max(0, d.privat), 'var(--cds-chart-muted)');
    bar(d, 0, -d.ausgaben, 'var(--aus)'); bar(d, -d.ausgaben, -d.ausgaben + Math.min(0, d.privat), 'var(--cds-chart-muted)');
    if (i % st === 0) svg.append('text').attr('x', x(d.monat) + x.bandwidth() / 2).attr('y', H - 8).attr('text-anchor', 'middle').text(mon(d.monat));
    svg.append('rect').attr('x', x(d.monat)).attr('width', x.bandwidth()).attr('y', 0).attr('height', H - 24).style('fill', 'transparent').on('pointerenter pointerdown', () => show(x(d.monat) + x.bandwidth() / 2, y(hoch(d)), [mon(d.monat), `Einnahmen ${chf(d.einnahmen)}`, `Ausgaben ${chf(d.ausgaben)}`, `Privat ${chf(d.privat)}`])).on('pointerleave', hide);
  });
});
dash.draw('bereiche', (el) => {
  const b = buehne(el, 'bereiche', 118, ''); if (!b) return;
  const {rows, W, svg, show, hide} = b, sum = (d) => d.bezahlt + d.offen + d.offeriert, x = d3.scaleLinear([0, Math.max(1, d3.max(rows, sum))], [0, W]);
  svg.attr('aria-label', rows.map((d) => `${d.bereich}: bezahlt ${chf(d.bezahlt)}, offen ${chf(d.offen)}, offeriert ${chf(d.offeriert)}`).join('; '));
  rows.forEach((d, i) => { const y0 = i * 58; let a = 0;
    svg.append('text').attr('x', 0).attr('y', y0 + 14).attr('class', 'st').text(d.bereich);
    svg.append('text').attr('x', W).attr('y', y0 + 14).attr('text-anchor', 'end').text(chf(sum(d)));
    svg.append('rect').attr('y', y0 + 22).attr('width', W).attr('height', 18).attr('rx', 3).style('fill', 'var(--color-border-line)').style('opacity', .5);
    [['bezahlt', 'Bezahlt', 'var(--o)'], ['offen', 'Offen', 'color-mix(in srgb,var(--o) 50%,var(--color-panel))'], ['offeriert', 'Offeriert', 'var(--cds-chart-muted)']].forEach(([k, n, c]) => { if (!d[k]) return; const x0 = x(a), w = x(d[k]); a += d[k];
      svg.append('rect').attr('x', x0).attr('y', y0 + 22).attr('width', Math.max(2, w - 2)).attr('height', 18).attr('rx', 3).style('fill', c).on('pointerenter pointerdown', () => show(x0 + w / 2, y0 + 22, [`${n}: CHF ${chf(d[k])}`, d.bereich])).on('pointerleave', hide); });
  });
});
dash.draw('kategorien', (el) => {
  const n = dash.data('kategorien'), H = Math.max(1, (n.data || []).length) * 42, b = buehne(el, 'kategorien', H, 'Keine Ausgaben für diesen Filter.'); if (!b) return;
  const {rows, W, svg, show, hide} = b, x = d3.scaleLinear([0, d3.max(rows, (d) => d.betrag) || 1], [0, W]), tot = d3.sum(rows, (d) => d.betrag);
  svg.attr('aria-label', rows.map((d) => `${d.kategorie} ${chf(d.betrag)}`).join('; '));
  rows.forEach((d, i) => { const y0 = i * 42;
    svg.append('text').attr('y', y0 + 14).attr('class', 'st').text(d.kategorie); svg.append('text').attr('x', W).attr('y', y0 + 14).attr('text-anchor', 'end').text(chf(d.betrag));
    svg.append('rect').attr('y', y0 + 21).attr('width', Math.max(2, x(d.betrag))).attr('height', 10).attr('rx', 3).style('fill', 'var(--aus)').on('pointerenter pointerdown', () => show(x(d.betrag) / 2, y0 + 21, [`CHF ${chf(d.betrag)}`, `${Math.round(d.betrag / tot * 100)} % der Ausgaben`])).on('pointerleave', hide); });
});

}
