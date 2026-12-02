// Checks the shared leaderboard against the real function and Grist document:
// finish level 1, join with a nickname and an email, see yourself in the
// ranking, then leave. Serves out/site on http://localhost:8000 (an origin the
// function accepts). Usage: npm run build && node tests/leaderboard.cjs
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..', 'out', 'site');
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

let failed = false;
const check = (label, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ' · ' + extra : ''}`); if (!ok) failed = true; };

(async () => {
  await new Promise((r) => server.listen(8000, r));
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  const K = p.keyboard, w = (ms = 650) => p.waitForTimeout(ms);
  // SHOTS=<folder> saves screenshots of the prompt, the ranking and the home page.
  const shot = (n) => process.env.SHOTS && p.screenshot({ path: path.join(process.env.SHOTS, n + '.png'), fullPage: true });
  const press = async (k, n = 1) => { for (let i = 0; i < n; i++) { await K.press(k); await w(70); } };
  const text = () => p.textContent('.mission-text');
  const S = {
    'Descendez jusqu’à la ligne surlignée.': () => press('ArrowDown', 2),
    'Allez à la fin de la ligne.': () => press('End'),
    'Placez le curseur juste avant le mot surligné.': async () => { await press('Control+ArrowRight', 7); await w(200); if ((await text()).includes('avant le mot')) await press('Control+ArrowRight'); },
    'Remontez tout en haut du document.': () => press('Control+Home'),
    'Filez tout en bas du document.': () => press('Control+End'),
  };

  const playLevel1 = async () => {
    await K.press('1'); await w(2900);
    for (let g = 0; g < 10 && !(await p.isVisible('.overlay .card')); g++) { const f = S[(await text()).trim()]; if (!f) break; await f(); await w(); }
    await w(1500); // the result, then the modal a moment later
  };
  const modalOpen = () => p.evaluate(() => !!document.querySelector('dialog.join-modal[open]'));

  // "Non merci" by Escape: the modal closes, the result stays, and it is not asked again.
  await p.goto('http://localhost:8000/'); await w(1500);
  await playLevel1();
  check('modal opens after level 1', await modalOpen());
  await K.press('Escape'); await w(400);
  check('Escape closes the modal and stays on the result', !(await modalOpen()) && await p.isVisible('.overlay .card'));
  check('Escape counts as "Non merci"', (await p.evaluate(() => localStorage.getItem('lave3.leaderboard'))) === '"out"');
  await K.press('Escape'); await w(600);
  await playLevel1();
  check('not asked again', !(await modalOpen()));

  // Joining from the modal.
  await p.evaluate(() => localStorage.clear()); await p.goto('http://localhost:8000/'); await w(1500);
  check('home shows the ranking section', await p.isVisible('#lb-title'));
  await playLevel1();
  check('level 1 finished', await p.isVisible('.overlay .card'));
  check('modal open', await modalOpen());
  check('focus in the nickname field', await p.evaluate(() => document.activeElement?.matches('.join-modal input[type="text"]')));
  await K.press('r'); await w(300);
  check('R types in the field, no replay', await p.inputValue('.join-modal input[type="text"]') === 'r' && await modalOpen());
  await shot('1-prompt');

  const nick = 'Test auto ' + Date.now().toString().slice(-5);
  await p.fill('.join input[type="email"]', 'pas-un-mail');
  await p.click('.join button[type="submit"]'); await w(300);
  check('invalid email refused', await p.isVisible('text=ne semble pas valide'));
  await p.fill('.join input[type="text"]', nick);
  await p.fill('.join input[type="email"]', 'test.auto@example.org');
  await p.click('.join button[type="submit"]');
  await p.waitForSelector('text=Vous êtes au classement', { timeout: 20000 }).catch(() => {});
  await p.waitForSelector('.board-table tr.me', { timeout: 20000 }).catch(() => {});
  const row = await p.textContent('.board-table tr.me').catch(() => '');
  check('I appear in the ranking', row.includes(nick), row);
  check('no email in the page', !(await p.content()).includes('test.auto@example.org'));
  await shot('2-joined');
  await p.click('.join-continue'); await w(400);
  check('Continuer closes the modal, next level has focus', !(await modalOpen()) && await p.evaluate(() => document.activeElement?.textContent?.startsWith('Niveau 2')));

  // Grist side, through the function: my row is there, with no email in the answer.
  const list = await p.evaluate(async () => (await fetch('https://mouseislava9a1bpaci-leaderboard.functions.fnc.fr-par.scw.cloud')).text());
  check('public list has my nickname and no email', list.includes(nick) && !list.includes('@'));

  await K.press('Escape'); await w(800);
  await shot('3-home');
  check('home shows me', (await p.textContent('.leaderboard .stars-total').catch(() => '')).includes(nick));
  await p.click('text=Quitter le classement');
  await p.waitForSelector('.leaderboard >> text=Rejoindre le classement', { timeout: 20000 }).catch(() => {});
  const after = await p.evaluate(async () => (await fetch('https://mouseislava9a1bpaci-leaderboard.functions.fnc.fr-par.scw.cloud?x=' + Date.now())).text());
  check('left the ranking: rows deleted', !after.includes(nick));
  check('no page errors', errs.length === 0, errs.join(' | '));

  await b.close(); server.close();
  console.log(failed ? 'FAILED' : 'OK');
  process.exit(failed ? 1 : 0);
})();
