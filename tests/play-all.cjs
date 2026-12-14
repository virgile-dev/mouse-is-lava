// Plays every level and the random challenge with the keyboard only, in French
// or in English (the browser's language picks the game's).
// Usage: node tests/play-all.cjs out/test.html [fr|en]
const { chromium } = require('playwright');
const EN = process.argv[3] === 'en';
let failed = false;
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ locale: EN ? 'en-US' : 'fr-FR', viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 160)));
  await p.goto('file://' + require('path').resolve(process.argv[2])); await p.waitForTimeout(700);
  const K = p.keyboard, w = (ms = 650) => p.waitForTimeout(ms);
  const press = async (k, n = 1) => { for (let i = 0; i < n; i++) { await K.press(k); await w(70); } };
  console.log('tracks:', await p.$$eval('.track h2', e => e.map(x => x.textContent).join(' + ')), '| locked cards:', await p.$$eval('.level.locked', e => e.length), '| random card:', (await p.textContent('.daily .lvl-n')).trim());
  await K.press('2'); await w(400);
  console.log('press 2 while locked → toast:', await p.textContent('.toast').catch(() => 'none'), '| screen still home:', await p.isVisible('.levels'));
  const text = () => p.textContent('.mission-text');
  const mission = () => p.getAttribute('.mission', 'data-mission');
  // Solvers by mission id (level id, index in the level), the same in both languages.
  const S = {
    'p1-0': () => press('ArrowDown', 2),
    'p1-1': () => press('End'),
    'p1-2': async () => { for (let i = 0; i < 10 && (await mission()) === 'p1-2'; i++) await press('Control+ArrowRight'); },
    'p1-3': () => press('Control+Home'),
    'p1-4': () => press('Control+End'),
    'p2-0': () => press('Shift+Control+ArrowRight'),
    'p2-1': () => press('Shift+Control+ArrowRight', 3),
    'p2-2': () => press('Shift+End'),
    'p2-3': () => press('Shift+Home'),
    'p2-4': async () => { await press('Shift+ArrowDown'); await press('Shift+End'); },
    'p3-0': async () => { await press('Shift+Control+ArrowRight'); await press('Control+b'); },
    'p3-1': async () => { await press('Shift+Control+ArrowRight'); await press('Control+i'); },
    'p3-2': async () => { await press('Shift+Control+ArrowRight'); await press('Control+u'); },
    'p3-3': async () => { await press('Shift+Control+ArrowRight'); await press('Control+b'); },
    'p4-0': () => press('Control+Backspace'),
    'p4-1': async () => { await w(1700); await press('Control+z'); },
    'p4-2': () => press('Control+y'),
    'p4-3': async () => { await press('Shift+End'); await press('Control+x'); await press('Control+End'); await press('Enter'); await press('Control+v'); },
    'd1-0': () => K.type('# '),
    'd1-1': () => K.type('## '),
    'd1-2': () => press('Control+Shift+Digit8'),
    'd1-3': () => K.type('1. '),
    'd1-4': () => press('Control+Shift+Digit9'),
    'd1-5': () => press('Tab'),
    'd2-0': () => press('Control+a'),
    'd2-1': () => press('Control+a', 2),
    'd2-2': () => press('Control+Shift+ArrowDown', 3),
    'd2-3': () => press('Control+Shift+ArrowUp', 2),
    'd3-0': async () => { await press('Shift+Control+ArrowRight'); await press('Control+Shift+s'); },
    'd3-1': async () => { await press('Shift+Control+ArrowRight', 2); await press('Control+e'); },
    'd3-2': async () => { await K.type(EN ? '/quote' : '/citation'); await w(400); await press('Enter'); },
    'd3-3': async () => { await K.type(':tada'); await w(900); await press('Enter'); },
    'd3-4': async () => { await K.type(EN ? '/table' : '/tableau'); await w(400); await press('Enter'); },
    'd3-5': () => K.type('``` '),
    'd5-0': () => K.type('---'),
    'd5-1': async () => { await K.type(EN ? '/divider' : '/diviseur'); await w(400); await press('Enter'); },
    'd5-2': async () => { await K.type(EN ? '/columns' : '/colonnes'); await w(400); await press('Enter'); },
    'd5-3': async () => { await K.type('/image'); await w(400); await press('Enter'); },
    'd5-4': () => K.type('## '),
    'd5-5': async () => { await press('Enter'); await K.type(EN ? 'Launch in March' : 'Lancement en mars'); },
    'd5-6': async () => { await K.type(':rocket'); await w(900); await press('Enter'); },
    'd5-7': async () => { await press('Enter'); await K.type('---'); },
    'd5-8': async () => { await press('Enter'); await press('ArrowUp'); await K.type('---'); },
    // The presentation opens over the result: check it, then leave it with Escape.
    'd5-9': async () => {
      await press('Control+Alt+KeyP'); await w(900);
      const slides = await p.textContent('.deck-bar span').catch(() => 'none');
      console.log('   presentation:', slides); if (slides !== '1 / 3') failed = true;
      await press('Escape');
    },
    'd6-0': async () => { await K.type('@'); await w(400); await K.type('cam'); await w(300); await press('Enter'); },
    'd6-1': async () => { await K.type('@'); await w(400); await K.type('budget'); await w(300); await press('Enter'); },
    'd6-2': async () => { await K.type(EN ? '/children' : '/sous-documents'); await w(400); await press('Enter'); },
    'd6-3': async () => { await press('Control+a'); await press('Control+x'); await press('ArrowUp'); await press('Shift+Control+ArrowRight', 2); await press('Control+v'); },
    // The block menu has no keyboard path in Docs: its two clicks are free.
    'd6-4': async () => {
      await p.hover('[data-content-type="heading"]'); await w(300);
      await p.click('.bn-side-menu [draggable="true"]'); await w(300);
      await p.click('.link-to-block-item'); await w(300);
      await press('Control+End'); await press('Control+v');
    },
    'd6-5': async () => { await press('Control+f'); await K.type('budget'); await w(400); await press('Enter'); await press('Enter'); },
    'd6-6': async () => {
      await press('Control+f'); await K.type(EN ? 'committee' : 'comité'); await w(400);
      // Its three clicks are free.
      await p.click('.fr-toggle'); await w(300); await p.click('.fr-replace input'); await K.type(EN ? 'SteerCo' : 'COPIL'); await p.click('.fr-replace .fr-text:not(.fr-primary)');
    },
    'd6-7': async () => {
      await w(400);
      await p.click('.bn-formatting-toolbar button[aria-label*="omment"]'); await w(500);
      await K.type('@'); await w(400); await K.type('cam'); await w(300); await press('Enter'); await w(200); await press('Control+Enter');
    },
  };
  const playRun = async (label) => {
    for (let guard = 0; guard < 12; guard++) {
      if (await p.isVisible('.overlay .card')) break;
      const id = await mission(), t = (await text()).trim();
      const f = S[id]; if (!f) { console.log('   NO SOLVER for', id, t); failed = true; break; }
      await f(); await w();
      if ((await mission()) === id && (await text()).trim() === t && !(await p.isVisible('.overlay .card'))) { console.log('   STUCK on', id, t); failed = true; break; }
    }
    await w(900);
    const vis = await p.isVisible('.overlay .card'); if (!vis) failed = true;
    console.log(label, 'result:', vis ? ((await p.textContent('.big-stars').catch(() => '')) || (await p.textContent('.big-grid').catch(() => ''))) + ' ' + (await p.textContent('.big-time')) + ' | clicks ' + (await p.textContent('.burns')) : 'NOT FINISHED');
  };
  await K.press('Enter'); await w(2900); // start level 0 from the form? focus not in input → use digit
  if (!(await p.isVisible('.mission-text'))) { await K.press('1'); await w(2900); }
  for (let lv = 1; lv <= 9; lv++) { await playRun('L' + lv); if (lv < 9) { await K.press('Enter'); await w(2900); } }
  console.log('lang:', await p.getAttribute('html', 'lang'), '| final button:', await p.isVisible(EN ? 'text=See my final badge' : 'text=Voir mon badge final'));
  await K.press('Enter'); await w(1200);
  console.log('final tier:', await p.textContent('.tier').catch(() => 'none'), await p.textContent('.big-time').catch(() => ''));
  await K.press('Escape'); await w(500);
  console.log('locked after all:', await p.$$eval('.level.locked', e => e.length));
  await K.press('a'); await w(2900);
  await playRun('RANDOM');
  console.log('random eyebrow:', await p.textContent('.card .eyebrow'), '| share:\n' + await p.inputValue('#share-text'));
  await K.press('r'); await w(2900); await playRun('RANDOM replay');
  console.log('replay eyebrow:', await p.textContent('.card .eyebrow'));
  // Leaving the result screen: Escape (even from the share box), then the card's cross.
  await p.focus('#share-text'); await K.press('Escape'); await w(500);
  const resultEsc = await p.isVisible('.levels');
  await K.press('1'); await w(2900); await playRun('L1 again'); await p.click('.card-quit'); await w(500);
  const resultCross = await p.isVisible('.levels');
  console.log('result → Escape:', resultEsc, '| cross:', resultCross);
  if (!resultEsc || !resultCross) failed = true;
  console.log('home random side:', (await p.textContent('.daily-side')).trim());
  // Quitting: Escape mid-run, the cross, and the brand link all go home without finishing the run.
  const home = () => p.isVisible('.levels');
  await K.press('1'); await w(2900); await K.press('Escape'); await w(400);
  const escHome = await home(); await w(500); const escStays = await home();
  await K.press('2'); await w(1000); await p.click('.quit'); await w(400);
  const crossHome = await home(); await w(2500); const crossStays = await home();
  await K.press('1'); await w(2900); await p.click('.brand'); await w(400);
  const brandHome = await home();
  console.log('quit → Escape:', escHome && escStays, '| cross (during countdown):', crossHome && crossStays, '| brand link:', brandHome);
  if (!(escHome && escStays && crossHome && crossStays && brandHome)) failed = true;
  console.log('errors:', errs.slice(0, 6));
  await b.close();
  if (failed || errs.length) { console.error('FAILED'); process.exitCode = 1; } else console.log('OK');
})();
