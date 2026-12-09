// Leaderboard API for "La souris, c'est de la lave", run as a Scaleway
// Serverless Function. It sits between the game (static, on GitHub Pages)
// and the Grist document, so the Grist API key never reaches the browser.
//
//   GET  /  -> { scores: [{ id, nom, niveau, ms, etoiles }] }
//              each player's best score on each level. `id` is a hash of the
//              player id: the player id itself works as a password for
//              changing or deleting that player's rows, so it is never sent
//              back, and neither is the email.
//   POST /  <- { action: 'score', joueur, nom, email?, niveau, ms, etoiles, clics }
//              keeps the score if it beats that player's best on that level
//   POST /  <- { action: 'profil', joueur, nom, email? }
//              changes the name and email on all of that player's rows
//   POST /  <- { action: 'quitter', joueur }
//              deletes all of that player's rows
//
// Environment (set on the Scaleway namespace):
//   GRIST_API_KEY   key of a Grist account that only reaches this document (secret)
//   GRIST_DOC_URL   https://<grist>/o/<team>/api/docs/<doc id> (secret)
//   ALLOWED_ORIGINS comma-separated origins allowed to call the API

import { createHash } from 'node:crypto';

const LEVELS = new Set(['p1', 'p2', 'p3', 'p4', 'd1', 'd2', 'd3', 'd5', 'd6']);
const TABLE = 'Scores';
const CACHE_MS = 15000;

let cache = null; // { at, body }: GET answers reused for a few seconds

const origins = () => (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
export const publicId = (joueur) => createHash('sha256').update(joueur).digest('hex').slice(0, 16);

function reply(statusCode, body, origin) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', Vary: 'Origin' };
  if (origin && origins().includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return { statusCode, headers, body: body === undefined ? '' : JSON.stringify(body) };
}

async function grist(path, init = {}) {
  const res = await fetch(`${process.env.GRIST_DOC_URL}/tables/${TABLE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.GRIST_API_KEY}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error(`Grist ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

// Requests come from anyone on the internet: keep only well-formed ones.
const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);
const cleanName = (v) => (typeof v === 'string' ? v.replace(/[\p{C}<>]/gu, '').trim().slice(0, 24) : '');
const isEmail = (v) => typeof v === 'string' && v.length <= 254 && /^[^\s@<>]{1,64}@[^\s@<>]+\.[^\s@<>]{2,}$/.test(v);

function parse(raw) {
  let d;
  try { d = JSON.parse(raw || ''); } catch { return null; }
  if (!d || typeof d !== 'object') return null;
  const joueur = typeof d.joueur === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(d.joueur) ? d.joueur : null;
  if (!joueur) return null;
  const action = d.action || 'score';
  if (action === 'quitter') return { action, joueur };
  // An empty email clears it; a malformed one is refused rather than stored.
  const email = d.email === undefined || d.email === '' ? '' : isEmail(d.email.trim()) ? d.email.trim() : null;
  if (email === null) return null;
  const profile = { joueur, nom: cleanName(d.nom) || 'Anonyme', email };
  if (action === 'profil') return { action, ...profile };
  if (action !== 'score') return null;
  const niveau = LEVELS.has(d.niveau) ? d.niveau : null;
  const ms = int(d.ms, 1000, 3600000);
  const etoiles = int(d.etoiles, 0, 3);
  const clics = int(d.clics, 0, 9999);
  if (!niveau || ms === null || etoiles === null || clics === null) return null;
  return { action, ...profile, niveau, ms, etoiles, clics };
}

const better = (a, b) => a.etoiles > b.etoiles || (a.etoiles === b.etoiles && a.ms < b.ms);
const rowsOf = async (joueur) => {
  const filter = encodeURIComponent(JSON.stringify({ Joueur: [joueur] }));
  return (await grist(`/records?filter=${filter}`)).records;
};

async function listScores() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.body;
  const { records } = await grist('/records');
  const scores = records
    .filter(({ fields: f }) => f.Joueur && LEVELS.has(f.Niveau))
    .map(({ fields: f }) => ({ id: publicId(f.Joueur), nom: f.Nom, niveau: f.Niveau, ms: f.Temps_ms, etoiles: f.Etoiles }));
  cache = { at: Date.now(), body: { scores } };
  return cache.body;
}

async function saveScore(s) {
  const old = (await rowsOf(s.joueur)).find((r) => r.fields.Niveau === s.niveau)?.fields;
  const keep = old && !better(s, { etoiles: old.Etoiles, ms: old.Temps_ms });
  const fields = { Nom: s.nom, Email: s.email };
  if (!keep) Object.assign(fields, { Temps_ms: s.ms, Etoiles: s.etoiles, Clics: s.clics, Date: Math.floor(Date.now() / 1000) });
  await grist('/records', {
    method: 'PUT',
    body: JSON.stringify({ records: [{ require: { Joueur: s.joueur, Niveau: s.niveau }, fields }] }),
  });
  cache = null;
  return { best: !keep };
}

async function saveProfile(p) {
  const rows = await rowsOf(p.joueur);
  if (rows.length) {
    await grist('/records', {
      method: 'PATCH',
      body: JSON.stringify({ records: rows.map((r) => ({ id: r.id, fields: { Nom: p.nom, Email: p.email } })) }),
    });
  }
  cache = null;
  return { ok: true };
}

async function quit(joueur) {
  const ids = (await rowsOf(joueur)).map((r) => r.id);
  if (ids.length) await grist('/data/delete', { method: 'POST', body: JSON.stringify(ids) });
  cache = null;
  return { ok: true, deleted: ids.length };
}

export async function handle(event) {
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  const origin = headers.origin;
  const method = (event.httpMethod || 'GET').toUpperCase();
  if (origin && !origins().includes(origin)) return reply(403, { error: 'origin not allowed' });
  try {
    if (method === 'OPTIONS') return reply(204, undefined, origin);
    if (method === 'GET') return reply(200, await listScores(), origin);
    if (method === 'POST') {
      const body = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString() : event.body;
      const req = parse(body);
      if (!req) return reply(400, { error: 'invalid request' }, origin);
      if (req.action === 'quitter') return reply(200, await quit(req.joueur), origin);
      if (req.action === 'profil') return reply(200, await saveProfile(req), origin);
      return reply(200, await saveScore(req), origin);
    }
    return reply(405, { error: 'method not allowed' }, origin);
  } catch (e) {
    console.error(e);
    return reply(502, { error: 'leaderboard unavailable' }, origin);
  }
}
