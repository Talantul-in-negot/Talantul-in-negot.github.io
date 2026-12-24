/* Aplicațiile merg și fără internet, după ce au fost deschise o dată.
 *
 * Un singur service worker pentru tot site-ul (stă în rădăcină, deci poate vedea toate aplicațiile), pornit de shared/offline.v1.js.
 * Răspunde doar pentru pagina de start, aplicațiile din APLICATII și /shared/. Celelalte (germana, citim-impreuna, aplicatie-talant)
 * au service workerul lor; pentru ele nu face nimic.
 *
 * Regula: întâi rețeaua, deci online nimeni nu primește ceva mai vechi decât fără el. Copia se folosește când rețeaua lipsește
 * sau când nu răspunde: după RABDARE dacă e o pagină sau copia are exact aceeași adresă (cu ?v=), după RABDARE_ALTA dacă
 * e altă versiune ori un fișier fără ?v= (poate fi mai vechi decât pagina, dar e mai bun decât o pagină blocată). La fiecare răspuns bun, copia se înlocuiește.
 * O aplicație nouă care vrea să meargă fără internet: numele ei în APLICATII și shared/offline.v1.js în pagină.
 * Oprire de urgență: se înlocuiește fișierul cu self.addEventListener('activate', () => self.registration.unregister()). */
const CACHE = 'aplicatii-offline-1', RABDARE = 4000, RABDARE_ALTA = 10000, ZILE = 120, MAX_ADRESE = 200;
const APLICATII = ['romana', 'matematica', 'ro', 'mate', 'fizica', 'engleza', 'interviu', 'pian', 'shared'];

const aNoastra = u => u.origin === location.origin && (u.pathname === '/' || u.pathname === '/index.html' || APLICATII.includes(u.pathname.split('/')[1]));
// pagina se ține sub adresa ei fără întrebare; fișierele, cu ?v= cu tot
const cheia = (u, pagina) => u.origin + (pagina ? u.pathname.replace(/index\.html$/, '') : u.pathname + u.search);
const bun = r => r.status === 200 && r.type === 'basic' && !r.redirected;

async function pastreaza(k, r) {
  const c = await caches.open(CACHE);
  await c.put(k, r);
  // o singură versiune din fiecare fișier: cele vechi (?v= mai mic) se șterg
  for (const x of await c.keys(k, { ignoreSearch: true })) if (x.url !== k) await c.delete(x);
}

const LIPSA = `<!DOCTYPE html><html lang="ro"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fără internet</title>
<style>body{font-family:system-ui,sans-serif;max-width:30rem;margin:15vh auto;padding:0 20px;line-height:1.5;color:#1d2540;background:#eef3ff}a,button{font:inherit;font-weight:700;color:#2f6fd6}button{padding:10px 16px;border:2px solid;border-radius:10px;background:#fff;cursor:pointer}</style>
<h1>Nu e internet</h1><p>Pagina aceasta nu a fost încă deschisă pe aparatul tău. După ce o deschizi o dată cu internet, merge și fără.</p><p><button onclick="location.reload()">Încearcă din nou</button></p><p><a href="/">Pagina de start</a></p></html>`;

async function raspunde(k, pagina, versiune, retea) {
  const c = await caches.open(CACHE), exact = await c.match(k), copie = exact || await c.match(k, { ignoreSearch: true });
  try {
    if (!copie) return await retea;
    const r = await Promise.race([retea, new Promise(gata => setTimeout(gata, exact && (pagina || versiune) ? RABDARE : RABDARE_ALTA))]);
    return r && r.status < 500 ? r : copie;
  } catch (e) { // fără rețea: orice versiune e mai bună decât nimic (și online, serverul dă mereu ultima, oricare ar fi ?v=)
    if (copie) return copie;
    if (pagina) return new Response(LIPSA, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    throw e;
  }
}

self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url), pagina = q.mode === 'navigate';
  if (q.method !== 'GET' || !aNoastra(u) || q.headers.has('range') || (q.cache === 'only-if-cached' && q.mode !== 'same-origin')) return;
  const k = cheia(u, pagina); let copie = null;
  const retea = fetch(q).then(r => { if (bun(r)) copie = r.clone(); return r; });
  e.waitUntil(retea.then(() => copie && pastreaza(k, copie)).catch(() => {}));
  e.respondWith(raspunde(k, pagina, !!u.search, retea));
});

// pagina trimite lista fișierelor ei: la prima vizită s-au încărcat înainte să existe service workerul, iar imaginile nederulate nu s-au cerut încă
self.addEventListener('message', e => {
  const d = e.data || {}; if (d.tip !== 'pagina' || !Array.isArray(d.adrese)) return;
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all([[d.pagina, true], ...d.adrese.slice(0, MAX_ADRESE).map(a => [a, false])].map(async ([a, pagina]) => {
      try { const u = new URL(a); if (!aNoastra(u)) return; const k = cheia(u, pagina); if (await c.match(k)) return; const r = await fetch(u.href.split('#')[0]); if (bun(r)) await pastreaza(k, r); } catch (x) { /* data viitoare */ }
    }));
  })());
});

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(fetch('/').then(r => bun(r) ? pastreaza(cheia(new URL('/', location.origin), true), r) : null).catch(() => {}));
});

// copiile neatinse de mult (aplicații părăsite, fișiere rămase de la versiuni vechi) se șterg; se șterg doar cele de aici
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const n of await caches.keys()) if (n.startsWith('aplicatii-offline-') && n !== CACHE) await caches.delete(n);
    const c = await caches.open(CACHE), limita = Date.now() - ZILE * 864e5;
    for (const q of await c.keys()) { const r = await c.match(q), t = r && Date.parse(r.headers.get('date')); if (t && t < limita) await c.delete(q); }
    await self.clients.claim();
  })());
});
