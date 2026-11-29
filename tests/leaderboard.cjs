// Checks the leaderboard against an in-memory stand-in for the artifact's db.
// Usage: node tests/leaderboard.cjs out/test.html
const { chromium } = require('playwright');
const assert = require('assert');
const mock = () => {
  const docs = new Map([
    ['u-camille', { name: 'Camille', levels: { 0: { ms: 9000, stars: 3, clicks: 0 } }, stars: 3, done: 1, ms: 9000, daily: { n: 1, ms: 30000, grid: '🟩🟩🟨🟩🟩🟩' } }],
    ['u-dom', { name: '<b>Dominique</b>', levels: { 0: { ms: 3000, stars: 2, clicks: 1 }, 1: { ms: 20000, stars: 3, clicks: 0 } }, stars: 5, done: 2, ms: 23000, daily: { n: 0, ms: 1000, grid: '🟩' } }],
  ]);
  if (window.__hasMe) docs.set('u-me', { name: 'Alex', levels: { 0: { ms: 8000, stars: 3, clicks: 0 } }, stars: 3, done: 1, ms: 8000 });
  const subs = new Set();
  const snap = () => ({ docs: [...docs].map(([id, d]) => ({ id, exists: true, data: () => d, metadata: { fromCache: false, hasPendingWrites: false } })), metadata: { fromCache: false, hasPendingWrites: false } });
  const emit = () => subs.forEach((f) => f(snap()));
  window.__writes = [];
  const db = {
    collection: () => ({ limit: () => ({ onSnapshot: (n) => { subs.add(n); setTimeout(() => n(snap()), 50); return () => subs.delete(n); } }) }),
    doc: (path) => ({ set: async (d) => { window.__writes.push([path, d]); docs.set(path.split('/')[1], d); emit(); } }),
  };
  const user = { id: async () => 'u-me', can: async () => true };
  window.claude = { use: async (n) => (n === 'db' ? db : n === 'user' ? user : null) };
};
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 1000 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(mock);
  await p.goto('file://' + require('path').resolve(process.argv[2])); await p.waitForTimeout(800);
  const rows = () => p.$$eval('.lb-list li', l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  console.log('daily tab:', await rows());
  await p.click('.chip >> text=Général'); await p.waitForTimeout(100); console.log('general tab:', await rows());
  await p.fill('#name', 'Virgile'); await p.press('#name', 'Enter'); await p.waitForTimeout(2900);
  const K = p.keyboard, w = (ms = 650) => p.waitForTimeout(ms);
  await K.press('ArrowDown'); await K.press('ArrowDown'); await w(); await K.press('End'); await w(); for (let i = 0; i < 8 && (await p.textContent('.mission-text')).includes('avant le mot'); i++) { await K.press('Control+ArrowRight'); await w(150); }
  await w(800); await K.press('Control+Home'); await w(); await K.press('Control+End'); await w(1000);
  const rank = await p.textContent('.rank').catch(() => '');
  console.log('result rank line:', rank);
  console.log('writes:', JSON.stringify(await p.evaluate(() => window.__writes.map(([p, d]) => [p, d.name, d.stars, d.done, Object.keys(d.levels), !!d.daily]))));
  await p.click('text=Tous les niveaux'); await w(500); await p.locator('.chip', { hasText: 'Niv. 0' }).click(); await w(150);
  console.log('level 0 tab:', await rows());
  const writes = await p.evaluate(() => window.__writes.length);
  const level0 = await rows();
  assert.match(rank, /1er sur 3/, 'rank line after level 0');
  assert.strictEqual(writes, 1, 'one score write');
  assert.ok(level0[0].includes('vous'), 'the player leads level 0');
  assert.ok(level0.some((r) => r.includes('<b>Dominique</b>')), 'names are shown as text, not HTML');
  assert.deepStrictEqual(errs, []);
  await b.close();

  // A returning player: scores in this browser, no row yet → sent once on load.
  const b2 = await chromium.launch(); const p2 = await b2.newPage();
  await p2.addInitScript(mock);
  await p2.addInitScript(() => {
    localStorage.setItem('lave2.name', JSON.stringify('Alex'));
    localStorage.setItem('lave2.results', JSON.stringify({ 0: { ms: 8000, clicks: 0, stars: 3 }, 1: { ms: 30000, clicks: 2, stars: 1 } }));
  });
  await p2.goto('file://' + require('path').resolve(process.argv[2])); await p2.waitForTimeout(1000);
  const synced = await p2.evaluate(() => window.__writes.map(([path, d]) => [path, d.name, d.stars, d.done]));
  assert.deepStrictEqual(synced, [['scores/u-me', 'Alex', 4, 2]], 'local scores synced once on load');
  const p3 = await b2.newPage();
  await p3.addInitScript(() => { window.__hasMe = true; });
  await p3.addInitScript(mock);
  await p3.addInitScript(() => {
    localStorage.setItem('lave2.name', JSON.stringify('Alex'));
    localStorage.setItem('lave2.results', JSON.stringify({ 0: { ms: 8000, clicks: 0, stars: 3 } }));
  });
  await p3.goto('file://' + require('path').resolve(process.argv[2])); await p3.waitForTimeout(1000);
  assert.strictEqual(await p3.evaluate(() => window.__writes.length), 0, 'no write when the row already exists');
  await b2.close();
  console.log('OK');
})();
