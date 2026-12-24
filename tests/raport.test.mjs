// Teste pentru panoul „Progresul tău” și raportul pentru părinți din pagina principală.
// Rulare: node --test tests/raport.test.mjs   (cere depozitul `shared` alături și `npm install` făcut în el)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { deschide } from '../../shared/tests/pagina.mjs';

const HTML = path.resolve(import.meta.dirname, '../index.html');
const azi = new Date(), z = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const AZI = z(azi), IERI = z(new Date(Date.now() - 864e5)), VECHI = '2020-01-05';
const pagina = stocare => { const p = deschide(HTML, { stocare }); after(() => p.w.close()); return p; };
const raport = p => {
  const b = p.d.querySelector('.rbtn');
  b.click();
  return p.d.querySelector('.raport pre').textContent;
};
const STARE = {
  'verbul-xp': { xp: 640, ok: 80, insigne: { verb: AZI, zile3: AZI }, zile: { ultima: AZI, serie: 3, max: 5 } },
  'mat6-xp': { xp: 95, ok: 12, insigne: {}, zile: { ultima: VECHI, serie: 2, max: 2 } },
  players: ['Ana'], cur: '"Ana"',
  xp_Ana: { xp: 300, ok: 40, insigne: { first: AZI }, zile: { ultima: IERI, serie: 4, max: 4 } },
  prof_Ana: { xp: 300, cs: { be: { n: 10, k: 9 }, irr: { n: 30, k: 21 } }, sec: 1500, badges: ['first'] },
};

test('raportul se deschide și se închide, cu butonul legat de starea lui', () => {
  const p = pagina(STARE);
  const b = p.d.querySelector('.rbtn'), box = p.d.querySelector('.raport');
  assert.equal(box.hidden, true);
  b.click();
  assert.equal(box.hidden, false);
  assert.equal(b.getAttribute('aria-expanded'), 'true');
  b.click();
  assert.equal(box.hidden, true);
  assert.deepEqual(p.erori, []);
});

test('raportul arată totalul și fiecare materie începută, cu nivel, XP, corecte, insigne și serie', () => {
  const t = raport(pagina(STARE));
  assert.match(t, /^Raport de învățare – /);
  assert.match(t, /Elev: Ana/);
  assert.match(t, /În total: 1\.035 XP, 3 insigne, 3 materii începute/);
  assert.match(t, /Română – Verbul\n  Nivel: .* · 640 XP\n  Răspunsuri corecte: 80 · Insigne: 2\n  Zile la rând: 3 \(cea mai lungă serie: 5\) · Ultima zi: azi/);
  assert.match(t, /Engleză – Past Simple\n  Nivel: Detectiv de verbe · 300 XP/);
  assert.match(t, /Întrebări: 40, corecte: 75%, timp aproximativ: 25 min/);
});

test('seria care s-a întrerupt apare ca 0, dar cea mai lungă se păstrează', () => {
  const t = raport(pagina(STARE));
  assert.match(t, /Matematică\n  Nivel: .*95 XP\n  Răspunsuri corecte: 12 · Insigne: 0\n  Zile la rând: 0 \(cea mai lungă serie: 2\)/);
});

test('materiile fără progres nu apar în raport', () => {
  const t = raport(pagina({ 'mat6-xp': { xp: 50, ok: 5, insigne: {}, zile: { ultima: AZI, serie: 1, max: 1 } } }));
  assert.match(t, /1 materie începută/);
  assert.match(t, /Matematică/);
  assert.doesNotMatch(t, /Verbul|Engleză|Limba română/);
  assert.doesNotMatch(t, /Elev:/);
});

test('fără niciun progres, panoul și raportul nu apar', () => {
  const p = pagina({});
  assert.equal(p.d.querySelector('.rbtn'), null);
  assert.equal(p.d.getElementById('total').classList.contains('on'), false);
});

test('date stricate nu strică pagina, iar profilul vechi al englezei se citește tot', () => {
  const p = pagina({ 'verbul-xp': '{rupt', 'mat6-xp': 'x', players: ['Ben'], cur: '"Ben"', prof_Ben: { xp: 120, ok: 15, badges: ['first'], last: IERI.replace(/-0/g, '-'), ds: 2, cs: { be: { n: 4, k: 4 } }, sec: 90 } });
  const t = raport(p);
  assert.match(t, /Elev: Ben/);
  assert.match(t, /120 XP/);
  assert.match(t, /Întrebări: 4, corecte: 100%, timp aproximativ: 2 min/);
  assert.deepEqual(p.erori, []);
});

test('copierea: textul raportului ajunge în clipboard', async () => {
  const p = pagina(STARE);
  let copiat = '';
  Object.defineProperty(p.w.navigator, 'clipboard', { value: { writeText: async x => { copiat = x; } }, configurable: true });
  const t = raport(p);
  [...p.d.querySelectorAll('.raport .rbtn')].find(b => b.textContent === 'Copiază').click();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(copiat, t);
  assert.equal([...p.d.querySelectorAll('.raport .rbtn')][0].textContent, 'Copiat ✓');
});

// ---------- robotelul de pe pagina principală ----------
const spune = (p, q) => { p.w.Robotel.ask(q); return p.d.querySelector('[data-rb="raspuns"]'); };
test('robotelul trimite la aplicația potrivită', () => {
  const p = pagina({});
  for (const [q, app] of [['Unde învăț procente?', 'matematica'], ['Substantivul', 'romana'], ['Ce este viteza?', 'fizica'], ['vreau la engleză', 'engleza']])
    assert.equal(spune(p, q).querySelector('a')?.getAttribute('href'), 'https://talantul-in-negot.github.io/' + app + '/', q);
  assert.match(spune(p, 'Raport pentru părinți').textContent, /Progresul tău/);
  assert.match(spune(p, 'blorg').textContent, /Nu știu în ce aplicație/);
  assert.match(spune(p, 'ce poți face?').textContent, /îți spun în ce aplicație înveți un lucru/);
  assert.deepEqual(p.erori, []);
});

test('„Ce fac acum?” pe pagina principală: greșelile de repetat din toate aplicațiile, de repetat pe loc', () => {
  const stat = (e, n) => ({ e, p: AZI, n, ok: 0, s: { X: [n, 0] }, z: { [AZI]: [n, 0] }, g: Array.from({ length: n }, (_, i) => ({ k: 'k' + i, q: 'Întrebarea ' + i, c: 'da', a: 'nu', s: 'X', n: 1, t: 1, d: 1 })) });
  const p = pagina({ 'stat:ro': stat('Verbul', 2), 'stat:fizica': stat('Fizică', 3) });
  assert.match(spune(p, 'Ce fac acum?').textContent, /Fizică: ai 3 greșeli.*Sau:.*Verbul: ai 2 greșeli/);
  [...p.d.querySelectorAll('[data-rb="raspuns"] button')].find(b => /Repetă/.test(b.textContent)).click();
  assert.match(p.d.querySelector('.st-corp').textContent, /Reluare · 1 din 3/);
  assert.deepEqual(p.erori, []);
});

// ---------- rezumatul săptămânii ----------
const STAT = (e, n, ok, g = []) => ({ e, p: AZI, n, ok, s: { X: [n, ok] }, z: { [AZI]: [n, ok] }, w: { [AZI]: { X: [n, ok] } }, g });
test('rezumatul săptămânii: butonul, textul, copierea și trimiterea', async () => {
  const p = pagina({ ...STARE, 'stat:fizica': STAT('Fizică', 4, 3, [{ k: 'k', q: 'Cât face?', c: '5', a: '6', s: 'X', n: 1, t: Date.now(), d: 1 }]) });
  const b = p.d.getElementById('saptamana'), box = b.nextElementSibling;
  assert.equal(box.hidden, true); b.click();
  assert.equal(box.hidden, false); assert.equal(b.getAttribute('aria-expanded'), 'true');
  const t = box.querySelector('pre').textContent;
  assert.match(t, /Fizică: 4 răspunsuri, 75% corecte/); assert.match(t, /Cât face\?/);
  assert.doesNotMatch(t, /undefined|NaN|null/);
  let copiat = '';
  Object.defineProperty(p.w.navigator, 'clipboard', { value: { writeText: async x => { copiat = x; } }, configurable: true });
  [...box.querySelectorAll('button')].find(x => x.textContent === 'Copiază').click();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(copiat, t);
  assert.equal([...box.querySelectorAll('button')].some(x => x.textContent === 'Trimite'), !!p.w.navigator.share); // doar unde browserul știe să trimită
  assert.deepEqual(p.erori, []);
});

test('rezumatul apare și fără puncte (germana, interviu), dar nu pe o pagină goală', () => {
  const p = pagina({ 'stat:germana': STAT('Germană', 2, 2) });
  assert.ok(p.d.getElementById('saptamana')); assert.equal(p.d.getElementById('total').classList.contains('on'), true);
  assert.equal(pagina({}).d.getElementById('saptamana'), null);
});

test('robotelul de pe pagina principală: rezumatul și testul apropiat', () => {
  const maine = z(new Date(azi.getFullYear(), azi.getMonth(), azi.getDate() + 1));
  const p = pagina({ 'stat:matematica': STAT('Matematică', 3, 3), 'plan:matematica': JSON.stringify({ t: maine, n: 'fracții', s: ['X'], c: AZI, p: [{ z: AZI, f: 'exerseaza', s: [0] }, { z: maine, f: 'recap', s: [0] }] }) });
  assert.match(spune(p, 'rezumatul săptămânii').textContent, /Rezumatul săptămânii/);
  assert.match(spune(p, 'Ce fac acum?').textContent, /Matematică: mâine ai test la „fracții”/);
  assert.deepEqual(p.erori, []);
});
