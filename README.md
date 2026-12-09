# The mouse is lava

A game to learn the keyboard shortcuts of [Docs](https://github.com/suitenumerique/docs), played in the real Docs editor (BlockNote 0.57, Mantine 9.8, React 19.3.1, French or English dictionary, the same table options and the same `/` menu).

The mouse works, but every click costs 5 seconds. The keyboard is free.

## What's inside

- **Two tracks**, both open from the start, with their levels unlocked in order:
  - **Universal shortcuts** (4 levels): the shortcuts that work in almost every editor (move around, select, format, fix);
  - **Docs shortcuts** (4 levels): the ones specific to Docs and BlockNote (structure, blocks, `/` commands and emojis, then a small presentation: dividers, columns, an image, and presentation mode).
- **Stars** for each level: one for finishing, one for no mouse click, one for beating the reference time.
- **Random challenge**: one mission drawn at random from each level, at every game. Easier missions on the levels not played yet, harder ones on the levels finished with 3 stars. The result is a 🟩 🟨 🟥 grid and a personal best.
- **Shared leaderboard**, offered after the first level: optional nickname, optional email to receive the prizes (never shown), ranked by levels finished, then total time. Players can join it, change their profile or leave it from the home page. It only works on the published page (and `localhost`); opened as a local file, the game keeps its scores in the browser.
- **Anonymous statistics** with PostHog (project 251482, hosted in Europe): page views, games started, finished or quit (level, time, clicks, stars), leaderboard, shares. No cookie or browser storage, no session recording; the nickname in challenge links (after `#`) is removed from addresses. Only active on an `https` page outside `localhost`, so never during the tests.
- **In French and English**: the browser's language decides (French for any `fr-*`, English otherwise), the "English / Français" link in the header changes it and remembers the choice, and `?lang=fr` or `?lang=en` forces it. Every PostHog event carries the language (`lang`).
- An image **badge** and a **challenge link** (`#defi-<name>-<level | tout>-<seconds>`) to share. The link format is the same in both languages.

Each mission checks the state of the editor, not the method: keyboard, Markdown, the `/` menu or the mouse, everything counts, only the time changes.

## Commands

```bash
npm install
```

```bash
npm run build
```

```bash
npm run play
```

Builds the game and opens it in the default browser, to try a change.
Add a level, by its number or its id, to start it at once, even locked: `npm run play -- 8` (or `npm run play -- d5`). Add a mission number to start there: `npm run play -- 8 10`. The result of such a test run is not saved.

`out/site/index.html` is the page published on GitHub Pages: the `.github/workflows/pages.yml` workflow builds and publishes it on every push to `main` (once: Settings → Pages → Source "GitHub Actions").

`out/souris-lave.html` is the same standalone page (about 2.5 MB, everything embedded, fonts included) to publish as a claude.ai artifact. For challenge links to point to the published page, pass its address to the build:

```bash
SHARE_URL=https://claude.ai/artifact/… npm run build
```

```bash
npm test
```

The tests play every level and the random challenge with the keyboard in Chromium (Playwright), in French then in English. Node 20 or later is required.

```bash
node tests/leaderboard.cjs
```

Tests the leaderboard against the real function and the real Grist document (serves `out/site` on `localhost:8000`): first level, joining, ranking, leaving. The test deletes its rows when it is done.

## Code layout

| File | Role |
|---|---|
| `src/levels.ts` | Levels and missions: starting content, cursor position, hint, check |
| `src/i18n.ts` | Language of the page (French or English) and `t(fr, en)`, which picks the text |
| `src/main.tsx` | Screens, timer, penalties, random challenge, badges, BlockNote editor set up like Docs |
| `src/analytics.ts` | Anonymous PostHog statistics: settings and list of events |
| `src/present.tsx` | The document's "…" menu and a simple presentation mode (one slide per part between dividers), for the last Docs level |
| `src/leaderboard.tsx` | Shared leaderboard: offer after the first level, form, table, API calls |
| `api/` | Leaderboard API: a Scaleway function between the game and Grist, which holds the Grist key (see `api/README.md`) |
| `src/comments.ts` | In-memory comment threads, kept for the "Comment" level, removed for now |
| `build.mjs` | esbuild bundle into a single HTML page |
