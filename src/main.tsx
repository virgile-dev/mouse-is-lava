import '@blocknote/mantine/style.css';
import './game.css';

import { BlockNoteSchema } from '@blocknote/core';
import { fr as frDictionary } from '@blocknote/core/locales';
import { filterSuggestionItems } from '@blocknote/core/extensions';
import { BlockNoteView } from '@blocknote/mantine';
import { CommentsExtension } from '@blocknote/core/comments';
import {
  DefaultReactSuggestionItem,
  FloatingComposerController,
  FloatingThreadController,
  SuggestionMenuController,
  getDefaultReactSlashMenuItems,
  useCreateBlockNote,
} from '@blocknote/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { CAMILLE, LocalThreadStore, ME, avatar } from './comments';
import { Entry, placeOf, rankDaily, rankGeneral, rankLevel, useLeaderboard } from './leaderboard';
import { LEVELS, Mission, Option, isMac } from './levels';

// ---------- Constants ----------
const SHARE_URL = (window as any).__SHARE_URL__ || '';
const PENALTY_MS = 5000;
const HINT_DELAY = 4000;
const LIST_URL = 'https://docs.numerique.gouv.fr/docs/f6bd1ef8-68ed-4561-9331-c56f9ce157ee/';
const LABEL: Record<string, string> = {
  Mod: isMac ? '⌘' : 'Ctrl', Alt: isMac ? '⌥' : 'Alt', Shift: isMac ? '⇧' : 'Maj',
  Enter: 'Entrée', Space: 'Espace', Home: 'Début', End: 'Fin', Tab: 'Tab ⇥',
};
const TOTAL_STARS = LEVELS.length * 3;
const TIERS = [
  { min: TOTAL_STARS, emoji: '👑', name: 'Zéro souris', line: 'Le clavier vous obéit au doigt et à l’œil.' },
  { min: Math.ceil(TOTAL_STARS * 0.75), emoji: '🥷', name: 'Ninja du raccourci', line: 'Rapide, précis, silencieux.' },
  { min: Math.ceil(TOTAL_STARS * 0.5), emoji: '⚡', name: 'Clavier agile', line: 'Encore quelques étoiles et vous passez ninja.' },
  { min: 0, emoji: '🐢', name: 'Mulot en formation', line: 'Rejouez un niveau : la deuxième partie va deux fois plus vite.' },
];

// Mirrors the Docs editor: default BlockNote blocks, French dictionary,
// the same table options, and a / menu without headings 4 to 6.
const schema = BlockNoteSchema.create();
const TABLES = { splitCells: true, cellBackgroundColor: true, cellTextColor: true, headers: true };

// ---------- Utils ----------
const store = {
  get<T>(k: string): T | null { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const slug = (s: string) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'anonyme';
const unslug = (s: string) => s.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
function fmt(ms: number) {
  const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60), sec = s - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, '0').replace('.', ',')}`;
}
const fmtShort = (ms: number) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const starStr = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
const starEmoji = (n: number) => '⭐'.repeat(n) || '—';
function starsFor(ms: number, clicks: number, par: number) {
  return 1 + (clicks === 0 ? 1 : 0) + (ms <= par * 1000 ? 1 : 0);
}

type Result = { ms: number; clicks: number; stars: number };
type Results = Record<number, Result>;
// Challenge links: #defi-<name>-<level | tout | j<day>>-<seconds or stars>
type Defi = { name: string; level: number | string; secs: number } | null;
function readDefi(): Defi {
  const m = /^#defi-([a-z0-9-]+?)-(\d|tout|j\d{1,4})-(\d{1,4})$/.exec(location.hash);
  if (!m) return null;
  return { name: unslug(m[1]), level: /^\d$/.test(m[2]) ? +m[2] : m[2], secs: +m[3] };
}
const baseUrl = () => SHARE_URL || location.href.split('#')[0];

// ---------- Small UI pieces ----------
function Keys({ opts }: { opts: Option[] }) {
  return (
    <span className="keys">
      {opts.map((opt, i) => (
        <span className="combo-wrap" key={i}>
          {i > 0 && <span className="or">ou</span>}
          <span className="combo">
            {opt.seq.map((combo, j) => (
              <span className="combo" key={j}>
                {j > 0 && <span className="then">puis</span>}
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
function Lava({ level }: { level: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const target = useRef(level);
  target.current = level;
  useEffect(() => {
    const cv = ref.current!, cx = cv.getContext('2d')!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let dpr = 1, cur = target.current, raf = 0;
    const size = () => { dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(300 * dpr); };
    size(); addEventListener('resize', size);
    const draw = (now: number) => {
      cur += (target.current - cur) * 0.06;
      const w = cv.width, h = cv.height, t = reduce ? 0 : now / 1000, top = h - cur * dpr;
      cx.clearRect(0, 0, w, h);
      const g = cx.createLinearGradient(0, top - 90 * dpr, 0, top);
      g.addColorStop(0, 'rgba(255,122,26,0)'); g.addColorStop(1, 'rgba(255,122,26,.3)');
      cx.fillStyle = g; cx.fillRect(0, top - 90 * dpr, w, 90 * dpr);
      for (const L of LAYERS) {
        const y0 = top + L.off * dpr;
        cx.beginPath(); cx.moveTo(0, h);
        for (let x = 0; x <= w + 8 * dpr; x += 8 * dpr) {
          const y = y0 + Math.sin((x / (L.len * dpr)) * Math.PI * 2 + t * L.sp * 2) * L.amp * dpr
            + Math.sin(x / (L.len * 0.37 * dpr) + t * L.sp) * L.amp * 0.4 * dpr;
          cx.lineTo(x, y);
        }
        cx.lineTo(w, h); cx.closePath(); cx.fillStyle = L.c; cx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); };
  }, []);
  return <canvas id="lava" ref={ref} aria-hidden="true" />;
}

// ---------- Mission editor (real BlockNote) ----------
function MissionEditor({ mission, me, onDone, onSabotage }: { mission: Mission; me: string; onDone: () => void; onSabotage: () => void }) {
  const store = useMemo(() => (mission.comments ? new LocalThreadStore() : null), [mission]);
  const editor = useCreateBlockNote({
    schema,
    dictionary: frDictionary,
    tables: TABLES,
    initialContent: mission.doc,
    domAttributes: { blockContent: { dir: 'auto' } },
    extensions: store ? [CommentsExtension({
      threadStore: store,
      resolveUsers: async (ids: string[]) => ids.map((uid) => (uid === CAMILLE
        ? { id: uid, username: 'Camille', avatarUrl: avatar('Camille', '#7a4fd6') }
        : { id: uid, username: me || 'Vous', avatarUrl: avatar(me || 'V', '#3d4fe0') })),
    })] : [],
  });
  const ready = useRef(false);
  const done = useRef(false);
  const sabotaged = useRef(false);

  const check = useCallback(() => {
    if (!ready.current || done.current) return;
    try {
      if (mission.check(editor, { sabotaged: sabotaged.current, store })) { done.current = true; onDone(); }
    } catch { /* editor mid-update */ }
  }, [editor, mission, onDone, store]);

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
    const items = getDefaultReactSlashMenuItems(editor).filter(
      (item) => !/^(toggle_)?heading_[4-6]$/.test((item as DefaultReactSuggestionItem & { key: string }).key),
    );
    return filterSuggestionItems(items, query);
  }, [editor]);

  return (
    <BlockNoteView editor={editor} theme="light" slashMenu={false} comments={false} onChange={check} onSelectionChange={check}>
      <SuggestionMenuController triggerCharacter="/" getItems={getItems} />
      {store && <FloatingComposerController />}
      {store && <FloatingThreadController />}
    </BlockNoteView>
  );
}

// ---------- Badge ----------
async function drawBadge(d: { kicker: string; title: string; name: string; line: string; emoji: string; stamp?: string }) {
  const W = 1200, H = 630, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  try {
    await Promise.all([
      document.fonts.load('800 80px "Bricolage Grotesque"'), document.fonts.load('700 40px "Atkinson Hyperlegible"'),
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
  do { x.font = `800 ${size}px "Bricolage Grotesque", sans-serif`; size -= 4; } while (x.measureText(d.title).width > W - tx - 60 && size > 36);
  x.fillText(d.title, tx, 240);
  x.fillStyle = '#ffc23a'; x.font = '700 42px "Atkinson Hyperlegible", sans-serif';
  x.fillText(d.name.slice(0, 24), tx, 305);
  x.fillStyle = '#f4f1f8'; x.font = '700 34px "JetBrains Mono", monospace';
  x.fillText(d.line, tx, 365);
  if (d.stamp) {
    x.save(); x.translate(W - 170, 100); x.rotate(-0.18);
    x.strokeStyle = '#35c77b'; x.lineWidth = 5; x.beginPath(); x.rect(-130, -40, 260, 80); x.stroke();
    x.fillStyle = '#35c77b'; x.font = '800 30px "Bricolage Grotesque", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(d.stamp, 0, 2); x.restore();
  }
  x.fillStyle = '#2a1206'; x.font = '700 24px "Atkinson Hyperlegible", sans-serif'; x.textAlign = 'left';
  x.fillText(`La souris, c’est de la lave · ${new Date().toLocaleDateString('fr-FR')}`, 48, H - 34);
  return c;
}

function ShareBox({ text, badge }: { text: string; badge: HTMLCanvasElement | null }) {
  const [status, setStatus] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const copyText = () => {
    const fallback = () => { ta.current?.focus(); ta.current?.select(); setStatus(`Le texte est sélectionné : copiez-le avec ${LABEL.Mod}+C.`); };
    try { navigator.clipboard.writeText(text).then(() => setStatus('Message copié. Collez-le dans Tchap, LinkedIn ou un courriel.'), fallback); } catch { fallback(); }
  };
  const copyImg = () => {
    const fail = () => setStatus('Copie d’image bloquée ici. Clic droit sur le badge › Copier l’image (là, la souris est autorisée 😉).');
    if (!badge || !(window as any).ClipboardItem) { fail(); return; }
    try {
      const blob = new Promise<Blob>((res) => badge.toBlob((b) => res(b!), 'image/png'));
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => setStatus('Badge copié dans le presse-papiers.'), fail);
    } catch { fail(); }
  };
  return (
    <div className="share">
      <div className="row">
        <button className="btn ghost" type="button" onClick={copyText}>Copier le message</button>
        {badge && <button className="btn ghost" type="button" onClick={copyImg}>Copier le badge</button>}
      </div>
      <p className="status" role="status">{status}</p>
      <label htmlFor="share-text">Le message à partager, avec votre lien de défi</label>
      <textarea id="share-text" ref={ta} readOnly value={text} />
    </div>
  );
}


// ---------- Leaderboard panel ----------
const ordinal = (n: number) => (n === 1 ? '1er' : `${n}e`);
const medal = (n: number) => ['🥇', '🥈', '🥉'][n - 1] || ordinal(n);
type LB = ReturnType<typeof useLeaderboard>;
function Board({ lb, dayN }: { lb: LB; dayN: number }) {
  const [tab, setTab] = useState<'jour' | 'general' | number>('jour');
  const ranked = tab === 'jour' ? rankDaily(lb.rows, dayN) : tab === 'general' ? rankGeneral(lb.rows) : rankLevel(lb.rows, tab);
  const mine = placeOf(ranked, lb.uid);
  const shown: [number, Entry][] = ranked.slice(0, 10).map((r, i) => [i + 1, r]);
  if (mine > 10) shown.push([mine, ranked[mine - 1]]);
  const value = (r: Entry) => {
    if (tab === 'jour') return <><span className="lb-grid">{r.daily!.grid}</span><span>{fmt(r.daily!.ms)}</span></>;
    if (tab === 'general') return <><span className="stars">{r.stars} ★</span><span>{r.done}/{LEVELS.length} niv. · {fmt(r.ms)}</span></>;
    const s = r.levels[tab]; return <><span className="stars">{starStr(s.stars)}</span><span>{fmt(s.ms)}</span></>;
  };
  const tabs: [typeof tab, string][] = [['jour', `Défi du jour #${dayN}`], ['general', 'Général'], ...LEVELS.map((_, i) => [i, `Niv. ${i}`] as [number, string])];
  return (
    <section className="lb" aria-labelledby="lb-title">
      <div className="lb-head">
        <h2 id="lb-title">Classement</h2>
        {lb.status === 'ready' && <span className="small">{lb.rows.length} joueur{lb.rows.length > 1 ? 's' : ''}</span>}
      </div>
      {lb.status === 'off' ? (
        <p className="small">Le classement s’affiche dans la page publiée, pour les personnes connectées qui y ont accès.</p>
      ) : (
        <>
          <div className="lb-tabs" role="group" aria-label="Choisir un classement">
            {tabs.map(([k, label]) => <button key={String(k)} type="button" className="chip" aria-pressed={tab === k} onClick={() => setTab(k)}>{label}</button>)}
          </div>
          {lb.status === 'loading' && <p className="small">Chargement du classement…</p>}
          {lb.status === 'slow' && <p className="small">Le classement met du temps à répondre : il s’affichera dès qu’il sera joignable.</p>}
          {lb.status === 'ready' && !ranked.length && <p className="small">Personne pour l’instant : soyez le premier à y figurer.</p>}
          {!!shown.length && (
            <ol className="lb-list">
              {shown.map(([n, r]) => (
                <li key={r.id} className={r.id === lb.uid ? 'me' : ''}>
                  <span className="lb-rank">{medal(n)}</span>
                  <span className="lb-name">{r.name}{r.id === lb.uid && <span className="you"> · vous</span>}</span>
                  <span className="lb-val">{value(r)}</span>
                </li>
              ))}
            </ol>
          )}
          {lb.readOnly && lb.status !== 'loading' && <p className="small">Votre accès permet de consulter le classement, pas d’y figurer : demandez à la personne qui vous a partagé la page un accès Contributeur.</p>}
        </>
      )}
    </section>
  );
}

// ---------- Daily challenge ----------
// Same 6 missions for everyone on a given day, picked from the date alone.
const DAILY_SIZE = 6;
const DAILY_EPOCH = Date.UTC(2026, 10, 29); // 29 Nov 2026 is challenge #1
function today() {
  const d = new Date();
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const n = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - DAILY_EPOCH) / 86400000) + 1;
  return { key, n };
}
function rng(seedStr: string) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
type Picked = { level: number; index: number; mission: Mission };
function dailyMissions(key: string): Picked[] {
  const pool: Picked[] = [];
  LEVELS.forEach((lv, level) => lv.missions.forEach((mission, index) => { if (!mission.noDaily && !mission.comments) pool.push({ level, index, mission }); }));
  const r = rng(`lave-${key}`);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, DAILY_SIZE).sort((a, b) => a.level - b.level || a.index - b.index);
}
type Daily = { n: number; ms: number; grid: string; clicks: number };
type Streak = { last: number; count: number };
const DAILY_PAR_MS = 35000;

// ---------- App ----------
type Screen = 'home' | 'countdown' | 'play' | 'result' | 'final';
type Run = { kind: 'level'; level: number } | { kind: 'daily' };
type MissionLog = { clicks: number; hinted: boolean };
const square = (m: MissionLog) => (m.clicks ? '🟥' : m.hinted ? '🟨' : '🟩');
const missionLabel = (m: Mission) => (typeof m.text === 'function' ? 'Annuler la bêtise du chat' : m.text.replace(/\.$/, ''));
const isUnlocked = (results: Results, i: number) => i === 0 || !!results[i - 1];

function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [name, setName] = useState<string>(() => store.get<string>('lave2.name') || '');
  const [nameErr, setNameErr] = useState('');
  const [results, setResults] = useState<Results>(() => store.get<Results>('lave2.results') || {});
  const [daily, setDaily] = useState<Daily | null>(() => store.get<Daily>('lave2.daily'));
  const [streak, setStreak] = useState<Streak>(() => store.get<Streak>('lave2.streak') || { last: 0, count: 0 });
  const [run, setRun] = useState<Run>({ kind: 'level', level: 0 });
  const [mi, setMi] = useState(0);
  const [count, setCount] = useState('3');
  const [clicks, setClicks] = useState(0);
  const [won, setWon] = useState(false);
  const [sabotaged, setSabotaged] = useState(false);
  const [toast, setToast] = useState<{ msg: string; id: number } | null>(null);
  const [flash, setFlash] = useState(0);
  const [shake, setShake] = useState(false);
  const [last, setLast] = useState<{ ms: number; clicks: number; stars: number; best: boolean; log: MissionLog[]; official: boolean } | null>(null);
  const [badge, setBadge] = useState<{ canvas: HTMLCanvasElement; url: string } | null>(null);
  const defi = useMemo(readDefi, []);
  const day = useMemo(today, []);
  const lb = useLeaderboard();
  const dailyPicked = useMemo(() => dailyMissions(day.key), [day.key]);
  const playedToday = daily?.n === day.n ? daily : null;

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
  const nameInput = useRef<HTMLInputElement>(null);

  const level = run.kind === 'level' ? run.level : -1;
  const L = run.kind === 'level' ? LEVELS[run.level] : null;
  const missions: Mission[] = run.kind === 'level' ? LEVELS[run.level].missions : dailyPicked.map((p) => p.mission);
  const M = missions[mi];
  currentMission.current = screen === 'play' ? M : undefined;
  const runTitle = run.kind === 'level' ? `Niveau ${run.level} · ${LEVELS[run.level].title}` : `Défi du jour #${day.n}`;
  const allDone = LEVELS.every((_, i) => results[i]);
  const totalStars = LEVELS.reduce((s, _, i) => s + (results[i]?.stars || 0), 0);
  const streakNow = streak.last >= day.n - 1 ? streak.count : 0;

  const showToast = (msg: string) => setToast({ msg, id: Date.now() });
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2200); return () => clearTimeout(t); }, [toast]);

  // Timer + hint visibility.
  useEffect(() => {
    if (screen !== 'play') return;
    let raf = 0;
    const tick = (now: number) => {
      if (timerEl.current) timerEl.current.textContent = fmt(now - t0.current + penalty.current);
      const show = now - missionStart.current > HINT_DELAY && !won && (!M?.sabotage || sabotaged);
      if (show) hinted.current = true;
      if (hintEl.current) hintEl.current.classList.toggle('show', show);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [screen, won, sabotaged, M]);

  // The mouse works, but every click costs 5 seconds, except the clicks
  // Docs has no keyboard path for yet (opening or creating a comment).
  useEffect(() => {
    if (screen !== 'play') return;
    const lines = ['Aïe ! La souris, c’est de la lave.', 'Ça brûle ! Lâchez ce mulot.', 'Pas touche à la souris !', 'Le clavier, rien que le clavier.'];
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const target = e.target as Element | null;
      if (currentMission.current?.comments && target?.closest?.('.bn-thread-mark, [aria-label="Ajouter un commentaire"]')) {
        showToast('🖱️ Clic offert : Docs n’a pas encore de raccourci pour ça.');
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

  const start = (next: Run) => {
    const n = name.trim();
    if (!n) { setNameErr('Entrez votre prénom : il figurera sur votre badge.'); setScreen('home'); setTimeout(() => nameInput.current?.focus()); return; }
    if (next.kind === 'level' && !isUnlocked(results, next.level) && !(defi && defi.level === next.level)) {
      showToast(`🔒 Terminez d’abord le niveau ${next.level - 1}.`); return;
    }
    store.set('lave2.name', n);
    setRun(next); setMi(0); setClicks(0); clicksRef.current = 0; missionClicks.current = 0; hinted.current = false; log.current = [];
    penalty.current = 0; setWon(false); setSabotaged(false); setBadge(null);
    (document.activeElement as HTMLElement | null)?.blur?.();
    setScreen('countdown');
    const steps = ['3', '2', '1', 'Go !'];
    steps.forEach((s, i) => setTimeout(() => setCount(s), i * 600));
    setTimeout(() => { t0.current = performance.now(); missionStart.current = t0.current; setScreen('play'); }, steps.length * 600);
  };

  // Sends this player's best scores (and today's official daily) to the leaderboard.
  const pushScores = (res: Results, d: Daily | null) => {
    const levels: Record<string, Result> = {};
    let stars = 0, total = 0, done = 0;
    LEVELS.forEach((_, i) => {
      const r = res[i]; if (!r) return;
      levels[i] = { ms: Math.round(r.ms), stars: r.stars, clicks: r.clicks }; stars += r.stars; total += Math.round(r.ms); done += 1;
    });
    lb.post({ name: name.trim(), levels, stars, done, ms: total, ...(d && d.n === day.n ? { daily: { n: d.n, ms: Math.round(d.ms), grid: d.grid } } : {}) });
  };

  // Scores saved in this browser before the leaderboard existed (or on a
  // visit where it could not be reached) are sent once, when this player
  // has no row yet.
  const synced = useRef(false);
  useEffect(() => {
    if (synced.current || lb.status !== 'ready' || !lb.uid || lb.readOnly) return;
    if (lb.rows.some((r) => r.id === lb.uid)) { synced.current = true; return; }
    if (!name.trim() || (!Object.keys(results).length && !playedToday)) return;
    synced.current = true;
    pushScores(results, daily);
  }, [lb.status, lb.uid, lb.readOnly, lb.rows, results, playedToday, daily, name]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = useCallback(() => {
    const ms = performance.now() - t0.current + penalty.current;
    const c = clicksRef.current;
    if (run.kind === 'level') {
      const stars = starsFor(ms, c, LEVELS[run.level].par);
      const old = results[run.level];
      const better = !old || stars > old.stars || (stars === old.stars && ms < old.ms);
      const next = better ? { ...results, [run.level]: { ms, clicks: c, stars } } : results;
      store.set('lave2.results', next); setResults(next);
      pushScores(next, daily);
      setLast({ ms, clicks: c, stars, best: better, log: log.current, official: true });
    } else {
      // The first finished run of the day is the one that counts.
      const official = !playedToday;
      const grid = log.current.map(square).join('');
      if (official) {
        const d = { n: day.n, ms, grid, clicks: c };
        store.set('lave2.daily', d); setDaily(d);
        pushScores(results, d);
        const s = { last: day.n, count: streak.last === day.n - 1 ? streak.count + 1 : 1 };
        store.set('lave2.streak', s); setStreak(s);
      }
      setLast({ ms, clicks: c, stars: 0, best: false, log: log.current, official });
    }
    setScreen('result');
  }, [run, results, playedToday, day.n, streak, daily, pushScores]);

  const onDone = useCallback(() => {
    log.current = [...log.current, { clicks: missionClicks.current, hinted: hinted.current }];
    setWon(true);
    setTimeout(() => {
      setWon(false); setSabotaged(false);
      missionStart.current = performance.now(); missionClicks.current = 0; hinted.current = false;
      if (mi + 1 < missions.length) setMi(mi + 1);
      else finish();
    }, 450);
  }, [mi, missions.length, finish]);
  const onSabotage = useCallback(() => { setSabotaged(true); missionStart.current = performance.now(); showToast('🐈 Le chat a marché sur le clavier !'); }, []);

  // Badges.
  useEffect(() => {
    let cancelled = false;
    const done = (c: HTMLCanvasElement) => { if (!cancelled) setBadge({ canvas: c, url: c.toDataURL('image/png') }); };
    if (screen === 'result' && last && run.kind === 'level') {
      void drawBadge({
        kicker: `Niveau ${run.level} · Défi clavier Docs`, title: LEVELS[run.level].title, name: name.trim(),
        line: `${starStr(last.stars)}  ${fmt(last.ms)}`, emoji: ['🧭', '🖍️', '✍️', '🧱', '🔀', '⚡', '💬'][run.level] || '⌨️',
        stamp: last.clicks === 0 ? 'MAINS PROPRES' : undefined,
      }).then(done);
    }
    if (screen === 'result' && last && run.kind === 'daily') {
      void drawBadge({
        kicker: `Défi du jour #${day.n} · Docs`, title: last.log.map(square).join(''), name: name.trim(),
        line: `${fmt(last.ms)}${streakNow > 1 ? `  ·  série de ${streakNow} jours` : ''}`, emoji: '📅',
        stamp: last.clicks === 0 ? 'MAINS PROPRES' : undefined,
      }).then(done);
    }
    if (screen === 'final') {
      const tier = TIERS.find((t) => totalStars >= t.min)!;
      void drawBadge({
        kicker: `Défi clavier Docs · ${LEVELS.length} niveaux`, title: tier.name, name: name.trim(),
        line: `${totalStars}/${TOTAL_STARS} ★`, emoji: tier.emoji,
        stamp: LEVELS.every((_, i) => results[i]?.clicks === 0) ? 'MAINS PROPRES' : undefined,
      }).then(done);
    }
    return () => { cancelled = true; };
  }, [screen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard on menus: R replays, Escape goes home, digits pick a level, J the daily.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (screen === 'result') {
        if (e.key === 'r' || e.key === 'R') { e.preventDefault(); start(run); }
        if (e.key === 'Escape') { e.preventDefault(); setScreen('home'); }
      }
      if (screen === 'final' && e.key === 'Escape') { e.preventDefault(); setScreen('home'); }
      if (screen === 'home') {
        if (/^\d$/.test(e.key) && +e.key < LEVELS.length) { e.preventDefault(); start({ kind: 'level', level: +e.key }); }
        if (e.key === 'j' || e.key === 'J') { e.preventDefault(); start({ kind: 'daily' }); }
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const lavaLevel = screen === 'play' || screen === 'result' ? Math.min(270, 46 + clicks * 26) : 46;
  const nextUnfinished = LEVELS.findIndex((_, i) => !results[i]);
  const startLevel = nextUnfinished < 0 ? 0 : nextUnfinished;

  const defiText = defi && `🔥 ${defi.name} vous défie ${
    defi.level === 'tout' ? `sur les ${LEVELS.length} niveaux : ${defi.secs} étoiles`
      : typeof defi.level === 'string' ? `au défi du jour #${defi.level.slice(1)} : ${fmtShort(defi.secs * 1000)}`
        : `au niveau ${defi.level} : ${fmtShort(defi.secs * 1000)}`}. À vous de jouer.`;
  const vsDefi = (ms: number) => {
    if (!defi) return null;
    const mine = Math.round(ms / 1000);
    return mine < defi.secs ? `Vous battez ${defi.name} de ${defi.secs - mine} s. 🏆` : mine === defi.secs ? `Égalité parfaite avec ${defi.name}.` : `${defi.name} garde son titre, de ${mine - defi.secs} s. Revanche ?`;
  };

  const resultShare = () => {
    if (!last) return '';
    if (run.kind === 'daily') {
      return `Défi du jour #${day.n} · La souris, c’est de la lave\n${last.log.map(square).join('')} ${fmtShort(last.ms)}${streakNow > 1 ? `\n🔥 Série : ${streakNow} jours` : ''}\n${baseUrl()}#defi-${slug(name)}-j${day.n}-${Math.round(last.ms / 1000)}`;
    }
    return `Niveau ${run.level} « ${LEVELS[run.level].title} » du défi « La souris, c’est de la lave » : ${starEmoji(last.stars)} en ${fmtShort(last.ms)}${last.clicks ? ` avec ${last.clicks} clic${last.clicks > 1 ? 's' : ''} de souris 🔥` : ' sans toucher la souris 🐭🚫'}.\nFaites mieux : ${baseUrl()}#defi-${slug(name)}-${run.level}-${Math.round(last.ms / 1000)}`;
  };

  return (
    <>
      <Lava level={lavaLevel} />
      <div className={`flash${flash ? ' on' : ''}`} key={flash} aria-hidden="true" />
      {toast && <div className="toast" role="status" key={toast.id}>{toast.msg}</div>}

      <header className="hud">
        <div className="brand"><span className="blob" aria-hidden="true" />La souris, c’est de la lave</div>
        {(screen === 'play' || screen === 'result') && (
          <>
            <div className="dots" aria-hidden="true">
              {missions.map((_, i) => <i key={i} className={i < mi || (won && i === mi) || screen === 'result' ? 'done' : i === mi ? 'now' : ''} />)}
            </div>
            <div className="stats">
              <span className={`burns${clicks ? ' hot' : ''}`} title="Clics de souris">🖱️ {clicks}</span>
              <span className="timer" ref={timerEl}>{last && screen === 'result' ? fmt(last.ms) : '0:00,0'}</span>
            </div>
          </>
        )}
        {screen === 'home' && <span className="stars-total">{streakNow > 0 && `🔥 ${streakNow} j · `}{totalStars} / {TOTAL_STARS} ★</span>}
      </header>

      {screen === 'home' && (
        <main className="home">
          <section className="hero">
            <span className="eyebrow">Défi clavier · Docs</span>
            <h1 className="title-xl">La souris,<br />c’est de la <em>lave.</em></h1>
            <p className="lead">{LEVELS.length} niveaux dans le vrai éditeur de Docs, et un défi chaque jour. La souris marche, mais chaque clic vous coûte 5 secondes. Le clavier, lui, est gratuit.</p>
            {defiText && <div className="defi">{defiText}</div>}
            <form className="start" onSubmit={(e) => { e.preventDefault(); if (allDone && !defi) { setScreen('final'); return; } start(defi && typeof defi.level === 'string' && defi.level.startsWith('j') ? { kind: 'daily' } : { kind: 'level', level: startLevel }); }} noValidate>
              <label htmlFor="name">Votre prénom, pour le badge</label>
              <div className="row">
                <input id="name" ref={nameInput} type="text" maxLength={24} autoComplete="given-name" placeholder="Camille" autoFocus={!name.trim()}
                  value={name} onChange={(e) => { setName(e.target.value); setNameErr(''); }} />
                <button className="btn" type="submit">{allDone && !defi ? 'Voir mon badge final' : startLevel === 0 && !results[0] ? 'Commencer au niveau 0' : `Continuer au niveau ${startLevel}`} <kbd>Entrée</kbd></button>
              </div>
              <p className="err">{nameErr}</p>
            </form>
            <p className="small coarse-note">Ce défi se joue avec un clavier physique : branchez-en un ou revenez sur ordinateur.</p>
          </section>

          <button type="button" className="daily" onClick={() => start({ kind: 'daily' })}>
            <span className="daily-main">
              <span className="lvl-n">Défi du jour #{day.n}<kbd>J</kbd></span>
              <span className="lvl-t">{DAILY_SIZE} missions tirées au sort, les mêmes pour tout le monde aujourd’hui</span>
              <span className="lvl-s">{playedToday ? 'Déjà joué : rejouez pour vous entraîner, votre premier score reste.' : 'Seule votre première partie du jour compte. Les missions mélangent tous les niveaux.'}</span>
            </span>
            <span className="daily-side">
              {playedToday ? (<><span className="grid">{playedToday.grid}</span><span className="lvl-r">{fmt(playedToday.ms)}</span></>) : <span className="grid dim">⬜⬜⬜⬜⬜⬜</span>}
              <span className="lvl-r">{streakNow > 0 ? `🔥 Série : ${streakNow} jour${streakNow > 1 ? 's' : ''}` : 'Pas encore de série'}</span>
            </span>
          </button>

          <section className="levels" aria-label="Niveaux">
            {LEVELS.map((lv, i) => {
              const r = results[i];
              const open = isUnlocked(results, i) || (defi && defi.level === i);
              return (
                <button key={i} type="button" className={`level${r ? ' cleared' : ''}${open ? '' : ' locked'}`} onClick={() => start({ kind: 'level', level: i })} aria-disabled={!open}>
                  <span className="lvl-n">Niveau {i}{open ? <kbd>{i}</kbd> : <span aria-hidden="true">🔒</span>}</span>
                  <span className="lvl-t">{lv.title}</span>
                  <span className="lvl-s">{open ? lv.skills : `Terminez le niveau ${i - 1} pour le débloquer.`}</span>
                  <span className="lvl-r">
                    <span className="stars" aria-label={`${r?.stars || 0} étoiles sur 3`}>{starStr(r?.stars || 0)}</span>
                    <span>{r ? fmt(r.ms) : `${lv.missions.length} missions`}</span>
                  </span>
                </button>
              );
            })}
          </section>

          <Board lb={lb} dayN={day.n} />

          <section className="howto">
            <p className="eyebrow">Comment ça marche</p>
            <ul className="rules">
              <li><b>★ ★ ★</b>Une étoile pour finir le niveau, une sans clic de souris, une sous le temps de référence.</li>
              <li><b>🟩 🟨 🟥</b>Défi du jour : vert sans aide, jaune avec l’indice, rouge avec la souris.</li>
              <li><b>🔒</b>Chaque niveau débloque le suivant. Un lien de défi ouvre directement son niveau.</li>
            </ul>
            {allDone && <button className="btn" type="button" onClick={() => setScreen('final')}>Voir mon badge final</button>}
            <p className="small">Éditeur BlockNote 0.57, celui de Docs. Votre prénom et vos scores restent dans votre navigateur. <a href={LIST_URL} target="_blank" rel="noopener">La liste complète des raccourcis</a></p>
          </section>
        </main>
      )}

      {(screen === 'play' || screen === 'countdown' || screen === 'result') && (
        <main className="board">
          <section className="col-center">
            <div className={`mission${won ? ' win' : ''}`} aria-live="polite">
              <span className="eyebrow">{runTitle} · Mission {mi + 1} / {missions.length}</span>
              <p className="mission-text">{M ? (typeof M.text === 'function' ? M.text({ sabotaged }) : M.text) : ''}</p>
              <div className="hint" ref={hintEl}><span className="hint-label">Indice</span>{M && <Keys opts={M.hint()} />}</div>
            </div>
            <div className={`sheet${shake ? ' shake' : ''}`}>
              <div className="chrome">
                <span className="crumbs">Mes documents › Compte rendu du comité</span>
                <span className="av me">{(name.trim()[0] || 'V').toUpperCase()}</span>
              </div>
              {screen === 'play' && M && (
                <MissionEditor key={`${run.kind}-${level}-${mi}`} mission={M} me={name.trim()} onDone={onDone} onSabotage={onSabotage} />
              )}
              {screen !== 'play' && <div className="sheet-empty" />}
            </div>
          </section>
        </main>
      )}

      {screen === 'countdown' && <div className="overlay"><div className="count">{count}</div></div>}

      {screen === 'result' && last && (
        <div className="overlay">
          <div className="card wide">
            <span className="eyebrow">{run.kind === 'level' ? `Niveau ${run.level} terminé · ${LEVELS[run.level].title}` : `Défi du jour #${day.n}${last.official ? '' : ' · entraînement'}`}</span>
            <div className="end-grid">
              <div>{badge ? <img className="badge-img" src={badge.url} alt={`Badge : ${runTitle}`} /> : <div className="badge-img ph-badge" />}</div>
              <div className="result">
                {run.kind === 'level'
                  ? <span className="big-stars" aria-label={`${last.stars} étoiles sur 3`}>{starStr(last.stars)}</span>
                  : <span className="big-grid" aria-label="Résultat par mission">{last.log.map(square).join('')}</span>}
                <span className="big-time">{fmt(last.ms)}</span>
                <p className="small">
                  {last.clicks ? `${last.clicks} clic${last.clicks > 1 ? 's' : ''} de souris (+${last.clicks * 5} s).` : 'Aucun clic de souris.'}{' '}
                  {run.kind === 'level'
                    ? <>Temps de référence : {fmtShort(LEVELS[run.level].par * 1000)}.{last.best ? ' Nouveau record personnel.' : ''}</>
                    : last.official
                      ? <>Score du jour enregistré.{streakNow > 0 ? ` 🔥 Série : ${streakNow} jour${streakNow > 1 ? 's' : ''}.` : ''} Revenez demain pour un nouveau tirage.</>
                      : <>Partie d’entraînement : votre score du jour reste {playedToday ? fmt(playedToday.ms) : ''}.</>}
                </p>
                {defi && ((run.kind === 'level' && defi.level === run.level) || (run.kind === 'daily' && defi.level === `j${day.n}`)) && <p className="small">{vsDefi(last.ms)}</p>}
                {(() => {
                  const ranked = run.kind === 'level' ? rankLevel(lb.rows, run.level) : rankDaily(lb.rows, day.n);
                  const place = placeOf(ranked, lb.uid);
                  return place > 0 && <p className="rank">🏆 {ordinal(place)} sur {ranked.length} {run.kind === 'level' ? 'au classement du niveau' : 'au défi du jour'}</p>;
                })()}
              </div>
            </div>
            <div className="row">
              {run.kind === 'level' && run.level + 1 < LEVELS.length && <button className="btn" type="button" autoFocus onClick={() => start({ kind: 'level', level: run.level + 1 })}>Niveau {run.level + 1} : {LEVELS[run.level + 1].title} <kbd>Entrée</kbd></button>}
              {run.kind === 'level' && run.level + 1 >= LEVELS.length && allDone && <button className="btn" type="button" autoFocus onClick={() => setScreen('final')}>Voir mon badge final <kbd>Entrée</kbd></button>}
              {run.kind === 'daily' && <button className="btn" type="button" autoFocus onClick={() => setScreen('home')}>Retour aux niveaux <kbd>Entrée</kbd></button>}
              <button className="btn ghost" type="button" onClick={() => start(run)}>Rejouer <kbd>R</kbd></button>
              {run.kind === 'level' && <button className="btn ghost" type="button" onClick={() => setScreen('home')}>Tous les niveaux <kbd>Échap</kbd></button>}
            </div>
            <div>
              <p className="eyebrow">Les raccourcis de la partie</p>
              <ul className="recap">
                {missions.map((m, i) => (
                  <li key={i}><span>{run.kind === 'daily' && last.log[i] ? `${square(last.log[i])} ` : ''}{missionLabel(m)}</span><Keys opts={[m.hint()[0]]} /></li>
                ))}
              </ul>
            </div>
            <ShareBox badge={badge?.canvas || null} text={resultShare()} />
          </div>
        </div>
      )}

      {screen === 'final' && (() => {
        const tier = TIERS.find((t) => totalStars >= t.min)!;
        return (
          <main className="home">
            <section className="card wide final">
              <span className="eyebrow">Les {LEVELS.length} niveaux sont terminés</span>
              <div className="end-grid">
                <div>{badge ? <img className="badge-img" src={badge.url} alt={`Badge ${tier.name}`} /> : <div className="badge-img ph-badge" />}</div>
                <div className="result">
                  <span className="tier">{tier.emoji} {tier.name}</span>
                  <span className="big-time">{totalStars} / {TOTAL_STARS} ★</span>
                  <p className="small">{tier.line}</p>
                  {defi && defi.level === 'tout' && <p className="small">{totalStars > defi.secs ? `Vous battez ${defi.name}. 🏆` : totalStars === defi.secs ? `Égalité avec ${defi.name}.` : `${defi.name} garde son titre. Allez chercher des étoiles !`}</p>}
                </div>
              </div>
              <ul className="recap">
                {LEVELS.map((lv, i) => <li key={i}><span>Niveau {i} · {lv.title}</span><span>{starStr(results[i]?.stars || 0)} {results[i] ? fmt(results[i].ms) : ''}</span></li>)}
              </ul>
              <ShareBox badge={badge?.canvas || null}
                text={`J’ai fini les ${LEVELS.length} niveaux du défi « La souris, c’est de la lave » avec ${totalStars}/${TOTAL_STARS} ⭐. Badge : ${tier.emoji} ${tier.name}.\nÀ vous : ${baseUrl()}#defi-${slug(name)}-tout-${totalStars}`} />
              <div className="row">
                <button className="btn ghost" type="button" onClick={() => setScreen('home')}>Tous les niveaux <kbd>Échap</kbd></button>
              </div>
            </section>
          </main>
        );
      })()}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
