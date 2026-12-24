// Service workerul: ce ține, ce dă fără internet și peste ce nu trece. Rulare: node --test tests/sw.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const COD = fs.readFileSync(path.resolve(import.meta.dirname, '../sw.js'), 'utf8'), O = 'https://exemplu.test';
const fara = u => u.split('?')[0];
// un CacheStorage mic: chei = adrese întregi
function lume(retea) {
  const m = new Map(), asc = {}, toate = new Map([['aplicatii-offline-0', 1], ['citim-impreuna-v1', 1]]);
  const adresa = k => typeof k === 'string' ? k : k.url;
  const cache = {
    put: async (k, r) => { m.set(adresa(k), r); }, delete: async k => m.delete(adresa(k)),
    match: async (k, o) => { const a = adresa(k), x = m.has(a) ? a : o && o.ignoreSearch ? [...m.keys()].find(y => fara(y) === fara(a)) : null; return x ? m.get(x).clone() : undefined; },
    keys: async (k, o) => [...m.keys()].filter(y => !k || (o && o.ignoreSearch ? fara(y) === fara(k) : y === k)).map(url => ({ url })),
  };
  const self = { addEventListener: (n, f) => { asc[n] = f; }, skipWaiting() {}, clients: { claim: async () => {} } };
  const caches = { open: async () => cache, keys: async () => [...toate.keys()], delete: async n => toate.delete(n) };
  const adu = async q => { const a = typeof q === 'string' ? q : q.url; const r = await retea(a.startsWith('/') ? O + a : a); if (!r) throw new TypeError('fără rețea'); return r; };
  Function('self', 'caches', 'fetch', 'location', 'setTimeout', COD)(self, caches, adu, { origin: O }, (f, t) => setTimeout(f, t / 200));
  const cere = async (cale, mode = 'no-cors', antete = {}) => {
    let r = null; const p = []; asc.fetch({ request: { url: O + cale, method: 'GET', mode, cache: 'default', headers: new Headers(antete) }, respondWith: x => { r = x; }, waitUntil: x => p.push(x) });
    if (!r) return null; const v = await r.then(async x => ({ status: x.status, text: await x.text() }), () => 'eroare'); await Promise.all(p); return v;
  };
  const chema = async (n, data) => { const p = []; asc[n]({ data, waitUntil: x => p.push(x) }); await Promise.all(p); };
  return { m, cere, chema, toate };
}
const ok = t => { const r = new Response(t); Object.defineProperty(r, 'type', { value: 'basic' }); const c = r.clone.bind(r); r.clone = () => { const x = c(); Object.defineProperty(x, 'type', { value: 'basic' }); return x; }; return r; };

test('online dă mereu ce spune rețeaua; fără internet, ultima copie', async () => {
  let net = a => ok('v1 ' + fara(a)); const w = lume(async a => net(a));
  assert.equal((await w.cere('/ro/', 'navigate')).text, 'v1 ' + O + '/ro/'); await w.cere('/shared/robotel.v2.js?v=26');
  net = a => ok('v2 ' + fara(a)); assert.match((await w.cere('/ro/', 'navigate')).text, /^v2/);
  net = () => null; assert.match((await w.cere('/ro/', 'navigate')).text, /^v2/); assert.match((await w.cere('/ro/index.html?x=1', 'navigate')).text, /^v2/);
  assert.match((await w.cere('/shared/robotel.v2.js?v=26')).text, /^v1/);
  assert.match((await w.cere('/shared/robotel.v2.js?v=27')).text, /^v1/); // altă versiune decât cea păstrată: mai bine decât nimic
});
test('din fiecare fișier rămâne doar ultima versiune', async () => {
  const w = lume(async a => ok(a)); await w.cere('/shared/a.js?v=1'); await w.cere('/shared/a.js?v=2'); await w.cere('/shared/b.js?v=1');
  assert.deepEqual([...w.m.keys()].map(k => k.replace(O, '')), ['/shared/a.js?v=2', '/shared/b.js?v=1']);
});
test('rețeaua care nu răspunde: pagina și fișierele cu aceeași versiune vin repede din copie, restul mai târziu', async () => {
  let blocat = false, gata; const w = lume(a => blocat ? new Promise(r => { gata = () => r(ok('târziu')); }) : Promise.resolve(ok('copie')));
  await w.cere('/ro/', 'navigate'); await w.cere('/ro/data.js'); blocat = true;
  const p = w.cere('/ro/', 'navigate'); await new Promise(r => setTimeout(r, 60)); gata(); assert.equal((await p).text, 'copie');
  const d = w.cere('/ro/data.js'); await new Promise(r => setTimeout(r, 35)); gata(); assert.equal((await d).text, 'târziu'); // încă avea răbdare
  // aplicații cu versiuni diferite ale aceluiași fișier: copia celeilalte e mai bună decât o pagină blocată
  blocat = false; await w.cere('/shared/a.js?v=4'); blocat = true;
  const a = w.cere('/shared/a.js?v=3'); await new Promise(r => setTimeout(r, 90)); gata(); assert.equal((await a).text, 'copie');
});
test('nu se atinge de aplicațiile cu service worker propriu, de alte site-uri și de cererile parțiale', async () => {
  const w = lume(async a => ok(a));
  for (const c of ['/germana/', '/citim-impreuna/index.html', '/aplicatie-talant/quiz.html', '/roman/', '/altceva']) assert.equal(await w.cere(c, 'navigate'), null, c);
  assert.equal(await w.cere('/pian/a.mp3', 'no-cors', { range: 'bytes=0-1' }), null); assert.equal(w.m.size, 0);
});
test('erorile nu se păstrează, iar o pagină nedeschisă spune ce e de făcut', async () => {
  const w = lume(async a => a.endsWith('/ro/') ? new Response('nu', { status: 404 }) : null);
  assert.equal((await w.cere('/ro/', 'navigate')).status, 404); assert.equal(w.m.size, 0);
  const r = await w.cere('/mate/', 'navigate'); assert.equal(r.status, 503); assert.match(r.text, /Nu e internet/); assert.equal(await w.cere('/mate/x.js'), 'eroare');
});
test('serverul cu eroare: se dă copia', async () => {
  let r = () => ok('bun'); const w = lume(async () => r()); await w.cere('/', 'navigate'); r = () => new Response('cade', { status: 502 }); assert.equal((await w.cere('/', 'navigate')).text, 'bun');
});
test('prima vizită: pagina trimite lista ei; la activare se șterg doar copiile vechi de aici', async () => {
  const w = lume(async a => ok(a)); await w.chema('install'); assert.deepEqual([...w.m.keys()], [O + '/']);
  await w.chema('message', { tip: 'pagina', pagina: O + '/ro/#x', adrese: [O + '/shared/a.js?v=1', O + '/germana/x.js', 'https://alt.test/a.js'] });
  assert.deepEqual([...w.m.keys()].map(k => k.replace(O, '')).sort(), ['/', '/ro/', '/shared/a.js?v=1']);
  await w.chema('activate'); assert.deepEqual([...w.toate.keys()], ['citim-impreuna-v1']); assert.equal(w.m.size, 3);
});
