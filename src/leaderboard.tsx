// Shared leaderboard, through the Scaleway function in api/ (which holds the
// Grist key). Players opt in after their first level, with an optional
// nickname and an optional email for the sticker draw. The email is stored
// in Grist but never sent back to anyone.
//
// The player id is random and stays in this browser: the function needs it to
// change or delete the player's rows, so it is never shown, and the public
// list only carries a hash of it.
import { FormEvent, ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { t } from './i18n';

const API = 'https://mouseislava9a1bpaci-leaderboard.functions.fnc.fr-par.scw.cloud';
// Who to write to about the email (GDPR notice).
export const CONTACT = 'docs@numerique.gouv.fr';
const KEY = 'lave3.leaderboard';
// The function only answers the published site and localhost: elsewhere
// (a local file, the tests) the leaderboard stays off and the game works as before.
export const ONLINE = location.protocol === 'https:' || location.hostname === 'localhost';

export type Profile = { joueur: string; nom: string; email: string };
/** null: not asked yet; 'out': said no; otherwise the player's profile. */
export type Membership = Profile | 'out' | null;
type Score = { niveau: string; ms: number; etoiles: number; clics: number };
export type Player = { id: string; nom: string; levels: number; stars: number; ms: number; done?: string[] };

export function loadMembership(): Membership {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}
export function saveMembership(m: Membership) {
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* storage unavailable */ }
}

const ANIMALS = t(
  ['Mulot', 'Hérisson', 'Loutre', 'Renard', 'Blaireau', 'Écureuil', 'Castor', 'Lynx', 'Hibou', 'Belette'],
  ['Field mouse', 'Hedgehog', 'Otter', 'Fox', 'Badger', 'Squirrel', 'Beaver', 'Lynx', 'Owl', 'Weasel'],
);
const randomName = () => `${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]} ${10 + Math.floor(Math.random() * 90)}`;
function newId() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
const OPTIONAL = t('(facultatif)', '(optional)');
export const isEmail = (v: string) => /^[^\s@<>]{1,64}@[^\s@<>]+\.[^\s@<>]{2,}$/.test(v) && v.length <= 254;

async function post(body: object) {
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`leaderboard ${res.status}`);
  return res.json();
}

export function sendScore(p: Profile, s: Score) {
  return post({ action: 'score', ...p, ...s }).catch(() => null);
}

/** Joins with the scores already saved in this browser. */
export async function join(nom: string, email: string, scores: Score[]): Promise<Profile> {
  const p: Profile = { joueur: newId(), nom: nom.trim() || randomName(), email: email.trim() };
  for (const s of scores) await sendScore(p, s);
  return p;
}
export async function updateProfile(old: Profile, nom: string, email: string): Promise<Profile> {
  const p: Profile = { ...old, nom: nom.trim() || old.nom, email: email.trim() };
  await post({ action: 'profil', ...p });
  return p;
}
export const leave = (p: Profile) => post({ action: 'quitter', joueur: p.joueur });

async function publicId(joueur: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(joueur));
  return Array.from(new Uint8Array(h), (x) => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

// The last ranking received, shown at once on the next visit while the
// function wakes up (it scales to zero, so a cold start takes a few seconds).
const BOARD_CACHE = 'lave3.board';
function cachedBoard(): Player[] | null {
  try { return JSON.parse(localStorage.getItem(BOARD_CACHE) || 'null'); } catch { return null; }
}

/** Players ranked for the contest: most levels finished first, then the shortest total of best times. */
export function useBoard(enabled: boolean, me: Profile | null) {
  const [players, setPlayers] = useState<Player[] | null>(cachedBoard);
  const [stale, setStale] = useState(true); // true until this visit's ranking arrives
  const [myId, setMyId] = useState('');
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async () => {
    if (!enabled || !ONLINE) return;
    try {
      // A cold start can time out (504): the instance is awake by then, so try again.
      let res = await fetch(API).catch(() => null);
      if (!res?.ok) res = await fetch(API);
      if (!res.ok) throw new Error(String(res.status));
      const { scores } = (await res.json()) as { scores: { id: string; nom: string; niveau: string; ms: number; etoiles: number }[] };
      const by = new Map<string, Player>();
      for (const s of scores) {
        const p = by.get(s.id) || { id: s.id, nom: s.nom, levels: 0, stars: 0, ms: 0, done: [] };
        p.done!.push(s.niveau); p.levels += 1; p.stars += s.etoiles; p.ms += s.ms;
        by.set(s.id, p);
      }
      const ranked = [...by.values()].sort((a, b) => b.levels - a.levels || a.ms - b.ms);
      setPlayers(ranked); setStale(false);
      try { localStorage.setItem(BOARD_CACHE, JSON.stringify(ranked)); } catch { /* storage unavailable */ }
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [enabled]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (me) void publicId(me.joueur).then(setMyId); else setMyId(''); }, [me?.joueur]); // eslint-disable-line react-hooks/exhaustive-deps
  return { players, myId, failed, stale, refresh };
}

const fmtTotal = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const BOARD_TOP = 10; // rows shown in the compact board (home page, after a level)

/** The leaderboard table. Compact: the top 10, plus the player's own row if they are further down.
 * Full (in the leaderboard modal): every player in a scrolling box, the player's own row sticky. */
export function Board({ players, myId, failed, stale, total, full, onShowAll }: {
  players: Player[] | null; myId: string; failed: boolean; stale: boolean; total: number; full?: boolean; onShowAll?: () => void;
}) {
  if (failed && !players) return <p className="small">{t('Le classement ne répond pas pour l’instant. Vos scores restent enregistrés dans votre navigateur.', 'The leaderboard is not responding right now. Your scores stay saved in your browser.')}</p>;
  if (!players) return <p className="small">{t('Chargement du classement…', 'Loading the leaderboard…')}</p>;
  if (!players.length) return <p className="small">{t('Personne au classement pour l’instant. À vous l’honneur !', 'Nobody on the leaderboard yet. Be the first!')}</p>;
  const count = full ? players.length : Math.min(BOARD_TOP, players.length);
  const mine = players.findIndex((p) => p.id === myId);
  const rows: [Player, number][] = players.slice(0, count).map((p, i) => [p, i]);
  if (mine >= count) rows.push([players[mine], mine]);
  const note = failed ? t('Le classement ne répond pas : voici le dernier connu.', 'The leaderboard is not responding: here is the last one known.') : stale ? t('Mise à jour du classement…', 'Updating the leaderboard…') : '';
  return (
    <>
    {note && <p className="small board-note">{note}</p>}
    {full && <p className="small">{players.length === 1 ? t('1 joueur.', '1 player.') : t(`${players.length} joueurs.`, `${players.length} players.`)}</p>}
    <div {...(full ? { className: 'board-scroll', tabIndex: 0, role: 'region', 'aria-label': t('Classement complet', 'Full leaderboard') } : {})}>
    <table className="board-table">
      <caption className="sr-only">{t('Classement, du premier au dernier', 'Leaderboard, from first to last')}</caption>
      <thead><tr><th scope="col"><span aria-hidden="true">#</span><span className="sr-only">{t('Rang', 'Rank')}</span></th><th scope="col">{t('Joueur', 'Player')}</th><th scope="col">{t('Niveaux', 'Levels')}</th><th scope="col"><span aria-hidden="true">★</span><span className="sr-only">{t('Étoiles', 'Stars')}</span></th><th scope="col">{t('Temps total', 'Total time')}</th></tr></thead>
      <tbody>
        {rows.map(([p, i]) => (
          <tr key={p.id} className={p.id === myId ? 'me' : ''}>
            <td>{i + 1}</td>
            <td>{p.nom}{p.id === myId ? t(' (vous)', ' (you)') : ''}</td>
            <td>{p.levels} / {total}</td>
            <td>{p.stars}</td>
            <td>{fmtTotal(p.ms)}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
    {count < players.length && <p className="small board-count">{t(`Les ${count} premiers sur ${players.length} joueurs.`, `The top ${count} of ${players.length} players.`)}</p>}
    {count < players.length && onShowAll && (
      <button className="btn ghost board-more" type="button" onClick={onShowAll}>{t('Voir tout le classement', 'See the full leaderboard')}</button>
    )}
    </>
  );
}

/** The opt-in form: shown after the first level, and from the home page. */
export function JoinForm({ initial, onSubmit, onCancel, cancelLabel, submitLabel }: {
  initial?: Profile; onSubmit: (nom: string, email: string) => Promise<void>; onCancel: () => void; cancelLabel: string; submitLabel: string;
}) {
  const [nom, setNom] = useState(initial?.nom || '');
  const [email, setEmail] = useState(initial?.email || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const noticeId = useId();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (email.trim() && !isEmail(email.trim())) { setError(t('Cette adresse e-mail ne semble pas valide.', 'This email address does not look valid.')); return; }
    setBusy(true); setError('');
    try { await onSubmit(nom, email); } catch { setError(t('Le classement ne répond pas. Réessayez dans un moment.', 'The leaderboard is not responding. Try again in a moment.')); }
    setBusy(false);
  };
  return (
    <form className="join" onSubmit={submit} noValidate>
      <div className="join-fields">
        <label><span>{t('Pseudo', 'Nickname')} <span className="opt">{OPTIONAL}</span></span>
          <input type="text" value={nom} maxLength={24} placeholder={t('Ex. : Ninja du Ctrl', 'E.g. Ctrl Ninja')} onChange={(e) => setNom(e.target.value)} autoComplete="nickname" />
        </label>
        <label><span>{t('E-mail professionnel', 'Work email')} <span className="opt">{OPTIONAL}</span></span>
          <input type="email" value={email} maxLength={254} placeholder={t('prenom.nom@exemple.gouv.fr', 'firstname.lastname@example.gouv.fr')} onChange={(e) => setEmail(e.target.value)} autoComplete="email" aria-describedby={noticeId} />
        </label>
      </div>
      <p className="small" id={noticeId}>
        {t(
          'Sans pseudo, on vous en donne un au hasard. Les lots sont réservés aux agents publics français : nous vérifions l’adresse e-mail des gagnants avant l’envoi. Votre e-mail n’est jamais affiché : il sert uniquement à contacter les gagnants, et il est supprimé après l’envoi des lots. Vous pouvez quitter le classement à tout moment depuis l’accueil. Une question : ',
          'Without a nickname, you get a random one. Prizes are reserved for French public servants: we check the winners’ email address before sending them. Your email is never shown: it is only used to contact the winners, and it is deleted once the prizes are sent. You can leave the leaderboard at any time from the home page. A question? ',
        )}<a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
      {error && <p className="small join-error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn" type="submit" disabled={busy}>{busy ? t('Envoi…', 'Sending…') : submitLabel}</button>
        <button className="btn ghost" type="button" onClick={onCancel} disabled={busy}>{cancelLabel}</button>
      </div>
    </form>
  );
}

/**
 * The question asked once, after the first finished level, in its own modal
 * (a native dialog: it traps focus, and Escape answers "Non merci").
 * After joining, it shows the ranking until the player continues.
 */
export function JoinModal({ joined, name, total, board, onJoin, onDecline, onClose }: {
  joined: boolean; name: string; total: number; board: ReactNode;
  onJoin: (nom: string, email: string) => Promise<void>; onDecline: () => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    // The dialog is removed from the page rather than closed, so the browser
    // cannot give focus back by itself: do it here.
    const before = document.activeElement as HTMLElement | null;
    if (d && !d.open) d.showModal();
    return () => { d?.close(); before?.focus?.(); };
  }, []);
  // Focus the nickname field, then the "Continuer" button once joined.
  useEffect(() => { ref.current?.querySelector<HTMLElement>(joined ? '.join-continue' : 'input')?.focus(); }, [joined]);
  return (
    <dialog ref={ref} className="join-modal" aria-labelledby="join-title" onCancel={(e) => { e.preventDefault(); if (joined) onClose(); else onDecline(); }}>
      {joined ? (
        <>
          <h2 id="join-title" className="join-title">{t(`🏆 Vous êtes au classement, ${name}`, `🏆 You are on the leaderboard, ${name}`)}</h2>
          {board}
          <p className="small">{t('Chaque nouveau record est envoyé au classement. Pseudo, e-mail ou départ : tout se règle depuis l’accueil.', 'Every new personal best is sent to the leaderboard. Nickname, email or leaving: it is all on the home page.')}</p>
          <div className="row"><button className="btn join-continue" type="button" onClick={onClose}>{t('Continuer', 'Continue')}</button></div>
        </>
      ) : (
        <>
          <p className="eyebrow">{t('Classement', 'Leaderboard')}</p>
          <h2 id="join-title" className="join-title">{t('🏆 Rejoindre le classement ?', '🏆 Join the leaderboard?')}</h2>
          <p>{t('Comparez vos temps avec les autres joueurs, sous un pseudo. Le classement est ouvert à tous.', 'Compare your times with other players, under a nickname. The leaderboard is open to everyone.')}</p>
          <p>{t(
            `Les plus rapides sur les ${total} niveaux recevront des stickers et une surprise 🎁 Les lots sont réservés aux agents publics français : laissez votre e-mail professionnel pour y participer.`,
            `The fastest players on all ${total} levels will receive stickers and a surprise 🎁 Prizes are reserved for French public servants: leave your work email to take part.`,
          )}</p>
          <p className="small">{t('Pour l’instant, vos scores restent dans ce navigateur. Rien n’est envoyé tant que vous ne rejoignez pas le classement.', 'For now, your scores stay in this browser. Nothing is sent until you join the leaderboard.')}</p>
          <JoinForm submitLabel={t('Rejoindre le classement', 'Join the leaderboard')} cancelLabel={t('Non merci', 'No thanks')} onSubmit={onJoin} onCancel={onDecline} />
        </>
      )}
    </dialog>
  );
}

/**
 * The leaderboard opened from the header link: the ranking and the player's
 * actions. A native dialog, like the others: Escape or a click on the
 * backdrop closes it.
 */
export function LeaderboardModal({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    // Removed from the page rather than closed: give focus back by hand.
    const before = document.activeElement as HTMLElement | null;
    if (d && !d.open) d.showModal();
    d?.querySelector<HTMLElement>('.leaderboard-close')?.focus();
    return () => { d?.close(); before?.focus?.(); };
  }, []);
  return (
    <dialog
      ref={ref} className="join-modal leaderboard-modal" aria-labelledby="lb-modal-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <h2 id="lb-modal-title" className="join-title">🏆 {t('Classement', 'Leaderboard')}</h2>
      {children}
      <div className="row"><button className="btn leaderboard-close" type="button" onClick={onClose}>{t('Fermer', 'Close')} <kbd>{t('Échap', 'Esc')}</kbd></button></div>
    </dialog>
  );
}
