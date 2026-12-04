// Builds the game into one self-contained HTML page (out/souris-lave.html),
// ready to publish as a claude.ai artifact, out/site/index.html for GitHub
// Pages, and out/test.html for the tests.
// SHARE_URL (optional) is the public address used in challenge links.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';

const shareUrl = process.env.SHARE_URL || '';

// Keep the French and English emoji data only: the game is in French and
// English, and the other languages would add about 4 MB.
const onlyFrEmoji = {
  name: 'only-fr-emoji',
  setup(b) {
    b.onResolve({ filter: /^\.\/(ar|de|es|fa|he|hr|is|it|ja|ko|nb|nl|pl|pt|ru|sk|tr|uk|uz|vi|zh|zh-hant)-[A-Za-z0-9_-]+\.js$/ }, (a) =>
      a.importer.includes('@blocknote/core/dist') ? { path: a.path, namespace: 'stub' } : undefined);
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export default {};', loader: 'js' }));
  },
};

await build({
  plugins: [onlyFrEmoji],
  entryPoints: ['src/main.tsx'], bundle: true, minify: true, format: 'iife', outdir: 'out/build',
  jsx: 'automatic', target: ['es2020'], legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' },
  logLevel: 'warning',
});

const js = readFileSync('out/build/main.js', 'utf8').replace(/<\/script/gi, '<\\/script');
// LaSuite UI kit dark theme: only its token block (CSS variables) from @gouvfr-lasuite/ui-components,
// not the 650 KB of component styles. The page turns it on with the class cunningham-theme--dark on <html>,
// set by a script because the artifact host writes its own <html>.
const kit = readFileSync('node_modules/@gouvfr-lasuite/ui-components/dist/style.css', 'utf8');
const darkAt = kit.indexOf('.cunningham-theme--dark{');
if (darkAt < 0) throw new Error('UI kit: no .cunningham-theme--dark block in style.css');
const darkTokens = kit.slice(darkAt, kit.indexOf('}', darkAt) + 1);
const css = (darkTokens + '\n' + readFileSync('out/build/main.css', 'utf8')).replace(/<\/style/gi, '<\\/style');
// The artifact host wraps the page in its own <html>/<head>/<body> skeleton.
const favicon = `data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🌋</text></svg>")}`;
const page = `<title>La souris, c’est de la lave</title>
<link rel="icon" href="${favicon}">
<meta name="claude:viewport-fit-sides" content="cover">
<style>${css}</style>
<script>document.documentElement.classList.add("cunningham-theme--dark");</script>
<div id="root"></div>
<script>window.__SHARE_URL__ = ${JSON.stringify(shareUrl)};</script>
<script>${js}</script>
`;
mkdirSync('out', { recursive: true });
writeFileSync('out/souris-lave.html', page);
// A complete HTML document, for the tests and for static hosting (GitHub Pages).
const full = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${page}</body></html>`;
writeFileSync('out/test.html', full);
mkdirSync('out/site', { recursive: true });
writeFileSync('out/site/index.html', full);
console.log(`out/souris-lave.html: ${(page.length / 1e6).toFixed(2)} MB`);
