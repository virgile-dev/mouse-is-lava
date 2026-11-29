// Shared leaderboard on the artifact's `db` capability: one document per
// player at scores/<their id>, readable by everyone who can open the page,
// written only by that player (the owner can moderate). Outside the
// published artifact (local file, signed out) it stays off and the game
// works as before.
import { useCallback, useEffect, useRef, useState } from 'react';

export type LevelScore = { ms: number; stars: number; clicks: number };
export type Entry = {
  id: string;
  name: string;
  levels: Record<string, LevelScore>;
  stars: number;
  done: number;
  ms: number;
  daily?: { n: number; ms: number; grid: string };
};
type Status = 'loading' | 'ready' | 'slow' | 'off';

const clip = (s: unknown, n = 24) => (typeof s === 'string' ? s.slice(0, n) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

// Shared rows come from other viewers: keep only well-formed fields.
function parse(id: string, d: Record<string, any> | undefined): Entry | null {
  if (!d || typeof d !== 'object') return null;
  const levels: Record<string, LevelScore> = {};
  if (d.levels && typeof d.levels === 'object') {
    for (const [k, v] of Object.entries(d.levels as Record<string, any>)) {
      if (/^\d$/.test(k) && v && typeof v === 'object') levels[k] = { ms: num(v.ms), stars: Math.min(3, num(v.stars)), clicks: num(v.clicks) };
    }
  }
  const daily = d.daily && typeof d.daily === 'object' && num(d.daily.n) > 0
    ? { n: num(d.daily.n), ms: num(d.daily.ms), grid: clip(d.daily.grid, 40).replace(/[^🟩🟨🟥]/gu, '') }
    : undefined;
  return { id, name: clip(d.name) || 'Anonyme', levels, stars: num(d.stars), done: num(d.done), ms: num(d.ms), daily };
}

export function useLeaderboard() {
  const [status, setStatus] = useState<Status>('loading');
  const [rows, setRows] = useState<Entry[]>([]);
  const [uid, setUid] = useState<string | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const db = useRef<any>(null);
  const writing = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let unsub: (() => void) | undefined;
    let cancelled = false;
    const claude = (window as any).claude;
    if (!claude?.use) { setStatus('off'); return; }
    const timer = setTimeout(() => setStatus((s) => (s === 'loading' ? 'slow' : s)), 10000);
    (async () => {
      const [d, user] = await Promise.all([claude.use('db'), claude.use('user')]);
      if (cancelled) return;
      if (!d) { clearTimeout(timer); setStatus('off'); return; }
      db.current = d;
      const id = user ? await user.id() : null;
      if (cancelled) return;
      setUid(id);
      if (!id || (user && (await user.can('data.write')) === false)) setReadOnly(true);
      unsub = d.collection('scores').limit(500).onSnapshot(
        (snap: any) => {
          const list = snap.docs.map((doc: any) => parse(doc.id, doc.data())).filter(Boolean) as Entry[];
          setRows(list);
          if (!snap.metadata.fromCache) { clearTimeout(timer); setStatus('ready'); }
        },
        () => { clearTimeout(timer); setStatus('off'); },
      );
    })();
    return () => { cancelled = true; clearTimeout(timer); unsub?.(); };
  }, []);

  /** Replaces this player's row with their best local scores. One write at a time. */
  const post = useCallback((body: Omit<Entry, 'id'>) => {
    if (!db.current || !uid || readOnly) return;
    const ref = db.current.doc(`scores/${uid}`);
    writing.current = writing.current.then(() => ref.set({ ...body, name: clip(body.name), v: 1 })).catch((e: any) => {
      if (e?.code === 'invalid_argument') setReadOnly(true);
    });
  }, [uid, readOnly]);

  return { status, rows, uid, readOnly, post };
}

// ---------- Rankings ----------
export const rankDaily = (rows: Entry[], n: number) =>
  rows.filter((r) => r.daily?.n === n).sort((a, b) => a.daily!.ms - b.daily!.ms);
export const rankGeneral = (rows: Entry[]) =>
  rows.filter((r) => r.done > 0).sort((a, b) => b.stars - a.stars || b.done - a.done || a.ms - b.ms);
export const rankLevel = (rows: Entry[], level: number) =>
  rows.filter((r) => r.levels[level]).sort((a, b) => b.levels[level].stars - a.levels[level].stars || a.levels[level].ms - b.levels[level].ms);
export const placeOf = (ranked: Entry[], uid: string | null) => (uid ? ranked.findIndex((r) => r.id === uid) + 1 : 0);
