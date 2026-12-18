import '@blocknote/mantine/style.css';
import './fonts.css';
import './game.css';
import docsLogo from './logo-docs-white.svg';
import { track } from './analytics';
import { LANG, plural, switchLang, t } from './i18n';

import { BlockNoteSchema, combineByGroup } from '@blocknote/core';
import { en as enDictionary, fr as frDictionary } from '@blocknote/core/locales';
import { filterSuggestionItems } from '@blocknote/core/extensions';
import { BlockNoteView } from '@blocknote/mantine';
import { CommentsExtension } from '@blocknote/core/comments';
import { getMultiColumnSlashMenuItems, locales as multiColumnLocales, multiColumnDropCursor, withMultiColumn } from '@blocknote/xl-multi-column';
import {
  DefaultReactSuggestionItem,
  FloatingComposerController,
  FloatingThreadController,
  SideMenu,
  SideMenuController,
  SideMenuProps,
  SuggestionMenuController,
  getDefaultReactSlashMenuItems,
  useCreateBlockNote,
} from '@blocknote/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { AboutModal } from './about';
import { DocMenu, Presentation, slidesOf } from './present';
import { CAMILLE, LocalThreadStore, ME, avatar } from './comments';
import { blockSpecs, docsDragHandleMenu, inlineContentSpecs, linkDocSlashItem, pasteHandler, subDocsSlashItem } from './docslinks';
import { FIND_REPLACE_CLASS, FindReplace, findAndReplaceExtension } from './findreplace';
import { Board, JoinForm, JoinModal, LeaderboardModal, Membership, ONLINE, join, leave, loadMembership, saveMembership, sendScore, updateProfile, useBoard } from './leaderboard';
import { LEVELS, Level, Mission, Option, TRACKS, TrackId, isMac } from './levels';

// ---------- Constants ----------
const SHARE_URL = (window as any).__SHARE_URL__ || '';
// Set by `npm run play -- <level> [mission]` only: start that level at once, at that mission.
const DEV_START = (window as any).__PLAY__ as { level: string; mission: number } | undefined;
const GAME_NAME = t('La souris, c’est de la lave', 'The mouse is lava');
const PENALTY_MS = 5000;
const HINT_DELAY = 4000;
const DOCS_URL = t('https://docs.numerique.gouv.fr/docs/335e43b5-9e16-4798-a0b4-912e44c7135e/', 'https://github.com/suitenumerique/docs');
const LIST_URL = t('https://docs.numerique.gouv.fr/docs/f6bd1ef8-68ed-4561-9331-c56f9ce157ee/', 'https://docs.numerique.gouv.fr/docs/1ad7524d-0540-483a-b980-7ea01a3fbe76/');
const LABEL: Record<string, string> = {
  Mod: isMac ? '⌘' : 'Ctrl', Alt: isMac ? '⌥' : 'Alt', Shift: isMac ? '⇧' : t('Maj', 'Shift'),
  Enter: t('Entrée', 'Enter'), Space: t('Espace', 'Space'), Home: t('Début', 'Home'), End: t('Fin', 'End'), Tab: 'Tab ⇥',
  Escape: t('Échap', 'Esc'),
};
// A taste of the shortcuts of Docs on the home page, before the full list: each set of four
// mixes two simple ones and two advanced ones, drawn in a new order at every visit.
type WarmUp = { keys: string[]; does: string };
const WARM_SIMPLE: WarmUp[] = [
  { keys: ['/'], does: t('Ouvrir le menu des commandes', 'Open the command menu') },
  { keys: ['@'], does: t('Mentionner quelqu’un ou lier un doc', 'Mention someone or link a doc') },
  { keys: ['#', 'Space'], does: t('Créer un titre', 'Start a heading') },
  { keys: ['-', 'Space'], does: t('Commencer une liste à puces', 'Start a bulleted list') },
  { keys: [':'], does: t('Insérer un émoji, par son nom en anglais', 'Insert an emoji, by its name') },
  { keys: ['---'], does: t('Insérer un diviseur', 'Insert a divider') },
];
const WARM_ADVANCED: WarmUp[] = [
  { keys: ['Mod', 'Shift', '↓'], does: t('Descendre un bloc', 'Move a block down') },
  { keys: ['Mod', 'Alt', 'P'], does: t('Lancer la présentation', 'Start the presentation') },
  { keys: ['Mod', 'Alt', '1'], does: t('Transformer la ligne en titre 1', 'Turn the line into a heading 1') },
  { keys: ['Mod', 'Shift', '9'], does: t('Transformer la ligne en case à cocher', 'Turn the line into a checkbox') },
  { keys: ['Mod', 'Shift', 'S'], does: t('Barrer le texte', 'Strike through the text') },
  { keys: ['Mod', 'E'], does: t('Formater en code', 'Format as code') },
  { keys: ['Mod', 'F'], does: t('Chercher dans le doc', 'Search the doc') },
];
const shuffled = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const WARM_ORDER = { simple: shuffled(WARM_SIMPLE), advanced: shuffled(WARM_ADVANCED) };
/** The n-th set of four: two simple shortcuts, then two advanced ones, going round each list. */
const warmUpSet = (n: number) => [
  ...[0, 1].map((i) => WARM_ORDER.simple[(n * 2 + i) % WARM_ORDER.simple.length]),
  ...[0, 1].map((i) => WARM_ORDER.advanced[(n * 2 + i) % WARM_ORDER.advanced.length]),
];
const TOTAL_STARS = LEVELS.length * 3;
// The share messages: what the player just learned, what the game is, and a dare to the colleague.
const LEARNED: Record<string, string> = {
  p1: t('à me déplacer dans un document Docs', 'to move around a Docs document'),
  p2: t('à sélectionner du texte dans Docs', 'to select text in Docs'),
  p3: t('à mettre du texte en forme dans Docs', 'to format text in Docs'),
  p4: t('à corriger un texte dans Docs (effacer, annuler, couper-coller)', 'to fix text in Docs (delete, undo, cut and paste)'),
  d1: t('à structurer un document Docs (titres, listes, cases à cocher)', 'to structure a Docs document (headings, lists, checkboxes)'),
  d2: t('à déplacer les blocs d’un document Docs', 'to move the blocks of a Docs document around'),
  d3: t('à utiliser les commandes de Docs (menu /, tableaux, code)', 'to use the commands of Docs (the / menu, tables, code)'),
  d5: t('à monter une présentation dans Docs (diviseurs, colonnes, image)', 'to build a presentation in Docs (dividers, columns, images)'),
  d6: t('à mentionner, lier, commenter et chercher-remplacer dans Docs', 'to mention, link, comment and find and replace in Docs'),
};
const SHARE_PITCH = t(
  `C’est « ${GAME_NAME} », un mini-jeu de 2 minutes pour apprendre les raccourcis clavier de Docs.`,
  `It’s “${GAME_NAME}”, a 2-minute mini-game to learn the keyboard shortcuts of Docs.`,
);
const SHARE_PITCH_ALL = t(
  `C’est « ${GAME_NAME} », un mini-jeu où la souris est interdite.`,
  `It’s “${GAME_NAME}”, a mini-game where the mouse is off limits.`,
);
const SHARE_DARE = t('Je te mets au défi de faire mieux', 'I challenge you to beat me');
// Words used in several places.
const RANDOM = t('Défi aléatoire', 'Random challenge');
const CHALLENGE = t('Défi clavier Docs', 'Docs keyboard challenge');
const LEADERBOARD = t('Classement', 'Leaderboard');
const JOIN = t('Rejoindre le classement', 'Join the leaderboard');
const FINAL_BADGE = t('Voir mon badge final', 'See my final badge');
const ALL_LEVELS = t('Tous les niveaux', 'All levels');
const STARS = t('étoiles', 'stars');
const SCORES_LOCAL = t('Vos scores restent dans ce navigateur tant que vous ne rejoignez pas le classement.', 'Your scores stay in this browser until you join the leaderboard.');
// The kept score is the one with the most stars, then the shortest time (see finish, and better() in api/handler.js).
const REPLAY_WHY = t(
  'Seul votre meilleur score est gardé : les étoiles d’abord, puis le temps. C’est en répétant que les raccourcis deviennent des réflexes, et mieux les maîtriser, c’est grimper au classement.',
  'Only your best score is kept: stars first, then time. Repetition turns shortcuts into reflexes, and the better you know them, the higher you climb on the leaderboard.',
);
const QUIT_TITLE = t('Quitter (Échap)', 'Quit (Esc)');
const QUIT_LABEL = t('Quitter et revenir à l’accueil', 'Quit and go back to the home page');
const TIERS = [
  { min: TOTAL_STARS, emoji: '👑', name: t('Zéro souris', 'Zero mouse'), line: t('Le clavier vous obéit au doigt et à l’œil.', 'The keyboard obeys your every command.') },
  { min: Math.ceil(TOTAL_STARS * 0.75), emoji: '🥷', name: t('Ninja du raccourci', 'Shortcut ninja'), line: t('Rapide, précis, silencieux.', 'Fast, precise, silent.') },
  { min: Math.ceil(TOTAL_STARS * 0.5), emoji: '⚡', name: t('Clavier agile', 'Nimble fingers'), line: t('Encore quelques étoiles et vous passez ninja.', 'A few more stars and you become a ninja.') },
  { min: 0, emoji: '🐢', name: t('Mulot en formation', 'Mouse in training'), line: t('Rejouez un niveau : la deuxième partie va deux fois plus vite.', 'Replay a level: the second run goes twice as fast.') },
];

// Mirrors the Docs editor: default BlockNote blocks plus columns, Docs' mentions and links,
// the dictionary of the page's language, the same table options, and a / menu
// without headings 4 to 6 but with "Link a doc" and "Sub-docs". Comments take mentions too.
const schema = withMultiColumn(BlockNoteSchema.create({ blockSpecs, inlineContentSpecs }));
const commentSchema = BlockNoteSchema.create({ inlineContentSpecs });
const TABLES = { splitCells: true, cellBackgroundColor: true, cellTextColor: true, headers: true };

// ---------- Utils ----------
const store = {
  get<T>(k: string): T | null { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// 'anonyme' stays the slug of a nameless player in both languages, so challenge links work in both.
const slug = (s: string) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'anonyme';
const unslug = (s: string) => s.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
function fmt(ms: number) {
  const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60), sec = s - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, '0').replace('.', t(',', '.'))}`;
}
const fmtShort = (ms: number) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const starStr = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
// Stars as screen readers should say them.
const starsLabel = (n: number) => t(`${n} étoile${plural(n)} sur 3`, `${n} star${plural(n)} out of 3`);
const StarsImg = ({ n }: { n: number }) => <span role="img" aria-label={starsLabel(n)}>{starStr(n)}</span>;
const clicksText = (n: number) => t(`${n} clic${plural(n)} de souris`, `${n} mouse click${plural(n)}`);
const starEmoji = (n: number) => '⭐'.repeat(n) || '—';
// Speed against the reference time: a leopard at or under it without any mouse
// click, a rabbit up to one and a half times it, a turtle beyond.
const SPEEDS = [
  { max: 1, emoji: '🐆', name: t('Léopard', 'Leopard'), line: t('Rapide comme un léopard', 'Fast as a leopard') },
  { max: 1.5, emoji: '🐇', name: t('Lapin', 'Rabbit'), line: t('Vif comme un lapin', 'Quick as a rabbit') },
  { max: Infinity, emoji: '🐢', name: t('Tortue', 'Turtle'), line: t('Tranquille comme une tortue', 'Easy-going as a turtle') },
];
const speedOf = (ms: number, parMs: number, clicks: number) => SPEEDS.find((s) => ms <= parMs * s.max && !(s.max === 1 && clicks > 0))!;
const stampOf = (s: (typeof SPEEDS)[number]) => `${s.emoji} ${s.name.toUpperCase()}`;
function starsFor(ms: number, clicks: number, par: number) {
  return 1 + (clicks === 0 ? 1 : 0) + (ms <= par * 1000 ? 1 : 0);
}

type Result = { ms: number; clicks: number; stars: number };
/** Best result per level, keyed by level id (p1…p4, d1…d4). */
type Results = Record<string, Result>;
const resultOf = (results: Results, i: number) => results[LEVELS[i].id];
const levelIndex = (id: string) => LEVELS.findIndex((l) => l.id === id);
// Before the two tracks, levels were numbered 0 to 6. Old level 4 mixed
// moving blocks (now "Blocs") with undo and cut-paste (now "Corriger").
const LEGACY: string[][] = [['p1'], ['p2'], ['p3'], ['d1'], ['d2', 'p4'], ['d3'], ['d4']];
function loadResults(): Results {
  const now = store.get<Results>('lave3.results');
  if (now) return now;
  const old = store.get<Record<number, Result>>('lave2.results') || {};
  const out: Results = {};
  Object.entries(old).forEach(([k, r]) => (LEGACY[+k] || []).forEach((id) => { out[id] = r; }));
  if (Object.keys(out).length) store.set('lave3.results', out);
  return out;
}
// Challenge links: #defi-<name>-<level id | tout>-<seconds or stars>.
// Old links name a level by its old number (0 to 6).
type Defi = { name: string; level: number | 'tout'; secs: number } | null;
function readDefi(): Defi {
  const m = /^#defi-([a-z0-9-]+?)-([pd]\d|\d|tout)-(\d{1,4})$/.exec(location.hash);
  if (!m) return null;
  const lv = /^[pd]\d$/.test(m[2]) ? levelIndex(m[2]) : /^\d$/.test(m[2]) ? levelIndex(LEGACY[+m[2]]?.[0] || '') : 'tout' as const;
  if (lv === -1) return null;
  return { name: m[1] === 'anonyme' ? t('Quelqu’un', 'Someone') : unslug(m[1]), level: lv, secs: +m[3] };
}
const baseUrl = () => SHARE_URL || location.href.split('#')[0];

// ---------- Small UI pieces ----------
function Keys({ opts }: { opts: Option[] }) {
  return (
    <span className="keys">
      {opts.map((opt, i) => (
        <span className="combo-wrap" key={i}>
          {i > 0 && <span className="or">{t('ou', 'or')}</span>}
          <span className="combo">
            {opt.seq.map((combo, j) => (
              <span className="combo" key={j}>
                {j > 0 && <span className="then">{t('puis', 'then')}</span>}
                {combo.map((k, n) => (
                  <span className="combo" key={n}>
                    {n > 0 && <span className="plus">+</span>}
                    <kbd>{LABEL[k] || k}</kbd>
                  </span>
                ))}
              </span>
            ))}
          </span>
          {opt.note && <span className="note">({opt.note})</span>}
        </span>
      ))}
    </span>
  );
}

// ---------- Lava ----------
const LAYERS = [
  { c: '#b51f3d', amp: 11, len: 300, sp: 0.5, off: 0 },
  { c: '#e8364f', amp: 9, len: 210, sp: -0.8, off: 10 },
  { c: '#ff7a1a', amp: 7, len: 150, sp: 1.1, off: 22 },
  { c: '#ffb52e', amp: 4, len: 90, sp: -1.6, off: 36 },
];
type Layer = (typeof LAYERS)[number];
// Height of a wave layer at x (canvas pixels), around its rest line y0.
const waveY = (L: Layer, x: number, y0: number, t: number, dpr: number) => y0
  + Math.sin((x / (L.len * dpr)) * Math.PI * 2 + t * L.sp * 2) * L.amp * dpr
  + Math.sin(x / (L.len * 0.37 * dpr) + t * L.sp) * L.amp * 0.4 * dpr;
// Mice adrift on the lava: they ride the second layer, so the layers in
// front cover their bottom half. Each has its own drift speed, size and bob.
const MICE = [
  { at: 0.08, sp: 9, size: 26, bob: 0 },
  { at: 0.3, sp: -6, size: 22, bob: 1.7 },
  { at: 0.52, sp: 12, size: 28, bob: 3.1 },
  { at: 0.74, sp: -9, size: 24, bob: 4.4 },
  { at: 0.93, sp: 7, size: 21, bob: 5.6 },
];
const MOUSE_LAYER = 1;
// The mouse emoji drawn once per size: drawing color emoji text every frame is slow.
function mouseSprite(size: number) {
  const pad = Math.ceil(size * 0.3), c = document.createElement('canvas');
  c.width = c.height = size + pad * 2;
  const x = c.getContext('2d')!;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `${size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  x.fillText('🖱️', c.width / 2, c.height / 2);
  return c;
}
function Lava({ level }: { level: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const target = useRef(level);
  const wake = useRef<() => void>(() => {});
  target.current = level;
  useEffect(() => { wake.current(); }, [level]);
  useEffect(() => {
    const cv = ref.current!, cx = cv.getContext('2d')!;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let dpr = 1, cur = target.current, raf = 0, sprites: HTMLCanvasElement[] = [];
    const size = () => {
      dpr = Math.min(1.5, devicePixelRatio || 1); cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(300 * dpr);
      sprites = MICE.map((m) => mouseSprite(Math.round(m.size * dpr)));
      wake.current();
    };
    // On a narrow screen, fewer mice, so they do not crowd.
    const drawMice = (L: Layer, y0: number, w: number, t: number) => {
      const shown = Math.max(2, Math.min(MICE.length, Math.round(w / dpr / 260)));
      const span = w + 80 * dpr;
      for (let i = 0; i < shown; i++) {
        const m = MICE[i], s = sprites[i];
        const x = ((((m.at * span + t * m.sp * dpr) % span) + span) % span) - 40 * dpr;
        const y = waveY(L, x, y0, t, dpr);
        const slope = Math.atan2(waveY(L, x + 6 * dpr, y0, t, dpr) - waveY(L, x - 6 * dpr, y0, t, dpr), 12 * dpr);
        cx.setTransform(1, 0, 0, 1, x, y - m.size * 0.18 * dpr + Math.sin(t * 1.3 + m.bob) * 2 * dpr);
        cx.rotate(slope + Math.sin(t * 0.9 + m.bob) * 0.12);
        cx.drawImage(s, -s.width / 2, -s.height / 2);
      }
      cx.setTransform(1, 0, 0, 1, 0, 0);
    };
    // With reduced motion the lava stands still: it is drawn only while its level moves.
    // It also stops while the tab is hidden. The slow waves need no more than 30 frames a second.
    let last = 0;
    const draw = (now: number) => {
      raf = 0;
      if (document.hidden) { last = 0; return; }
      const reduce = motion.matches;
      if (last && now - last < 30) { raf = requestAnimationFrame(draw); return; }
      const dt = last ? Math.min(100, now - last) : 16.7;
      last = now;
      cur += (target.current - cur) * (1 - Math.pow(0.94, dt / 16.7));
      if (Math.abs(target.current - cur) < 0.3) cur = target.current;
      const w = cv.width, h = cv.height, t = reduce ? 0 : now / 1000, top = h - cur * dpr;
      cx.clearRect(0, 0, w, h);
      const g = cx.createLinearGradient(0, top - 90 * dpr, 0, top);
      g.addColorStop(0, 'rgba(255,122,26,0)'); g.addColorStop(1, 'rgba(255,122,26,.3)');
      cx.fillStyle = g; cx.fillRect(0, top - 90 * dpr, w, 90 * dpr);
      LAYERS.forEach((L, i) => {
        const y0 = top + L.off * dpr;
        cx.beginPath(); cx.moveTo(0, h);
        for (let x = 0; x <= w + 8 * dpr; x += 8 * dpr) cx.lineTo(x, waveY(L, x, y0, t, dpr));
        cx.lineTo(w, h); cx.closePath(); cx.fillStyle = L.c; cx.fill();
        if (i === MOUSE_LAYER) drawMice(L, y0, w, t);
      });
      if (!reduce || cur !== target.current) raf = requestAnimationFrame(draw);
    };
    wake.current = () => { if (!raf) raf = requestAnimationFrame(draw); };
    size();
    addEventListener('resize', size);
    document.addEventListener('visibilitychange', wake.current);
    motion.addEventListener('change', wake.current);
    return () => {
      cancelAnimationFrame(raf); removeEventListener('resize', size);
      document.removeEventListener('visibilitychange', wake.current);
      motion.removeEventListener('change', wake.current);
      wake.current = () => {};
    };
  }, []);
  return <canvas id="lava" ref={ref} aria-hidden="true" />;
}

// ---------- Mission editor (real BlockNote) ----------
// The French dictionary advertises Mod+Shift+X for strikethrough, but the
// actual Tiptap shortcut is Mod+Shift+S (the English one has it right).
const DICTIONARY = LANG === 'en' ? { ...enDictionary, multi_column: multiColumnLocales.en } : {
  ...frDictionary,
  multi_column: multiColumnLocales.fr,
  formatting_toolbar: {
    ...frDictionary.formatting_toolbar,
    strike: { ...frDictionary.formatting_toolbar.strike, secondary_tooltip: 'Mod+Shift+S' },
  },
};
// The game has no server: an uploaded image stays in the browser.
const uploadFile = async (file: File) => URL.createObjectURL(file);

type EditorProps = { mission: Mission; me: string; onDone: () => void; onSabotage: () => void; menuSlot: HTMLElement | null; onPresent: (slides: string[]) => void; onToast: (msg: string) => void };
function MissionEditor({ mission, me, onDone, onSabotage, menuSlot, onPresent, onToast }: EditorProps) {
  const store = useMemo(() => (mission.comments ? new LocalThreadStore() : null), [mission]);
  const editor = useCreateBlockNote({
    schema,
    dictionary: DICTIONARY,
    tables: TABLES,
    dropCursor: multiColumnDropCursor,
    uploadFile,
    initialContent: mission.doc,
    domAttributes: { blockContent: { dir: 'auto' } },
    pasteHandler,
    _tiptapOptions: { extensions: [findAndReplaceExtension] },
    extensions: store ? [CommentsExtension({
      threadStore: store,
      schema: commentSchema,
      resolveUsers: async (ids: string[]) => ids.map((uid) => (uid === CAMILLE
        ? { id: uid, username: 'Camille', avatarUrl: avatar('Camille', '#7a4fd6') }
        : { id: uid, username: me || t('Vous', 'You'), avatarUrl: avatar(me || t('V', 'Y'), '#3d4fe0') })),
    })] : [],
  });
  const ready = useRef(false);
  const done = useRef(false);
  const sabotaged = useRef(false);
  const presented = useRef(false);

  const check = useCallback(() => {
    if (!ready.current || done.current) return;
    try {
      if (mission.check(editor, { sabotaged: sabotaged.current, store, presented: presented.current })) { done.current = true; onDone(); }
    } catch { /* editor mid-update */ }
  }, [editor, mission, onDone, store]);

  // Presentation mode: Ctrl + Alt + P (Cmd + Option + P on a Mac) or the "…" menu.
  const present = useCallback(() => {
    if (presented.current) return;
    presented.current = true;
    onPresent(slidesOf(editor));
    check();
  }, [editor, onPresent, check]);
  useEffect(() => {
    if (!mission.present) return;
    const onKey = (e: KeyboardEvent) => {
      // Alt Gr counts as Alt: on Linux and Windows the browser does not report it as Alt.
      const alt = e.altKey || e.getModifierState('AltGraph');
      if ((e.ctrlKey || e.metaKey) && alt && e.code === 'KeyP') { e.preventDefault(); e.stopPropagation(); present(); }
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, [mission, present]);

  useEffect(() => (store ? store.subscribe(() => setTimeout(check)) : undefined), [store, check]);

  useEffect(() => {
    let t: number | undefined;
    const raf = requestAnimationFrame(() => {
      editor.focus();
      const seed = mission.comments?.seed;
      if (store && seed) {
        // Camille's thread, anchored on the given text like a real comment mark.
        const thread = store.seed(CAMILLE, seed.text);
        const v = editor.prosemirrorView;
        let range: { from: number; to: number } | null = null;
        v.state.doc.descendants((n: any, pos: number) => {
          if (range || !n.isTextblock) return !range;
          const i = n.textContent.indexOf(seed.anchor);
          if (i >= 0) range = { from: pos + 1 + i, to: pos + 1 + i + seed.anchor.length };
          return false;
        });
        if (range) {
          const r = range as { from: number; to: number };
          v.dispatch(v.state.tr.addMark(r.from, r.to, v.state.schema.marks.comment.create({ threadId: thread.id, orphan: false })));
        }
      }
      mission.setup(editor, { sabotaged: false, store });
      editor.prosemirrorView.focus();
      ready.current = true;
      if (mission.sabotage) {
        t = window.setTimeout(() => {
          mission.sabotage!(editor); sabotaged.current = true; onSabotage();
        }, 1300);
      }
    });
    return () => { cancelAnimationFrame(raf); clearTimeout(t); };
  }, [editor, mission, onSabotage, store]);

  const getItems = useCallback(async (query: string) => {
    const items = combineByGroup(getDefaultReactSlashMenuItems(editor).filter(
      (item) => !/^(toggle_)?heading_[4-6]$/.test((item as DefaultReactSuggestionItem & { key: string }).key),
    ), getMultiColumnSlashMenuItems(editor));
    return filterSuggestionItems([...items, linkDocSlashItem(editor), subDocsSlashItem(editor)], query);
  }, [editor]);
  // Docs' block menu, with "Copy link to block". Kept stable: a new component would remount the menu.
  const sideMenu = useMemo(() => {
    const DragHandleMenu = docsDragHandleMenu(onToast);
    return (props: SideMenuProps) => <SideMenu {...props} dragHandleMenu={DragHandleMenu} />;
  }, [onToast]);

  return (
    <>
      <BlockNoteView editor={editor} theme="light" slashMenu={false} sideMenu={false} comments={false} onChange={check} onSelectionChange={check}>
        <SuggestionMenuController triggerCharacter="/" getItems={getItems} />
        <SideMenuController sideMenu={sideMenu} />
        {mission.present && <DocMenu slot={menuSlot} onPresent={present} />}
        {store && <FloatingComposerController />}
        {store && <FloatingThreadController />}
      </BlockNoteView>
      <FindReplace editor={editor} />
    </>
  );
}

// ---------- Badge ----------
async function drawBadge(d: { kicker: string; title: string; name: string; line: string; emoji: string; stamp?: string }) {
  const W = 1200, H = 630, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  try {
    await Promise.all([
      document.fonts.load('800 80px "Inter"'), document.fonts.load('700 40px "Inter"'),
      document.fonts.load('700 34px "JetBrains Mono"'),
    ]);
  } catch { /* fallback fonts */ }
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#2a2531'); bg.addColorStop(1, '#141117');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  ([['#b51f3d', 128, 14, 330], ['#e8364f', 112, 11, 240], ['#ff7a1a', 96, 8, 170], ['#ffb52e', 82, 5, 110]] as const).forEach(([col, lvl, amp, len], i) => {
    x.beginPath(); x.moveTo(0, H);
    for (let px = 0; px <= W; px += 6) x.lineTo(px, H - lvl + Math.sin((px / len) * Math.PI * 2 + i) * amp);
    x.lineTo(W, H); x.closePath(); x.fillStyle = col; x.fill();
  });
  const cxm = 250, cym = 255, r = 150;
  const rg = x.createRadialGradient(cxm - 40, cym - 50, 20, cxm, cym, r);
  rg.addColorStop(0, '#ffd75e'); rg.addColorStop(0.55, '#ff7a1a'); rg.addColorStop(1, '#e8364f');
  x.shadowColor = 'rgba(255,122,26,.6)'; x.shadowBlur = 60;
  x.beginPath(); x.arc(cxm, cym, r, 0, Math.PI * 2); x.fillStyle = rg; x.fill();
  x.shadowBlur = 0;
  x.font = '150px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(d.emoji, cxm, cym + 8);
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  const tx = 460;
  x.fillStyle = '#aea7ba'; x.font = '700 24px "JetBrains Mono", monospace';
  x.fillText(d.kicker.toUpperCase(), tx, 150);
  let size = 80; x.fillStyle = '#f4f1f8';
  do { x.font = `800 ${size}px "Inter", sans-serif`; size -= 4; } while (x.measureText(d.title).width > W - tx - 60 && size > 36);
  x.fillText(d.title, tx, 240);
  x.fillStyle = '#ffc23a'; x.font = '700 42px "Inter", sans-serif';
  x.fillText(d.name.slice(0, 24), tx, 305);
  x.fillStyle = '#f4f1f8'; x.font = '700 34px "JetBrains Mono", monospace';
  x.fillText(d.line, tx, 365);
  if (d.stamp) {
    x.save(); x.translate(W - 170, 100); x.rotate(-0.18);
    x.strokeStyle = '#ffc23a'; x.lineWidth = 5; x.beginPath(); x.rect(-130, -40, 260, 80); x.stroke();
    x.fillStyle = '#ffc23a'; x.font = '800 30px "Inter", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(d.stamp, 0, 2); x.restore();
  }
  x.fillStyle = '#2a1206'; x.font = '700 24px "Inter", sans-serif'; x.textAlign = 'left';
  x.fillText(`${GAME_NAME} · ${new Date().toLocaleDateString(t('fr-FR', 'en-GB'))}`, 48, H - 34);
  return c;
}

// The way out to Docs: its documentation in French, its GitHub repository in English.
const DocsCta = ({ from, className = 'card-section' }: { from: 'home' | 'level' | 'random' | 'final'; className?: string }) => (
  <section className={`docs-cta ${className}`}>
    <h2>{t('Continuez à gagner du temps sur Docs, sans votre souris', 'Docs is open source')}</h2>
    <p className="small">{t(
      `Docs est l’éditeur collaboratif des agents publics : écrivez, structurez et partagez vos documents à plusieurs${from === 'home' ? '' : ', avec les raccourcis que vous venez d’apprendre'}.`,
      'Docs is the collaborative editor of French public servants, built in the open. Read its code, try it, or host your own.',
    )}</p>
    <a className="btn" href={DOCS_URL} target="_blank" rel="noopener" onClick={() => track('docs_cta_clicked', { from })}>
      {t('Découvrir Docs', 'See Docs on GitHub')} <span aria-hidden="true">↗</span><span className="sr-only">{t(' (nouvel onglet)', ' (new tab)')}</span>
    </a>
  </section>
);

// The message to share, with its copy button.
function ShareText({ text }: { text: string }) {
  const [status, setStatus] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const copyText = () => {
    const fallback = () => { ta.current?.focus(); ta.current?.select(); setStatus(t(`Le texte est sélectionné : copiez-le avec ${LABEL.Mod}+C.`, `The text is selected: copy it with ${LABEL.Mod}+C.`)); };
    try { navigator.clipboard.writeText(text).then(() => (track('share_message_copied'), setStatus(t('Message copié. Collez-le dans Tchap, LinkedIn ou un courriel.', 'Message copied. Paste it in Tchap, LinkedIn or an email.'))), fallback); } catch { fallback(); }
  };
  return (
    <div className="share">
      <label htmlFor="share-text">{t('Le message à partager, avec votre lien de défi', 'The message to share, with your challenge link')}</label>
      <textarea id="share-text" ref={ta} readOnly value={text} />
      <div className="row">
        <button className="btn ghost" type="button" onClick={copyText}>{t('Copier le message', 'Copy the message')}</button>
      </div>
      <p className="status" role="status">{status}</p>
    </div>
  );
}

// The button that copies the badge image, shown next to the badge.
function CopyBadge({ badge }: { badge: HTMLCanvasElement | null }) {
  const [status, setStatus] = useState('');
  if (!badge) return null;
  const copyImg = () => {
    const fail = () => setStatus(t('Copie d’image bloquée ici. Clic droit sur le badge › Copier l’image (là, la souris est autorisée 😉).', 'Copying images is blocked here. Right-click the badge › Copy image (the mouse is allowed for that 😉).'));
    if (!(window as any).ClipboardItem) { fail(); return; }
    try {
      const blob = new Promise<Blob>((res) => badge.toBlob((b) => res(b!), 'image/png'));
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => { track('badge_copied'); setStatus(t('Badge copié dans le presse-papiers.', 'Badge copied to the clipboard.')); }, fail);
    } catch { fail(); }
  };
  return (
    <div className="copy-badge">
      <button className="btn ghost" type="button" onClick={copyImg}>{t('Copier le badge', 'Copy the badge')}</button>
      <p className="status" role="status">{status}</p>
    </div>
  );
}


// ---------- Random challenge ----------
// One mission from each level, drawn again at every start. The draw follows the
// player's progress: easy missions for levels they have not played, any mission
// for levels with 1 or 2 stars, the harder ones for levels with 3 stars.
// Missions inside a level go from easiest to hardest.
type Picked = { level: number; index: number; mission: Mission };
function randomMissions(results: Results): Picked[] {
  const out: Picked[] = [];
  LEVELS.forEach((lv, level) => {
    const pool = lv.missions.map((mission, index) => ({ level, index, mission })).filter((p) => !p.mission.noRandom && !p.mission.comments);
    if (!pool.length) return;
    const stars = resultOf(results, level)?.stars || 0;
    const n = pool.length, half = Math.ceil(n / 2);
    const range = stars === 0 ? pool.slice(0, half) : stars === 3 ? pool.slice(n - half) : pool;
    out.push(range[Math.floor(Math.random() * range.length)]);
  });
  return out;
}
type RandomBest = { ms: number; grid: string };

// ---------- App ----------
type Screen = 'home' | 'countdown' | 'play' | 'result' | 'final';
type Run = { kind: 'level'; level: number } | { kind: 'random' };
type MissionLog = { clicks: number; hinted: boolean };
// What each square means, always shown on the game screen.
const SQUARES = { green: t('sans aide', 'no help'), yellow: t('avec l’indice', 'with the hint'), red: t('avec la souris', 'with the mouse') };
const SquareLegend = () => <p className="legend">🟩 {SQUARES.green} · 🟨 {SQUARES.yellow} · 🟥 {SQUARES.red}</p>;
const square = (m: MissionLog) => (m.clicks ? '🟥' : m.hinted ? '🟨' : '🟩');
// What a grid of squares says, for screen readers.
const squaresLabel = (grid: string) => {
  const n = (s: string) => grid.split(s).length - 1;
  return [[n('🟩'), SQUARES.green], [n('🟨'), SQUARES.yellow], [n('🟥'), SQUARES.red]]
    .filter(([c]) => c).map(([c, label]) => `${c} ${label}`).join(', ') || t('Aucune mission', 'No mission');
};
const missionLabel = (m: Mission) => (typeof m.text === 'function' ? t('Annuler la bêtise du chat', 'Undo the cat’s mischief') : m.text.replace(/\.$/, ''));
// Each track unlocks in order; both tracks are open from the start.
const prevInTrack = (i: number) => (i > 0 && LEVELS[i - 1].track === LEVELS[i].track ? i - 1 : -1);
// A level with a score stays open (scores carried over from the old levels).
const isUnlocked = (results: Results, i: number) => prevInTrack(i) < 0 || !!resultOf(results, prevInTrack(i)) || !!resultOf(results, i);
const trackLevels = (t: TrackId) => LEVELS.map((lv, i) => [lv, i] as [Level, number]).filter(([lv]) => lv.track === t);

const EDITOR_POPUPS = `.bn-suggestion-menu, .bn-toolbar, .bn-thread, .mantine-Popover-dropdown, .mantine-Menu-dropdown, [role="dialog"], .doc-menu-list, dialog[open], .${FIND_REPLACE_CLASS}`;

function App() {
  const [screen, setScreen] = useState<Screen>('home');
  // Players are not asked for a name any more; returning players keep the one they saved.
  const [name] = useState(() => store.get<string>('lave2.name') || '');
  const [results, setResults] = useState<Results>(loadResults);
  const [randomBest, setRandomBest] = useState<RandomBest | null>(() => store.get<RandomBest>('lave3.random'));
  const [picked, setPicked] = useState<Picked[]>([]);
  const [run, setRun] = useState<Run>({ kind: 'level', level: 0 });
  const [mi, setMi] = useState(0);
  const [count, setCount] = useState('3');
  const [clicks, setClicks] = useState(0);
  const [won, setWon] = useState(false);
  const [sabotaged, setSabotaged] = useState(false);
  const [toast, setToast] = useState<{ msg: string; id: number } | null>(null);
  const [flash, setFlash] = useState(0);
  const [shake, setShake] = useState(false);
  const [last, setLast] = useState<{ ms: number; clicks: number; stars: number; best: boolean; log: MissionLog[] } | null>(null);
  const [badge, setBadge] = useState<{ canvas: HTMLCanvasElement; url: string } | null>(null);
  useEffect(() => () => { if (badge) URL.revokeObjectURL(badge.url); }, [badge]);
  const defi = useMemo(readDefi, []);
  useEffect(() => { if (defi) track('challenge_link_opened', { level_id: defi.level === 'tout' ? 'tout' : LEVELS[defi.level].id }); }, [defi]);
  // Shared leaderboard: asked once, after the first level finished.
  const [member, setMember] = useState<Membership>(loadMembership);
  const profile = member && member !== 'out' ? member : null;
  const [joinOpen, setJoinOpen] = useState(false); // the form on the home page
  // The modal after the first finished level: asking, then the ranking once joined.
  const [modal, setModal] = useState<'ask' | 'joined' | null>(null);
  const [about, setAbout] = useState(false);
  const [warmUp, setWarmUp] = useState(0); // which set of warm-up shortcuts is shown
  const [deck, setDeck] = useState<string[] | null>(null); // the slides shown by the presentation mission
  const [menuSlot, setMenuSlot] = useState<HTMLElement | null>(null);
  const [boardOpen, setBoardOpen] = useState(false); // the leaderboard modal, from the header
  const openBoard = () => { track('leaderboard_opened'); setJoinOpen(false); setBoardOpen(true); void board.refresh(); };
  const board = useBoard(ONLINE, profile);
  const setMembership = (m: Membership) => { saveMembership(m); setMember(m); };
  const localScores = (r: Results) => Object.entries(r).map(([niveau, x]) => ({ niveau, ms: Math.round(x.ms), etoiles: x.stars, clics: x.clicks }));
  const onJoin = async (nom: string, email: string) => {
    if (!profile) synced.current = true; // joining sends every local score
    const p = profile ? await updateProfile(profile, nom, email) : await join(nom, email, localScores(results));
    if (!profile) track('leaderboard_joined', { with_email: !!email.trim() });
    setMembership(p); setJoinOpen(false);
    if (modal === 'ask') setModal('joined');
    void board.refresh();
  };
  // Scores that never reached the leaderboard (network down, level the function
  // did not know yet) are sent again, once per visit.
  const synced = useRef(false);
  useEffect(() => {
    if (synced.current || !profile || !board.myId || board.stale || !board.players) return;
    synced.current = true;
    const done = board.players.find((p) => p.id === board.myId)?.done || [];
    const missing = localScores(results).filter((s) => LEVELS.some((l) => l.id === s.niveau) && !done.includes(s.niveau));
    if (!missing.length) return;
    void (async () => {
      for (const s of missing) await sendScore(profile, s);
      await board.refresh();
    })();
  }, [profile, board.myId, board.stale, board.players]); // eslint-disable-line react-hooks/exhaustive-deps
  const onLeave = async () => {
    if (!profile || !confirm(t('Quitter le classement ? Votre pseudo, vos temps et votre e-mail seront supprimés du classement.', 'Leave the leaderboard? Your nickname, your times and your email will be removed from it.'))) return;
    try { await leave(profile); } catch { showToast(t('Le classement ne répond pas. Réessayez dans un moment.', 'The leaderboard is not responding. Try again in a moment.')); return; }
    track('leaderboard_left');
    setMembership('out'); setJoinOpen(false);
    void board.refresh();
  };

  const t0 = useRef(0);
  const missionStart = useRef(0);
  const penalty = useRef(0);
  const lastBurn = useRef(0);
  const clicksRef = useRef(0);
  const missionClicks = useRef(0);
  const hinted = useRef(false);
  const log = useRef<MissionLog[]>([]);
  const currentMission = useRef<Mission | undefined>(undefined);
  const timerEl = useRef<HTMLSpanElement>(null);
  const hintEl = useRef<HTMLDivElement>(null);
  // Pending countdown and next-mission timers, cleared when the player quits.
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  const level = run.kind === 'level' ? run.level : -1;
  const L = run.kind === 'level' ? LEVELS[run.level] : null;
  const missions: Mission[] = run.kind === 'level' ? LEVELS[run.level].missions : picked.map((p) => p.mission);
  const M = missions[mi];
  // Which mission this is, whatever the language (for the tests): level id and index in the level.
  const missionId = run.kind === 'level' ? `${LEVELS[run.level].id}-${mi}` : picked[mi] ? `${LEVELS[picked[mi].level].id}-${picked[mi].index}` : '';
  // Reference time of the run: a level's own, or each drawn mission's share of its level's.
  const parMs = run.kind === 'level' ? LEVELS[run.level].par * 1000 : picked.reduce((t, p) => t + (LEVELS[p.level].par * 1000) / LEVELS[p.level].missions.length, 0);
  currentMission.current = screen === 'play' ? M : undefined;
  const runTitle = run.kind === 'level' ? `${t('Niveau', 'Level')} ${run.level + 1} · ${LEVELS[run.level].title}` : RANDOM;
  const allDone = LEVELS.every((_, i) => resultOf(results, i));
  const starsIn = (idx: number[]) => idx.reduce((s, i) => s + (resultOf(results, i)?.stars || 0), 0);
  const totalStars = starsIn(LEVELS.map((_, i) => i));

  const showToast = useCallback((msg: string) => setToast({ msg, id: Date.now() }), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2200); return () => clearTimeout(t); }, [toast]);

  // Timer + hint visibility.
  useEffect(() => {
    if (screen !== 'play') return;
    let raf = 0, shownTime = '', shownHint: boolean | null = null;
    // Touch the page only when the tenth of a second or the hint changes.
    const tick = (now: number) => {
      const time = fmt(now - t0.current + penalty.current);
      if (timerEl.current && time !== shownTime) { timerEl.current.textContent = time; shownTime = time; }
      const show = now - missionStart.current > HINT_DELAY && !won && (!M?.sabotage || sabotaged);
      if (show) hinted.current = true;
      if (hintEl.current && show !== shownHint) { hintEl.current.classList.toggle('show', show); shownHint = show; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [screen, won, sabotaged, M]);

  // The mouse works, but every click costs 5 seconds, except the clicks
  // Docs has no keyboard path for yet (opening or creating a comment, the block menu).
  useEffect(() => {
    if (screen !== 'play') return;
    const lines = t(
      ['Aïe ! La souris, c’est de la lave.', 'Ça brûle ! Lâchez ce mulot.', 'Pas touche à la souris !', 'Le clavier, rien que le clavier.'],
      ['Ouch! The mouse is lava.', 'It burns! Let go of that rodent.', 'Hands off the mouse!', 'The keyboard, nothing but the keyboard.'],
    );
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const target = e.target as Element | null;
      if (target?.closest?.('.quit, .brand')) return;
      const m = currentMission.current;
      if ((m?.comments && target?.closest?.(`.bn-thread-mark, [aria-label="${DICTIONARY.formatting_toolbar.comment.tooltip}"]`))
        || (m?.freeClicks && target?.closest?.(m.freeClicks))) {
        showToast(t('🖱️ Clic offert : Docs n’a pas encore de raccourci pour ça.', '🖱️ Free click: Docs has no shortcut for this yet.'));
        return;
      }
      const now = performance.now();
      if (now - lastBurn.current < 700) return;
      lastBurn.current = now;
      penalty.current += PENALTY_MS;
      showToast(`🔥 ${lines[clicksRef.current % lines.length]} +5 s`);
      clicksRef.current += 1; missionClicks.current += 1;
      setClicks(clicksRef.current);
      setFlash((f) => f + 1);
      setShake(true); setTimeout(() => setShake(false), 400);
    };
    addEventListener('pointerdown', onDown, true);
    return () => removeEventListener('pointerdown', onDown, true);
  }, [screen]);

  // A test run (npm run play) may skip the lock and start mid-level; its result is not saved.
  const testRun = useRef(false);
  const start = (next: Run, from = 0, test = false) => {
    testRun.current = test;
    if (!test && next.kind === 'level' && !isUnlocked(results, next.level) && !(defi && defi.level === next.level)) {
      showToast(t(`🔒 Terminez d’abord le niveau ${prevInTrack(next.level) + 1}.`, `🔒 Finish level ${prevInTrack(next.level) + 1} first.`)); return;
    }
    if (next.kind === 'random') setPicked(randomMissions(results));
    track('game_started', { mode: next.kind, level_id: next.kind === 'level' ? LEVELS[next.level].id : null, from_challenge: !!defi });
    setRun(next); setMi(from); setClicks(0); clicksRef.current = 0; missionClicks.current = 0; hinted.current = false; log.current = [];
    penalty.current = 0; setWon(false); setSabotaged(false); setBadge(null); setModal(null);
    (document.activeElement as HTMLElement | null)?.blur?.();
    setCount('3'); setScreen('countdown');
    scrollTo(0, 0); // started from a card lower on the page: the mission must be in view
    const steps = ['3', '2', '1', t('Go !', 'Go!')];
    steps.forEach((s, i) => later(() => setCount(s), i * 600));
    later(() => { t0.current = performance.now(); missionStart.current = t0.current; setScreen('play'); }, steps.length * 600);
  };

  const finish = useCallback(() => {
    const ms = performance.now() - t0.current + penalty.current;
    const c = clicksRef.current;
    if (testRun.current) {
      setLast({ ms, clicks: c, stars: run.kind === 'level' ? starsFor(ms, c, LEVELS[run.level].par) : 0, best: false, log: log.current });
    } else if (run.kind === 'level') {
      const stars = starsFor(ms, c, LEVELS[run.level].par);
      const id = LEVELS[run.level].id;
      const old = results[id];
      const better = !old || stars > old.stars || (stars === old.stars && ms < old.ms);
      const next = better ? { ...results, [id]: { ms, clicks: c, stars } } : results;
      store.set('lave3.results', next); setResults(next);
      setLast({ ms, clicks: c, stars, best: better, log: log.current });
      track('game_completed', { mode: 'level', level_id: id, duration_ms: Math.round(ms), mouse_clicks: c, stars, personal_best: better });
      if (ONLINE && member === null) later(() => setModal('ask'), 900);
      if (profile && better && ONLINE) void sendScore(profile, { niveau: id, ms: Math.round(ms), etoiles: stars, clics: c }).then(() => board.refresh());
    } else {
      const best = !randomBest || ms < randomBest.ms;
      if (best) {
        const b = { ms, grid: log.current.map(square).join('') };
        store.set('lave3.random', b); setRandomBest(b);
      }
      setLast({ ms, clicks: c, stars: 0, best, log: log.current });
      track('game_completed', { mode: 'random', level_id: null, duration_ms: Math.round(ms), mouse_clicks: c, stars: null, personal_best: best });
    }
    setScreen('result');
  }, [run, results, randomBest, profile, member]); // eslint-disable-line react-hooks/exhaustive-deps

  const onDone = useCallback(() => {
    log.current = [...log.current, { clicks: missionClicks.current, hinted: hinted.current }];
    setWon(true);
    later(() => {
      setWon(false); setSabotaged(false);
      missionStart.current = performance.now(); missionClicks.current = 0; hinted.current = false;
      if (mi + 1 < missions.length) setMi(mi + 1);
      else finish();
    }, 450);
  }, [mi, missions.length, finish]);
  // Leave the run (or any screen) and go back home, dropping pending timers.
  const quit = () => {
    if (screen === 'countdown' || screen === 'play') {
      track('game_quit', { mode: run.kind, level_id: run.kind === 'level' ? LEVELS[run.level].id : null, mission: mi + 1, mouse_clicks: clicksRef.current });
    }
    timers.current.forEach(clearTimeout); timers.current = [];
    setWon(false); setSabotaged(false); setModal(null);
    (document.activeElement as HTMLElement | null)?.blur?.();
    setDeck(null); setScreen('home');
  };
  const onSabotage = useCallback(() => { setSabotaged(true); missionStart.current = performance.now(); showToast(t('🐈 Le chat a marché sur le clavier !', '🐈 The cat walked on the keyboard!')); }, []);
  useEffect(() => {
    const i = DEV_START ? levelIndex(DEV_START.level) : -1;
    if (i >= 0) start({ kind: 'level', level: i }, Math.min(Math.max(DEV_START!.mission, 0), LEVELS[i].missions.length - 1), true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Badges.
  useEffect(() => {
    let cancelled = false;
    // toBlob encodes the PNG off the main thread, unlike toDataURL.
    const done = (c: HTMLCanvasElement) => c.toBlob((b) => { if (!cancelled && b) setBadge({ canvas: c, url: URL.createObjectURL(b) }); }, 'image/png');
    if (screen === 'result' && last && run.kind === 'level') {
      void drawBadge({
        kicker: `${t('Niveau', 'Level')} ${run.level + 1} · ${CHALLENGE}`, title: LEVELS[run.level].title, name: name.trim(),
        line: `${starStr(last.stars)}  ${fmt(last.ms)}`, emoji: LEVELS[run.level].emoji,
        stamp: stampOf(speedOf(last.ms, LEVELS[run.level].par * 1000, last.clicks)),
      }).then(done);
    }
    if (screen === 'result' && last && run.kind === 'random') {
      void drawBadge({
        kicker: `${RANDOM} · Docs`, title: last.log.map(square).join(''), name: name.trim(),
        line: fmt(last.ms), emoji: '🎲',
        stamp: stampOf(speedOf(last.ms, parMs, last.clicks)),
      }).then(done);
    }
    if (screen === 'final') {
      const tier = TIERS.find((t) => totalStars >= t.min)!;
      void drawBadge({
        kicker: `${CHALLENGE} · ${LEVELS.length} ${t('niveaux', 'levels')}`, title: tier.name, name: name.trim(),
        line: `${totalStars}/${TOTAL_STARS} ★`, emoji: tier.emoji,
        stamp: stampOf(speedOf(LEVELS.reduce((t, _, i) => t + (resultOf(results, i)?.ms || 0), 0), LEVELS.reduce((t, lv) => t + lv.par * 1000, 0), LEVELS.reduce((t, _, i) => t + (resultOf(results, i)?.clicks || 0), 0))),
      }).then(done);
    }
    return () => { cancelled = true; };
  }, [screen]); // eslint-disable-line react-hooks/exhaustive-deps

  // During a run, Escape quits, unless an editor pop-up is open: then Escape closes it as usual.
  // It listens before the editor, which always swallows Escape.
  useEffect(() => {
    if (screen !== 'play' && screen !== 'countdown') return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector(EDITOR_POPUPS)) return;
      e.preventDefault(); e.stopPropagation(); quit();
    };
    addEventListener('keydown', onEsc, true);
    return () => removeEventListener('keydown', onEsc, true);
  }, [screen]);

  // Keyboard: Escape quits a run or goes home, R replays, digits 1 to 7 pick a level, A the random challenge.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return; // the leaderboard modal handles its own keys
      // Escape leaves the result and final screens even from the share text box.
      if ((screen === 'result' || screen === 'final') && e.key === 'Escape') { e.preventDefault(); quit(); return; }
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (screen === 'result') {
        if (e.key === 'r' || e.key === 'R') { e.preventDefault(); start(run); }
      }
      if (screen === 'home') {
        if (/^[1-9]$/.test(e.key) && +e.key <= LEVELS.length) { e.preventDefault(); start({ kind: 'level', level: +e.key - 1 }); }
        if (e.key === 'a' || e.key === 'A') { e.preventDefault(); start({ kind: 'random' }); }
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const lavaLevel = screen === 'play' || screen === 'result' ? Math.min(270, 46 + clicks * 26) : 46;
  const nextUnfinished = LEVELS.findIndex((_, i) => !resultOf(results, i));
  const startLevel = nextUnfinished < 0 ? 0 : nextUnfinished;
  // After a level: the next one in its track, else the first unfinished level.
  const after = (i: number) => (LEVELS[i + 1]?.track === LEVELS[i].track ? i + 1 : nextUnfinished >= 0 && nextUnfinished !== i ? nextUnfinished : -1);

  const defiText = defi && (defi.level === 'tout'
    ? t(`🔥 ${defi.name} vous défie sur les ${LEVELS.length} niveaux : ${defi.secs} étoiles. À vous de jouer.`,
      `🔥 ${defi.name} challenges you on all ${LEVELS.length} levels: ${defi.secs} stars. Your turn.`)
    : t(`🔥 ${defi.name} vous défie au niveau ${+defi.level + 1} : ${fmtShort(defi.secs * 1000)}. À vous de jouer.`,
      `🔥 ${defi.name} challenges you on level ${+defi.level + 1}: ${fmtShort(defi.secs * 1000)}. Your turn.`));
  const vsDefi = (ms: number) => {
    if (!defi) return null;
    const mine = Math.round(ms / 1000);
    return mine < defi.secs ? t(`Vous battez ${defi.name} de ${defi.secs - mine} s. 🏆`, `You beat ${defi.name} by ${defi.secs - mine} s. 🏆`)
      : mine === defi.secs ? t(`Égalité parfaite avec ${defi.name}.`, `A perfect tie with ${defi.name}.`)
        : t(`${defi.name} garde son titre, de ${mine - defi.secs} s. Revanche ?`, `${defi.name} keeps the title, by ${mine - defi.secs} s. Rematch?`);
  };

  const resultShare = () => {
    if (!last) return '';
    if (run.kind === 'random') {
      const n = last.log.length;
      return t(
        `⌨️ Je viens de faire ${n} missions tirées au sort dans Docs, au clavier : ${last.log.map(square).join('')} en ${fmtShort(last.ms)}.\n${SHARE_PITCH}\n${SHARE_DARE} 👉 ${baseUrl()}`,
        `⌨️ I just did ${n} random missions in Docs with the keyboard: ${last.log.map(square).join('')} in ${fmtShort(last.ms)}.\n${SHARE_PITCH}\n${SHARE_DARE} 👉 ${baseUrl()}`,
      );
    }
    const link = `${baseUrl()}#defi-${slug(name)}-${LEVELS[run.level].id}-${Math.round(last.ms / 1000)}`;
    const learned = LEARNED[LEVELS[run.level].id];
    const score = `${starEmoji(last.stars)} en ${fmtShort(last.ms)}`;
    const scoreEn = `${starEmoji(last.stars)} in ${fmtShort(last.ms)}`;
    return last.clicks
      ? t(
        `⌨️ Je viens d’apprendre ${learned} : ${score}, avec ${clicksText(last.clicks)}.\n${SHARE_PITCH}\nJe te mets au défi de le faire sans la souris 👉 ${link}`,
        `⌨️ I just learned ${learned}: ${scoreEn}, with ${clicksText(last.clicks)}.\n${SHARE_PITCH}\nI dare you to do it without the mouse 👉 ${link}`,
      )
      : t(
        `⌨️ Je viens d’apprendre ${learned} sans toucher la souris : ${score}.\n${SHARE_PITCH}\n${SHARE_DARE} 👉 ${link}`,
        `⌨️ I just learned ${learned} without touching the mouse: ${scoreEn}.\n${SHARE_PITCH}\n${SHARE_DARE} 👉 ${link}`,
      );
  };

  const leaderboardBody = (full: boolean) => (
    <>
      <p className="small">{t(
        `Ouvert à tous. Les plus rapides sur les ${LEVELS.length} niveaux recevront des stickers et une surprise 🎁 (lots réservés aux agents publics français, vérifiés par l’e-mail professionnel). Rang : niveaux terminés, puis temps total de vos meilleurs temps.`,
        `Open to everyone. The fastest players on all ${LEVELS.length} levels will receive stickers and a surprise 🎁 (prizes reserved for French public servants, checked by their work email). Rank: levels finished, then the total of your best times.`,
      )}</p>
      {!profile && <p className="small">{SCORES_LOCAL}</p>}
      <Board {...board} total={LEVELS.length} full={full} onShowAll={full ? undefined : openBoard} />
      {joinOpen ? (
        <JoinForm initial={profile || undefined} submitLabel={profile ? t('Enregistrer', 'Save') : JOIN} cancelLabel={t('Annuler', 'Cancel')} onSubmit={onJoin} onCancel={() => setJoinOpen(false)} />
      ) : (
        <div className="row">
          {profile ? (
            <>
              <button className="btn ghost" type="button" onClick={() => setJoinOpen(true)}>{t('Modifier mon pseudo ou mon e-mail', 'Change my nickname or email')}</button>
              <button className="btn ghost" type="button" onClick={onLeave}>{t('Quitter le classement', 'Leave the leaderboard')}</button>
            </>
          ) : <button className="btn ghost" type="button" onClick={() => setJoinOpen(true)}>{JOIN}</button>}
        </div>
      )}
    </>
  );

  return (
    <>
      <Lava level={lavaLevel} />
      <div className={`flash${flash ? ' on' : ''}`} key={flash} aria-hidden="true" />
      {/* The live region stays in the page, so screen readers announce each new message. */}
      <div role="status" aria-live="polite">{toast && <div className="toast" key={toast.id}>{toast.msg}</div>}</div>

      <header className="hud">
        <div className="hud-start">
          <a className="brand" href="#" title={t('Retour à l’accueil', 'Back to the home page')} onClick={(e) => { e.preventDefault(); quit(); }}><img className="brand-logo" src={docsLogo} alt="Docs" />{t('Défi clavier', 'Keyboard challenge')}<span className="brand-icon" aria-hidden="true">⌨️</span></a>
        </div>
        {(screen === 'play' || screen === 'result') && (
          <>
            <div className="dots" aria-hidden="true">
              {missions.map((_, i) => <i key={i} className={i < mi || (won && i === mi) || screen === 'result' ? 'done' : i === mi ? 'now' : ''} />)}
            </div>
            <div className="stats">
              <span className={`burns${clicks ? ' hot' : ''}`} title={t('Clics de souris', 'Mouse clicks')}><span aria-hidden="true">🖱️ </span>{clicks}<span className="sr-only"> {clicksText(clicks).replace(/^\d+ /, '')}</span></span>
              <span className="timer" ref={timerEl}>{last && screen === 'result' ? fmt(last.ms) : fmt(0)}</span>
            </div>
          </>
        )}
        <div className="hud-end">
          {screen !== 'play' && screen !== 'countdown' && (
            <nav className="hud-links" aria-label="Menu">
              {ONLINE && <a className="about-link" href="#classement" onClick={(e) => { e.preventDefault(); openBoard(); }}><span aria-hidden="true">🏆 </span>{LEADERBOARD}</a>}
              <a className="about-link" href="#a-propos" onClick={(e) => { e.preventDefault(); track('about_opened'); setAbout(true); }}>{t('À propos', 'About')}</a>
              {/* Named in its own language, so whoever needs it can read it. */}
              <a className="about-link" href={`?lang=${t('en', 'fr')}`} lang={t('en', 'fr')} hrefLang={t('en', 'fr')} onClick={(e) => { e.preventDefault(); track('language_switched', { to: t('en', 'fr') }); switchLang(t('en', 'fr')); }}>{t('English', 'Français')}</a>
            </nav>
          )}
          {screen !== 'home' && <button type="button" className="quit" onClick={quit} title={QUIT_TITLE} aria-label={QUIT_LABEL}>✕</button>}
        </div>
      </header>

      {screen === 'home' && (
        <main className="home">
          <div className="home-top">
          <section className="hero">
            {t(
              <h1 className="title-xl">La souris <span className="title-emoji" aria-hidden="true">🖱️</span>,<br />c’est de la <em>lave</em> <span className="title-emoji" aria-hidden="true">🌋</span><em>.</em></h1>,
              <h1 className="title-xl">The mouse <span className="title-emoji" aria-hidden="true">🖱️</span><br />is <em>lava</em> <span className="title-emoji" aria-hidden="true">🌋</span><em>.</em></h1>,
            )}
            <p className="lead">{t(
              'Apprenez les raccourcis clavier de Docs en terminant chaque niveau sans l’aide de la souris. Chaque clic vous coûte 5 secondes ! Ninjas du clavier ? Inscrivez-vous au classement des plus rapides ! 🏆',
              'Learn the keyboard shortcuts of Docs by finishing each level without the help of the mouse. Every click costs you 5 seconds! Keyboard ninja? Join the leaderboard of the fastest players! 🏆',
            )}</p>
            {defiText && <div className="defi">{defiText}</div>}
            <form className="start" onSubmit={(e) => { e.preventDefault(); if (allDone && !defi) { setScreen('final'); return; } start({ kind: 'level', level: startLevel }); }} noValidate>
              <div className="row">
                <button className="btn" type="submit" autoFocus>{allDone && !defi ? FINAL_BADGE : startLevel === 0 && !resultOf(results, 0) ? t('Commencer au niveau 1', 'Start at level 1') : t(`Continuer au niveau ${startLevel + 1}`, `Continue at level ${startLevel + 1}`)} <kbd>{LABEL.Enter}</kbd></button>
                {allDone && !defi && <button className="btn ghost" type="button" onClick={() => start({ kind: 'level', level: 0 })}>{t('Rejouer', 'Play again')} <kbd>1</kbd></button>}
              </div>
            </form>
            <p className="small coarse-note">{t('Ce défi se joue avec un clavier physique : branchez-en un ou revenez sur ordinateur.', 'This challenge needs a physical keyboard: plug one in or come back on a computer.')}</p>
          </section>
          <p className="hero-stars">
            <span className="hero-stars-n">{totalStars}<span className="hero-stars-of"> / {TOTAL_STARS}</span><span className="hero-stars-icon" aria-hidden="true">★</span></span>
            <span className="hero-stars-label">{t('étoiles gagnées', 'stars earned')}</span>
          </p>
          </div>

          <section className="prep" aria-labelledby="prep-title">
            <div className="prep-head">
              <div>
                <h2 id="prep-title">{t('Échauffez-vous avant de jouer', 'Warm up before you play')}</h2>
                <p>{t('Des raccourcis propres à Docs : deux simples, deux plus avancés. Tous les autres sont dans le document.', 'Shortcuts specific to Docs: two simple ones, two more advanced. All the others are in the document.')}</p>
              </div>
              <div className="row">
                <button className="btn ghost" type="button" onClick={() => setWarmUp((n) => n + 1)}><span aria-hidden="true">↻</span> {t('4 autres raccourcis', '4 more shortcuts')}</button>
                <a className="btn ghost" href={LIST_URL} target="_blank" rel="noopener" onClick={() => track('shortcuts_doc_opened')}>
                  {t('Voir tous les raccourcis', 'See all the shortcuts')} <span aria-hidden="true">↗</span><span className="sr-only">{t(' (nouvel onglet)', ' (new tab)')}</span>
                </a>
              </div>
            </div>
            <ul className="prep-keys" aria-live="polite">
              {warmUpSet(warmUp).map((w) => (
                <li key={w.does}>
                  <span className="prep-combo">{w.keys.map((k) => <kbd key={k}>{LABEL[k] || k}</kbd>)}</span>
                  <span>{w.does}</span>
                </li>
              ))}
            </ul>
          </section>

          <button type="button" className="daily" onClick={() => start({ kind: 'random' })}>
            <span className="daily-main">
              <span className="lvl-n">{RANDOM}<kbd>A</kbd></span>
              <span className="lvl-t">{t('Une mission tirée au sort dans chaque niveau, nouvelles à chaque partie', 'One mission drawn at random from each level, new ones every game')}</span>
              <span className="lvl-s">{t('Plus faciles sur les niveaux que vous n’avez pas encore joués, plus corsées sur ceux que vous maîtrisez.', 'Easier on the levels you have not played yet, tougher on the ones you have mastered.')}</span>
            </span>
            <span className="daily-side">
              {randomBest ? (<><span className="grid" role="img" aria-label={squaresLabel(randomBest.grid)}>{randomBest.grid}</span><span className="lvl-r">{t('Record :', 'Best:')} {fmt(randomBest.ms)}</span></>) : <span className="grid dim" aria-hidden="true">⬜⬜⬜⬜⬜⬜⬜</span>}
            </span>
          </button>

          {Object.keys(results).length > 0 && (
            <p className="replay-why"><span aria-hidden="true">↻</span><span><b>{t('Rejouez les niveaux terminés.', 'Replay the levels you finished.')}</b> {REPLAY_WHY}</span></p>
          )}

          {TRACKS.map((tr) => {
            const lvls = trackLevels(tr.id);
            return (
              <section className="track" key={tr.id} aria-labelledby={`track-${tr.id}`}>
                <div className="track-head">
                  <h2 id={`track-${tr.id}`}>{tr.title}</h2>
                  <span className="stars-total">{starsIn(lvls.map(([, i]) => i))} / {lvls.length * 3} <span aria-hidden="true">★</span><span className="sr-only">{STARS}</span></span>
                </div>
                <p className="small">{tr.lead}</p>
                <div className="levels">
                  {lvls.map(([lv, i]) => {
                    const r = resultOf(results, i);
                    const open = isUnlocked(results, i) || (defi && defi.level === i);
                    return (
                      <button key={lv.id} type="button" className={`level${r ? ' cleared' : ''}${open ? '' : ' locked'}`} onClick={() => start({ kind: 'level', level: i })} aria-disabled={!open}>
                        <span className="lvl-n">{t('Niveau', 'Level')} {i + 1}{open ? <kbd>{i + 1}</kbd> : <span aria-hidden="true">🔒</span>}</span>
                        <span className="lvl-t">{lv.title}</span>
                        <span className="lvl-s">{open ? lv.skills : t(`Terminez le niveau ${prevInTrack(i) + 1} pour le débloquer.`, `Finish level ${prevInTrack(i) + 1} to unlock it.`)}</span>
                        <span className="lvl-r">
                          <span className="stars" role="img" aria-label={starsLabel(r?.stars || 0)}>{starStr(r?.stars || 0)}</span>
                          <span>{r ? fmt(r.ms) : `${lv.missions.length} missions`}</span>
                        </span>
                        {/* The whole card is the button: this only makes the replay visible. */}
                        {r && <span className="lvl-replay"><span aria-hidden="true">↻ </span>{t('Rejouer', 'Play again')}</span>}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {ONLINE && (
            <section className="track leaderboard" aria-labelledby="lb-title">
              <div className="track-head">
                <h2 id="lb-title">{LEADERBOARD}</h2>
                {profile && <span className="stars-total">{t('Vous :', 'You:')} {profile.nom}</span>}
              </div>
              {leaderboardBody(false)}
            </section>
          )}

          <DocsCta from="home" className="track" />

          <section className="howto">
            <p className="eyebrow">{t('Comment ça marche', 'How it works')}</p>
            <ul className="rules">
              <li><b aria-hidden="true">★ ★ ★</b>{t('Une étoile pour finir le niveau, une sans clic de souris, une sous le temps de référence.', 'One star for finishing the level, one for no mouse click, one for beating the reference time.')}</li>
              <li><b aria-hidden="true">🟩 🟨 🟥</b>{t('Défi aléatoire : vert sans aide, jaune avec l’indice, rouge avec la souris.', 'Random challenge: green with no help, yellow with the hint, red with the mouse.')}</li>
              <li><b aria-hidden="true">🔒</b>{t('Dans chaque parcours, un niveau débloque le suivant. Les deux parcours sont ouverts dès le départ, et un lien de défi ouvre directement son niveau.', 'In each track, a level unlocks the next one. Both tracks are open from the start, and a challenge link opens its level directly.')}</li>
            </ul>
            {allDone && <button className="btn" type="button" onClick={() => setScreen('final')}>{FINAL_BADGE}</button>}
            <p className="small">{t('Éditeur BlockNote 0.57, celui de Docs.', 'The BlockNote 0.57 editor, the one in Docs.')} {profile ? t('Vos meilleurs temps sont envoyés au classement.', 'Your best times are sent to the leaderboard.') : SCORES_LOCAL}</p>
          </section>
        </main>
      )}

      {(screen === 'play' || screen === 'countdown' || screen === 'result') && (
        <main className="board">
          <section className="col-center">
            <div className={`mission${won ? ' win' : ''}`} aria-live="polite" data-mission={missionId}>
              <span className="eyebrow">{runTitle} · Mission {mi + 1} / {missions.length}</span>
              <p className="mission-text">{M ? (typeof M.text === 'function' ? M.text({ sabotaged }) : M.text) : ''}</p>
              <div className="hint" ref={hintEl}><span className="hint-label">{t('Indice', 'Hint')}</span>{M && <Keys opts={M.hint()} />}</div>
              <SquareLegend />
              {won && <span className="sr-only">{t('Mission réussie.', 'Mission complete.')}</span>}
            </div>
            <div className={`sheet${shake ? ' shake' : ''}`}>
              <div className="chrome">
                <span className="crumbs">{t('Mes documents › Compte rendu du comité', 'My documents › Committee minutes')}</span>
                <span className="chrome-actions" ref={setMenuSlot} />
              </div>
              {screen === 'play' && M && (
                <MissionEditor key={`${run.kind}-${level}-${mi}`} mission={M} me={name.trim()} onDone={onDone} onSabotage={onSabotage} menuSlot={menuSlot} onPresent={setDeck} onToast={showToast} />
              )}
              {screen !== 'play' && <div className="sheet-empty" />}
              {/* Over the editor only: the mission stays readable. */}
              {screen === 'countdown' && <div className="countdown"><div className="count">{count}</div></div>}
            </div>
          </section>
        </main>
      )}

      {/* The result's first action could not take the focus under the presentation: give it back on close. */}
      {deck && <Presentation slides={deck} onClose={() => { setDeck(null); requestAnimationFrame(() => document.querySelector<HTMLElement>('.overlay .card .row .btn')?.focus()); }} />}

      {screen === 'result' && last && (
        <div className="overlay">
          <div className="card wide" role="dialog" aria-modal="true" aria-labelledby="result-title">
            <button type="button" className="quit card-quit" onClick={quit} title={QUIT_TITLE} aria-label={QUIT_LABEL}>✕</button>
            <span className="eyebrow" id="result-title">{run.kind === 'level' ? t(`Niveau ${run.level + 1} terminé · ${LEVELS[run.level].title}`, `Level ${run.level + 1} complete · ${LEVELS[run.level].title}`) : RANDOM}</span>
            <div className="end-grid">
              <div>{badge ? <img className="badge-img" src={badge.url} alt={t(`Badge : ${runTitle}`, `Badge: ${runTitle}`)} /> : <div className="badge-img ph-badge" />}</div>
              <div className="result">
                {run.kind === 'level'
                  ? <span className="big-stars" role="img" aria-label={starsLabel(last.stars)}>{starStr(last.stars)}</span>
                  : <span className="big-grid" role="img" aria-label={`Missions${t(' :', ':')} ${squaresLabel(last.log.map(square).join(''))}`}>{last.log.map(square).join('')}</span>}
                <span className="big-time">{fmt(last.ms)}</span>
                <span className="speed">{speedOf(last.ms, parMs, last.clicks).emoji} {speedOf(last.ms, parMs, last.clicks).line}</span>
                <p className="small">
                  {last.clicks ? `${clicksText(last.clicks)} (+${last.clicks * 5} s).` : t('Aucun clic de souris.', 'No mouse click.')}{' '}
                  {t('Temps de référence :', 'Reference time:')} {fmtShort(parMs)}.{' '}
                  {last.best ? t('Nouveau record personnel.', 'New personal best.')
                    : run.kind === 'random' && randomBest ? t(`Votre record : ${fmt(randomBest.ms)}.`, `Your best: ${fmt(randomBest.ms)}.`)
                      : run.kind === 'level' && resultOf(results, run.level) ? t(`Votre meilleur score reste ${starStr(resultOf(results, run.level).stars)} en ${fmt(resultOf(results, run.level).ms)}.`, `Your best score is still ${starStr(resultOf(results, run.level).stars)} in ${fmt(resultOf(results, run.level).ms)}.`) : ''}
                </p>
                {defi && ((run.kind === 'level' && defi.level === run.level)) && <p className="small">{vsDefi(last.ms)}</p>}
                <CopyBadge badge={badge?.canvas || null} />
              </div>
            </div>
            <div className="row">
              {run.kind === 'level' && after(run.level) >= 0 && <button className="btn" type="button" autoFocus onClick={() => start({ kind: 'level', level: after(run.level) })}>{t('Niveau', 'Level')} {after(run.level) + 1}{t(' :', ':')} {LEVELS[after(run.level)].title} <kbd>{LABEL.Enter}</kbd></button>}
              {run.kind === 'level' && after(run.level) < 0 && allDone && <button className="btn" type="button" autoFocus onClick={() => setScreen('final')}>{FINAL_BADGE} <kbd>{LABEL.Enter}</kbd></button>}
              {run.kind === 'random' && <button className="btn" type="button" autoFocus onClick={() => setScreen('home')}>{t('Retour aux niveaux', 'Back to the levels')} <kbd>{LABEL.Enter}</kbd></button>}
              {/* Focus lands on the first action, Rejouer when there is no next step. */}
              <button className="btn ghost" type="button" autoFocus={run.kind === 'level' && after(run.level) < 0 && !allDone} onClick={() => start(run)}>{t('Rejouer', 'Play again')} <kbd>R</kbd></button>
              {run.kind === 'level' && <button className="btn ghost" type="button" onClick={() => setScreen('home')}>{ALL_LEVELS} <kbd>{LABEL.Escape}</kbd></button>}
            </div>
            {run.kind === 'level' && <p className="small">{REPLAY_WHY}</p>}
            <ShareText text={resultShare()} />
            <div className="card-section">
              <p className="eyebrow">{t('Les raccourcis de la partie', 'The shortcuts of this game')}</p>
              <ul className="recap">
                {missions.map((m, i) => (
                  <li key={i}><span>{run.kind === 'random' && last.log[i] ? `${square(last.log[i])} ` : ''}{missionLabel(m)}</span><Keys opts={[m.hint()[0]]} /></li>
                ))}
              </ul>
            </div>
            <DocsCta from={run.kind === 'random' ? 'random' : 'level'} />
          </div>
        </div>
      )}

      {about && <AboutModal onClose={() => setAbout(false)} />}
      {boardOpen && <LeaderboardModal onClose={() => { setBoardOpen(false); setJoinOpen(false); }}>{leaderboardBody(true)}</LeaderboardModal>}

      {screen === 'result' && modal && !deck && (
        <JoinModal
          joined={modal === 'joined'} name={profile?.nom || ''} total={LEVELS.length}
          board={<Board {...board} total={LEVELS.length} />}
          onJoin={onJoin} onDecline={() => { setMembership('out'); setModal(null); }} onClose={() => setModal(null)}
        />
      )}

      {screen === 'final' && (() => {
        const tier = TIERS.find((t) => totalStars >= t.min)!;
        return (
          <main className="home">
            <section className="card wide final">
              <span className="eyebrow">{t(`Les ${LEVELS.length} niveaux sont terminés`, `All ${LEVELS.length} levels complete`)}</span>
              <div className="end-grid">
                <div>{badge ? <img className="badge-img" src={badge.url} alt={`Badge${t(' ', ': ')}${tier.name}`} /> : <div className="badge-img ph-badge" />}</div>
                <div className="result">
                  <span className="tier">{tier.emoji} {tier.name}</span>
                  <span className="big-time">{totalStars} / {TOTAL_STARS} <span aria-hidden="true">★</span><span className="sr-only">{STARS}</span></span>
                  <p className="small">{tier.line}</p>
                  {defi && defi.level === 'tout' && <p className="small">{totalStars > defi.secs ? t(`Vous battez ${defi.name}. 🏆`, `You beat ${defi.name}. 🏆`) : totalStars === defi.secs ? t(`Égalité avec ${defi.name}.`, `A tie with ${defi.name}.`) : t(`${defi.name} garde son titre. Allez chercher des étoiles !`, `${defi.name} keeps the title. Go get some stars!`)}</p>}
                  <CopyBadge badge={badge?.canvas || null} />
                </div>
              </div>
              <ShareText text={t(
                `⌨️ Je viens de finir les ${LEVELS.length} niveaux pour apprendre les raccourcis clavier de Docs : ${totalStars}/${TOTAL_STARS} ⭐, badge ${tier.emoji} ${tier.name}.\n${SHARE_PITCH_ALL}\n${SHARE_DARE}`,
                `⌨️ I just finished all ${LEVELS.length} levels to learn the keyboard shortcuts of Docs: ${totalStars}/${TOTAL_STARS} ⭐, badge ${tier.emoji} ${tier.name}.\n${SHARE_PITCH_ALL}\n${SHARE_DARE}`,
              ) + ` 👉 ${baseUrl()}#defi-${slug(name)}-tout-${totalStars}`} />
              <ul className="recap card-section">
                {LEVELS.map((lv, i) => <li key={lv.id}><span>{t('Niveau', 'Level')} {i + 1} · {lv.title}</span><span><StarsImg n={resultOf(results, i)?.stars || 0} /> {resultOf(results, i) ? fmt(resultOf(results, i).ms) : ''}</span></li>)}
              </ul>
              <div className="row">
                <button className="btn ghost" type="button" onClick={() => setScreen('home')}>{ALL_LEVELS} <kbd>{LABEL.Escape}</kbd></button>
              </div>
              <DocsCta from="final" />
            </section>
          </main>
        );
      })()}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
