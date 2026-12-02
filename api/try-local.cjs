// Runs the function locally against the real Grist document, using the
// variables in ../.env:  node api/try-local.cjs
// It cleans up after itself by leaving the leaderboard at the end.
const fs = require('fs');
const path = require('path');

for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
process.env.ALLOWED_ORIGINS ||= 'http://localhost:8000';

const origin = 'http://localhost:8000';
let api;
let failed = 0;
const call = async (label, httpMethod, body, expect, o = origin) => {
  const r = await api.handle({ httpMethod, headers: { Origin: o }, body: body && JSON.stringify(body) });
  const ok = r.statusCode === expect;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${r.statusCode} ${r.body.slice(0, 200)}`);
  return r.body ? JSON.parse(r.body) : null;
};

(async () => {
  api = await import('./handler.js');
  const joueur = 'test-local-' + Date.now() + '-xxxxxxxx';
  const me = api.publicId(joueur);
  const base = { joueur, nom: 'Essai local', email: 'essai@example.org' };
  await call('preflight', 'OPTIONS', undefined, 204);
  await call('first score', 'POST', { ...base, niveau: 'p2', ms: 20000, etoiles: 2, clics: 1 }, 200);
  await call('worse score kept old', 'POST', { ...base, niveau: 'p2', ms: 25000, etoiles: 2, clics: 0 }, 200);
  await call('better score', 'POST', { ...base, niveau: 'p2', ms: 18000, etoiles: 3, clics: 0 }, 200);
  await call('second level', 'POST', { ...base, niveau: 'd1', ms: 30000, etoiles: 2, clics: 0 }, 200);
  await call('invalid score', 'POST', { joueur, niveau: 'zz', ms: 5, etoiles: 9, clics: 0 }, 400);
  await call('invalid email', 'POST', { ...base, email: 'pas-un-mail', niveau: 'p1', ms: 9000, etoiles: 1, clics: 0 }, 400);
  await call('other site refused', 'GET', undefined, 403, 'https://evil.example');
  await call('rename', 'POST', { action: 'profil', joueur, nom: 'Renommé', email: '' }, 200);
  const list = await call('list', 'GET', undefined, 200);
  const mine = list.scores.filter((s) => s.id === me);
  const leak = JSON.stringify(list).includes(joueur) || JSON.stringify(list).includes('@');
  console.log(`${mine.length === 2 && mine.every((s) => s.nom === 'Renommé') && !leak ? 'ok  ' : 'FAIL'} list has my 2 rows, renamed, no player id or email`);
  if (!(mine.length === 2 && !leak)) failed++;
  await call('quit', 'POST', { action: 'quitter', joueur }, 200);
  const after = await call('list after quit', 'GET', undefined, 200);
  const gone = !after.scores.some((s) => s.id === me);
  console.log(`${gone ? 'ok  ' : 'FAIL'} my rows are gone`);
  if (!gone) failed++;
  process.exit(failed ? 1 : 0);
})();
