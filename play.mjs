// Opens the built game in the default browser (npm run play builds it first).
//   npm run play            the home page
//   npm run play -- 8       level 8 at once, even locked (or by its id: d5)
//   npm run play -- 8 10    level 8 from its mission 10
// A test run's result is not saved. The settings go inside a copy of the page
// (out/play.html), not in the address: some browsers, like Flatpak ones, drop
// what follows a # when opening a local file.
import { exec } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { pathToFileURL } from 'url';

// Levels in the order of the game, with their number of missions, read from the levels file.
const src = readFileSync('src/levels.ts', 'utf8');
const ids = [...src.matchAll(/^\s*id: '([pd]\d)'/gm)].map((m) => m[1]);
const [arg, missionArg] = process.argv.slice(2);
const id = !arg ? '' : /^\d+$/.test(arg) ? ids[+arg - 1] : ids.includes(arg) ? arg : undefined;
if (id === undefined) {
  console.error(`Unknown level: ${arg}. Use its number (1 to ${ids.length}) or its id:`);
  ids.forEach((x, i) => console.error(`  ${i + 1}  ${x}`));
  process.exit(1);
}
const mission = missionArg ? +missionArg : 1;
if (!Number.isInteger(mission) || mission < 1) { console.error(`Unknown mission: ${missionArg}. Use its number, from 1.`); process.exit(1); }

const start = id ? `<script>window.__PLAY__ = ${JSON.stringify({ level: id, mission: mission - 1 })};</script>` : '';
writeFileSync('out/play.html', readFileSync('out/test.html', 'utf8').replace('<div id="root">', `${start}<div id="root">`));
const url = pathToFileURL(resolve('out/play.html')).href;
const opener = { darwin: 'open', win32: 'start ""' }[process.platform] || 'xdg-open';
exec(`${opener} "${url}"`, (err) => {
  if (err) { console.error(`Could not open the browser. Open this file by hand: ${url}`); process.exitCode = 1; }
});
console.log(`Opening ${url}${id ? ` (level ${ids.indexOf(id) + 1}, mission ${mission})` : ''}`);
