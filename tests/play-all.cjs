// Plays every level and the random challenge with the keyboard only.
// Usage: node tests/play-all.cjs out/test.html
const { chromium } = require('playwright');
let failed = false;
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 160)));
  await p.goto('file://' + require('path').resolve(process.argv[2])); await p.waitForTimeout(700);
  const K = p.keyboard, w = (ms = 650) => p.waitForTimeout(ms);
  const press = async (k, n = 1) => { for (let i = 0; i < n; i++) { await K.press(k); await w(70); } };
  console.log('tracks:', await p.$$eval('.track h2', e => e.map(x => x.textContent).join(' + ')), '| locked cards:', await p.$$eval('.level.locked', e => e.length), '| random card:', (await p.textContent('.daily .lvl-n')).trim());
  await K.press('2'); await w(400);
  console.log('press 2 while locked → toast:', await p.textContent('.toast').catch(() => 'none'), '| screen still home:', await p.isVisible('.levels'));
  const text = () => p.textContent('.mission-text');
  const S = {
    'Descendez jusqu’à la ligne surlignée.': () => press('ArrowDown', 2),
    'Allez à la fin de la ligne.': () => press('End'),
    'Placez le curseur juste avant le mot surligné.': async () => { await press('Control+ArrowRight', 7); await w(200); if ((await text()).includes('avant le mot')) await press('Control+ArrowRight'); },
    'Remontez tout en haut du document.': () => press('Control+Home'),
    'Filez tout en bas du document.': () => press('Control+End'),
    'Sélectionnez le mot surligné.': () => press('Shift+Control+ArrowRight'),
    'Sélectionnez toute la ligne, du curseur jusqu’au bout.': () => press('Shift+End'),
    'Sélectionnez les trois mots surlignés.': () => press('Shift+Control+ArrowRight', 3),
    'Sélectionnez du curseur jusqu’au début de la ligne.': () => press('Shift+Home'),
    'Sélectionnez les deux lignes surlignées, et seulement elles.': async () => { await press('Shift+ArrowDown'); await press('Shift+End'); },
    'Sélectionnez tout le paragraphe du milieu.': () => press('Control+a'),
    'Sélectionnez tout le document.': () => press('Control+a', 2),
    'Mettez le mot surligné en gras.': async () => { await press('Shift+Control+ArrowRight'); await press('Control+b'); },
    'Mettez le mot surligné en italique.': async () => { await press('Shift+Control+ArrowRight'); await press('Control+i'); },
    'Soulignez le mot surligné.': async () => { await press('Shift+Control+ArrowRight'); await press('Control+u'); },
    'Retirez le gras du mot surligné.': async () => { await press('Shift+Control+ArrowRight'); await press('Control+b'); },
    'Effacez le mot surligné, juste avant le curseur, d’un seul coup.': () => press('Control+Backspace'),
    'Oups, « validé » vient d’être annulé. Rétablissez-le.': () => press('Control+y'),
    'Barrez le mot surligné.': async () => { await press('Shift+Control+ArrowRight'); await press('Control+Shift+s'); },
    'Formatez la commande surlignée en code.': async () => { await press('Shift+Control+ArrowRight', 2); await press('Control+e'); },
    'Transformez la ligne en titre 1.': () => K.type('# '),
    'Transformez la ligne en titre 2.': () => K.type('## '),
    'Transformez la ligne en liste à puces.': () => press('Control+Shift+Digit8'),
    'Transformez la ligne en liste numérotée.': () => K.type('1. '),
    'Transformez la ligne en case à cocher.': () => press('Control+Shift+Digit9'),
    'Rangez « Deux développeuses » sous « Recrutements ».': () => press('Tab'),
    'Descendez « Questions diverses » tout en bas.': () => press('Control+Shift+ArrowDown', 3),
    'Remontez « Ordre du jour » tout en haut.': () => press('Control+Shift+ArrowUp', 2),
    'Attendez… quelque chose se prépare.': async () => { await w(1700); await press('Control+z'); },
    'Coupez la ligne surlignée et collez-la sur une nouvelle ligne tout en bas.': async () => { await press('Shift+End'); await press('Control+x'); await press('Control+End'); await press('Enter'); await press('Control+v'); },
    'Sur la ligne vide, insérez une citation avec le menu /.': async () => { await K.type('/citation'); await w(400); await press('Enter'); },
    'Ajoutez l’émoji 🎉 à la fin de la phrase.': async () => { await K.type(':tada'); await w(900); await press('Enter'); },
    'Sur la ligne vide, insérez un tableau.': async () => { await K.type('/tableau'); await w(400); await press('Enter'); },
    'Sur la ligne vide, insérez un bloc de code.': () => K.type('``` '),
    'Commentez « 12 000 € » : sélectionnez-le, cliquez sur 💬 (clic offert), écrivez, publiez.': async () => {
      await press('Shift+Control+ArrowRight', 3); await w(500); await p.click('[aria-label="Ajouter un commentaire"]'); await w(500); await K.type('À confirmer'); await press('Control+Enter'); },
    'Ouvrez le fil de Camille (clic offert), puis répondez et publiez sans la souris.': async () => {
      await p.click('.bn-thread-mark'); await w(500);
      for (let i = 0; i < 4; i++) { await press('Tab'); const ok = await p.evaluate(() => { const a = document.activeElement; return !!a?.closest('.bn-thread') && a.getAttribute('contenteditable') === 'true' && !a.textContent.includes('confirme'); }); if (ok) { console.log('     reply box reached after', i + 1, 'Tab'); break; } }
      await K.type('Oui, confirmé'); await press('Control+Enter'); },
  };
  const playRun = async (label) => {
    for (let guard = 0; guard < 12; guard++) {
      if (await p.isVisible('.overlay .card')) break;
      const t = (await text()).trim();
      const f = S[t]; if (!f) { console.log('   NO SOLVER for', t); failed = true; break; }
      await f(); await w();
      if ((await text()).trim() === t && !(await p.isVisible('.overlay .card'))) { console.log('   STUCK on', t); failed = true; break; }
    }
    await w(900);
    const vis = await p.isVisible('.overlay .card'); if (!vis) failed = true;
    console.log(label, 'result:', vis ? ((await p.textContent('.big-stars').catch(() => '')) || (await p.textContent('.big-grid').catch(() => ''))) + ' ' + (await p.textContent('.big-time')) + ' | clicks ' + (await p.textContent('.burns')) : 'NOT FINISHED');
  };
  await K.press('Enter'); await w(2900); // start level 0 from the form? focus not in input → use digit
  if (!(await p.isVisible('.mission-text'))) { await K.press('1'); await w(2900); }
  for (let lv = 1; lv <= 8; lv++) { await playRun('L' + lv); if (lv < 8) { await K.press('Enter'); await w(2900); } }
  console.log('final button:', await p.isVisible('text=Voir mon badge final'));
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
