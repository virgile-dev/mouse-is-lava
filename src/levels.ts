// Levels and missions. Each mission starts a fresh BlockNote editor with its
// own content, places the cursor, and checks the editor state after every
// change or selection move. Any way of reaching the goal counts, mouse
// included: the mouse just costs time.
import { TextSelection } from '@tiptap/pm/state';

export type Ed = any;
export type Combo = string[];
export type Option = { seq: Combo[]; note?: string };
export type Ctx = { sabotaged: boolean; store?: any };
export type Mission = {
  text: string | ((s: { sabotaged: boolean }) => string);
  hint: () => Option[];
  doc: any[];
  setup: (ed: Ed, ctx: Ctx) => void;
  check: (ed: Ed, ctx: Ctx) => boolean;
  sabotage?: (ed: Ed) => void;
  /** Turns on Docs' comments; `seed` adds Camille's thread on that text. */
  comments?: { seed?: { anchor: string; text: string } };
  /** Excluded from the random challenge (needs the clipboard or a timed event). */
  noRandom?: boolean;
};
export type TrackId = 'partout' | 'docs';
export type Level = { id: string; track: TrackId; title: string; skills: string; emoji: string; par: number; missions: Mission[] };
export const TRACKS: { id: TrackId; title: string; lead: string }[] = [
  { id: 'partout', title: 'Raccourcis génériques', lead: 'Les raccourcis qui marchent dans presque tous les éditeurs de texte, Docs compris.' },
  { id: 'docs', title: 'Raccourcis dans Docs', lead: 'Les raccourcis propres à Docs et à son éditeur BlockNote : blocs, titres, menu /, commentaires.' },
];

export const isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
const o = (seq: Combo[], note?: string): Option => ({ seq, note });
const os = (pc: Option[], mac: Option[]) => () => (isMac ? mac : pc);
const same = (opts: Option[]) => () => opts;

// ---------- Content builders ----------
type Part = string | [string] | [string, 'bold'];
const run = (p: Part) =>
  typeof p === 'string'
    ? { type: 'text', text: p, styles: {} }
    : { type: 'text', text: p[0], styles: { backgroundColor: 'yellow', ...(p[1] === 'bold' ? { bold: true } : {}) } };
const P = (...parts: Part[]) => ({ type: 'paragraph', content: parts.map(run) });
const H = (level: number, text: string) => ({ type: 'heading', props: { level }, content: text });
const LI = (text: string) => ({ type: 'bulletListItem', content: text });

// ---------- Editor helpers ----------
export const textOf = (b: any): string =>
  Array.isArray(b?.content) ? b.content.map((c: any) => c.text ?? '').join('') : '';
export function allBlocks(ed: Ed): any[] {
  const out: any[] = [];
  const walk = (bs: any[]) => bs.forEach((b) => { out.push(b); walk(b.children || []); });
  walk(ed.document);
  return out;
}
const byText = (ed: Ed, t: string) => allBlocks(ed).find((b) => textOf(b) === t);
const topNonEmpty = (ed: Ed) => ed.document.filter((b: any) => textOf(b).trim() || b.type !== 'paragraph');

function textblocks(ed: Ed) {
  const out: { start: number; end: number; text: string }[] = [];
  ed.prosemirrorState.doc.descendants((n: any, pos: number) => {
    if (n.isTextblock) { out.push({ start: pos + 1, end: pos + 1 + n.content.size, text: n.textContent }); return false; }
    return true;
  });
  return out;
}
function find(ed: Ed, needle: string) {
  for (const tb of textblocks(ed)) {
    const i = tb.text.indexOf(needle);
    if (i >= 0) return { from: tb.start + i, to: tb.start + i + needle.length, tb };
  }
  return null;
}
const firstStart = (ed: Ed) => textblocks(ed).find((t) => t.text)?.start ?? 1;
const lastEnd = (ed: Ed) => { const t = textblocks(ed).filter((x) => x.text); return t[t.length - 1]?.end ?? 1; };
const sel = (ed: Ed) => ed.prosemirrorState.selection;
const selText = (ed: Ed) => { const s = sel(ed); return ed.prosemirrorState.doc.textBetween(s.from, s.to, '\n'); };
function setCursor(ed: Ed, pos: number) {
  const v = ed.prosemirrorView;
  v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, pos)));
}
const cursorAtStartOf = (needle: string) => (ed: Ed) => { const f = find(ed, needle); if (f) setCursor(ed, f.tb.start); };
const cursorAtEndOf = (needle: string) => (ed: Ed) => { const f = find(ed, needle); if (f) setCursor(ed, f.tb.end); };
const cursorBefore = (needle: string) => (ed: Ed) => { const f = find(ed, needle); if (f) setCursor(ed, f.from); };
const cursorAfter = (needle: string) => (ed: Ed) => { const f = find(ed, needle); if (f) setCursor(ed, f.to); };
const blockText = (ed: Ed, start: string) => textOf(allBlocks(ed).find((b) => textOf(b).startsWith(start)));
const hasStyle = (ed: Ed, word: string, style: string) =>
  allBlocks(ed).some((b) => Array.isArray(b.content) && b.content.some((c: any) => (c.text || '').includes(word) && c.styles?.[style]));
const isType = (ed: Ed, text: string, type: string, props?: Record<string, unknown>) => {
  const b = byText(ed, text);
  return !!b && b.type === type && Object.entries(props || {}).every(([k, v]) => b.props?.[k] === v);
};

// ---------- Levels ----------
const fourLines = [P('Ordre du jour'), P('Budget 2027'), P('Recrutements'), P('Planning des livrables'), P('Questions diverses')];
const threeParas = [
  P('Introduction'),
  P('Le comité a validé le budget. Le recrutement démarre en janvier. La prochaine réunion aura lieu en mars.'),
  P('Conclusion'),
];
const PARA = 'Le comité a validé le budget. Le recrutement démarre en janvier. La prochaine réunion aura lieu en mars.';
const selectWord = (letter: string, extra?: string) =>
  os([o([['Shift', 'Mod', '→'], ['Mod', letter]], extra)], [o([['Shift', 'Alt', '→'], ['Mod', letter]], extra)]);

export const LEVELS: Level[] = [
  {
    id: 'p1', track: 'partout', title: 'Se déplacer', skills: 'Flèches, début et fin de ligne, mot à mot, haut et bas du document', emoji: '🧭', par: 30,
    missions: [
      { text: 'Descendez jusqu’à la ligne surlignée.',
        hint: same([o([['↓'], ['↓']])]),
        doc: [P('Ordre du jour'), P('Budget 2027'), P(['Questions diverses']), P('Date du prochain comité')],
        setup: cursorAtStartOf('Ordre du jour'),
        check: (ed) => textOf(ed.getTextCursorPosition().block) === 'Questions diverses' },
      { text: 'Allez à la fin de la ligne.',
        hint: os([o([['End']])], [o([['Mod', '→']])]),
        doc: [P('Le comité de pilotage se réunit jeudi à 10 h.')],
        setup: cursorAtStartOf('Le comité'),
        check: (ed) => { const s = sel(ed), f = find(ed, 'Le comité'); return !!f && s.empty && s.from === f.tb.end; } },
      { text: 'Placez le curseur juste avant le mot surligné.',
        hint: os([o([['Mod', '→']], 'plusieurs fois, un mot à chaque fois')], [o([['Alt', '→']], 'plusieurs fois, un mot à chaque fois')]),
        doc: [P('Merci de relire le compte rendu avant ', ['vendredi'], ' midi.')],
        setup: cursorAtStartOf('Merci'),
        // Word jumps stop before the space on Mac and Linux, after it on Windows.
        check: (ed) => { const s = sel(ed), f = find(ed, 'vendredi'); return !!f && s.empty && (s.from === f.from || s.from === f.from - 1); } },
      { text: 'Remontez tout en haut du document.',
        hint: os([o([['Mod', 'Home']])], [o([['Mod', '↑']])]),
        doc: fourLines, setup: cursorAtEndOf('Questions diverses'),
        check: (ed) => { const s = sel(ed); return s.empty && s.from <= firstStart(ed); } },
      { text: 'Filez tout en bas du document.',
        hint: os([o([['Mod', 'End']])], [o([['Mod', '↓']])]),
        doc: fourLines, setup: cursorAtStartOf('Ordre du jour'),
        check: (ed) => { const s = sel(ed); return s.empty && s.from >= lastEnd(ed); } },
    ],
  },
  {
    id: 'p2', track: 'partout', title: 'Sélectionner', skills: 'Maj + flèches, un mot, plusieurs mots, jusqu’au bout ou au début de la ligne', emoji: '🖍️', par: 35,
    missions: [
      { text: 'Sélectionnez le mot surligné.',
        hint: os([o([['Shift', 'Mod', '→']])], [o([['Shift', 'Alt', '→']])]),
        doc: [P('Ce point est ', ['urgent'], ' pour jeudi.')], setup: cursorBefore('urgent'),
        check: (ed) => selText(ed).trim() === 'urgent' },
      { text: 'Sélectionnez les trois mots surlignés.',
        hint: os([o([['Shift', 'Mod', '→']], 'trois fois')], [o([['Shift', 'Alt', '→']], 'trois fois')]),
        doc: [P('Merci de ', ['relire le compte'], ' rendu.')], setup: cursorBefore('relire'),
        check: (ed) => selText(ed).trim() === 'relire le compte' },
      { text: 'Sélectionnez toute la ligne, du curseur jusqu’au bout.',
        hint: os([o([['Shift', 'End']])], [o([['Shift', 'Mod', '→']])]),
        doc: [P('Envoyer le compte rendu à toute l’équipe')], setup: cursorAtStartOf('Envoyer'),
        check: (ed) => selText(ed) === 'Envoyer le compte rendu à toute l’équipe' },
      { text: 'Sélectionnez du curseur jusqu’au début de la ligne.',
        hint: os([o([['Shift', 'Home']])], [o([['Shift', 'Mod', '←']])]),
        doc: [P('Le comité se réunit jeudi à 10 h')], setup: cursorAtEndOf('Le comité'),
        check: (ed) => selText(ed) === 'Le comité se réunit jeudi à 10 h' },
      { text: 'Sélectionnez les deux lignes surlignées, et seulement elles.',
        hint: same([o([['Shift', '↓'], ['Shift', 'End']])]),
        doc: [P(['Budget 2027']), P(['Recrutements']), P('Questions diverses')], setup: cursorAtStartOf('Budget 2027'),
        check: (ed) => { const t = selText(ed); return t.includes('Budget 2027') && t.includes('Recrutements') && !t.includes('Questions'); } },
    ],
  },
  {
    id: 'p3', track: 'partout', title: 'Mettre en forme', skills: 'Gras, italique, souligné, et les retirer', emoji: '✍️', par: 30,
    missions: [
      { text: 'Mettez le mot surligné en gras.', hint: selectWord('B'),
        doc: [P('Ce point est ', ['urgent'], ' à traiter.')], setup: cursorBefore('urgent'),
        check: (ed) => hasStyle(ed, 'urgent', 'bold') },
      { text: 'Mettez le mot surligné en italique.', hint: selectWord('I'),
        doc: [P('Ce texte est encore un ', ['brouillon'], '.')], setup: cursorBefore('brouillon'),
        check: (ed) => hasStyle(ed, 'brouillon', 'italic') },
      { text: 'Soulignez le mot surligné.', hint: selectWord('U'),
        doc: [P('La présence est ', ['obligatoire'], ' jeudi.')], setup: cursorBefore('obligatoire'),
        check: (ed) => hasStyle(ed, 'obligatoire', 'underline') },
      { text: 'Retirez le gras du mot surligné.', hint: selectWord('B'),
        doc: [P('Ce point n’est plus ', ['urgent', 'bold'], ' du tout.')], setup: cursorBefore('urgent'),
        check: (ed) => !!find(ed, 'urgent') && !hasStyle(ed, 'urgent', 'bold') },
    ],
  },
  {
    id: 'p4', track: 'partout', title: 'Corriger', skills: 'Effacer un mot, annuler, rétablir, couper-coller', emoji: '🩹', par: 35,
    missions: [
      { text: 'Effacez le mot surligné, juste avant le curseur, d’un seul coup.',
        hint: os([o([['Mod', 'Backspace']])], [o([['Alt', 'Backspace']])]),
        doc: [P('Le budget est ', ['provisoirement'], ' validé.')], setup: cursorAfter('provisoirement'),
        check: (ed) => { const t = blockText(ed, 'Le budget'); return !t.includes('provisoirement') && t.includes('Le budget est') && t.includes('validé.'); } },
      { text: (s) => (s.sabotaged ? 'Le chat a marché sur le clavier 🐈 et effacé « Budget 2027 ». Annulez !' : 'Attendez… quelque chose se prépare.'),
        hint: same([o([['Mod', 'Z']])]),
        doc: [H(1, 'Comité de pilotage'), LI('Budget 2027'), LI('Recrutements'), LI('Planning')],
        setup: cursorAtEndOf('Planning'),
        sabotage: (ed) => { const b = byText(ed, 'Budget 2027'); if (b) ed.removeBlocks([b]); },
        check: (ed, s) => s.sabotaged && !!byText(ed, 'Budget 2027') },
      { text: 'Oups, « validé » vient d’être annulé. Rétablissez-le.',
        hint: os([o([['Mod', 'Y']]), o([['Mod', 'Shift', 'Z']])], [o([['Mod', 'Shift', 'Z']])]),
        doc: [P('Le budget 2027 est')],
        setup: (ed) => {
          const f = find(ed, 'Le budget'); if (!f) return;
          const v = ed.prosemirrorView;
          v.dispatch(v.state.tr.insertText(' validé', f.tb.end));
          ed.undo(); setCursor(ed, find(ed, 'Le budget')!.tb.end);
        },
        check: (ed) => blockText(ed, 'Le budget').includes('validé') },
      { text: 'Coupez la ligne surlignée et collez-la sur une nouvelle ligne tout en bas.',
        hint: os([o([['Shift', 'End'], ['Mod', 'X'], ['Mod', 'End'], ['Enter'], ['Mod', 'V']])], [o([['Shift', 'Mod', '→'], ['Mod', 'X'], ['Mod', '↓'], ['Enter'], ['Mod', 'V']])]),
        doc: [P(['Questions diverses']), P('Budget 2027'), P('Planning')],
        noRandom: true,
        setup: cursorAtStartOf('Questions diverses'),
        check: (ed) => {
          const t = topNonEmpty(ed);
          return textOf(t[t.length - 1]) === 'Questions diverses' && allBlocks(ed).filter((b) => textOf(b).includes('Questions')).length === 1;
        } },
    ],
  },
  {
    id: 'd1', track: 'docs', title: 'Structurer', skills: 'Titres, listes, cases à cocher, retrait', emoji: '🧱', par: 40,
    missions: [
      { text: 'Transformez la ligne en titre 1.',
        hint: same([o([['#'], ['Space']]), o([['Mod', 'Alt', '1']])]),
        doc: [P('Compte rendu du comité')], setup: cursorAtStartOf('Compte rendu'),
        check: (ed) => isType(ed, 'Compte rendu du comité', 'heading', { level: 1 }) },
      { text: 'Transformez la ligne en titre 2.',
        hint: same([o([['##'], ['Space']]), o([['Mod', 'Alt', '2']])]),
        doc: [P('Décisions')], setup: cursorAtStartOf('Décisions'),
        check: (ed) => isType(ed, 'Décisions', 'heading', { level: 2 }) },
      { text: 'Transformez la ligne en liste à puces.',
        hint: same([o([['-'], ['Space']]), o([['Mod', 'Shift', '8']])]),
        doc: [P('Budget validé')], setup: cursorAtStartOf('Budget'),
        check: (ed) => isType(ed, 'Budget validé', 'bulletListItem') },
      { text: 'Transformez la ligne en liste numérotée.',
        hint: same([o([['1.'], ['Space']]), o([['Mod', 'Shift', '7']])]),
        doc: [P('Envoyer l’invitation')], setup: cursorAtStartOf('Envoyer'),
        check: (ed) => isType(ed, 'Envoyer l’invitation', 'numberedListItem') },
      { text: 'Transformez la ligne en case à cocher.',
        hint: same([o([['Mod', 'Shift', '9']]), o([['[ ]'], ['Space']])]),
        doc: [P('Réserver la salle')], setup: cursorAtStartOf('Réserver'),
        check: (ed) => isType(ed, 'Réserver la salle', 'checkListItem') },
      { text: 'Rangez « Deux développeuses » sous « Recrutements ».',
        hint: same([o([['Tab']], 'Maj + Tab pour ressortir')]),
        doc: [LI('Recrutements'), LI('Deux développeuses')], setup: cursorAtStartOf('Deux'),
        check: (ed) => (byText(ed, 'Recrutements')?.children || []).some((c: any) => textOf(c) === 'Deux développeuses') },
    ],
  },
  {
    id: 'd2', track: 'docs', title: 'Blocs', skills: 'Sélectionner un bloc ou tout le document, déplacer un bloc', emoji: '🔀', par: 30,
    missions: [
      { text: 'Sélectionnez tout le paragraphe du milieu.',
        hint: same([o([['Mod', 'A']])]),
        doc: threeParas, setup: (ed) => { const f = find(ed, 'Le recrutement'); if (f) setCursor(ed, f.from); },
        check: (ed) => selText(ed) === PARA },
      { text: 'Sélectionnez tout le document.',
        hint: same([o([['Mod', 'A'], ['Mod', 'A']])]),
        doc: threeParas, setup: (ed) => { const f = find(ed, 'Le recrutement'); if (f) setCursor(ed, f.from); },
        check: (ed) => { const s = sel(ed); return s.from <= firstStart(ed) && s.to >= lastEnd(ed); } },
      { text: 'Descendez « Questions diverses » tout en bas.',
        hint: same([o([['Mod', 'Shift', '↓']], 'plusieurs fois')]),
        doc: [H(1, 'Comité de pilotage'), P('Questions diverses'), P('Budget 2027'), P('Recrutements'), P('Planning')],
        setup: cursorAtEndOf('Questions diverses'),
        check: (ed) => { const t = topNonEmpty(ed); return textOf(t[t.length - 1]) === 'Questions diverses'; } },
      { text: 'Remontez « Ordre du jour » tout en haut.',
        hint: same([o([['Mod', 'Shift', '↑']], 'plusieurs fois')]),
        doc: [P('Budget 2027'), P('Planning'), P('Ordre du jour')],
        setup: cursorAtEndOf('Ordre du jour'),
        check: (ed) => textOf(ed.document[0]) === 'Ordre du jour' },
    ],
  },
  {
    id: 'd3', track: 'docs', title: 'Commandes', skills: 'Barré, code, menu /, émojis, tableaux, blocs de code', emoji: '⚡', par: 50,
    missions: [
      { text: 'Barrez le mot surligné.',
        hint: os([o([['Shift', 'Mod', '→'], ['Mod', 'Shift', 'S']])], [o([['Shift', 'Alt', '→'], ['Mod', 'Shift', 'S']])]),
        doc: [P('Le point 4 est ', ['annulé'], '.')], setup: cursorBefore('annulé'),
        check: (ed) => hasStyle(ed, 'annulé', 'strike') },
      { text: 'Formatez la commande surlignée en code.', hint: selectWord('E', 'sélectionnez les deux mots'),
        doc: [P('Lancez ', ['npm install'], ' avant la démo.')], setup: cursorBefore('npm install'),
        check: (ed) => hasStyle(ed, 'npm install', 'code') },
      { text: 'Sur la ligne vide, insérez une citation avec le menu /.',
        hint: same([o([['/'], ['citation'], ['Enter']])]),
        doc: [H(1, 'Comité de pilotage'), P('')], setup: (ed) => { const tb = textblocks(ed); setCursor(ed, tb[1].start); },
        check: (ed) => allBlocks(ed).some((b) => b.type === 'quote') },
      { text: 'Ajoutez l’émoji 🎉 à la fin de la phrase.',
        hint: same([o([[':tada'], ['Enter']], 'le nom court de l’émoji, en anglais')]),
        doc: [P('Bravo à toute l’équipe ')], setup: cursorAtEndOf('Bravo'),
        check: (ed) => allBlocks(ed).some((b) => textOf(b).includes('🎉')) },
      { text: 'Sur la ligne vide, insérez un tableau.',
        hint: same([o([['/'], ['tableau'], ['Enter']])]),
        doc: [P('Répartition des tâches'), P('')], setup: (ed) => { const tb = textblocks(ed); setCursor(ed, tb[1].start); },
        check: (ed) => allBlocks(ed).some((b) => b.type === 'table') },
      { text: 'Sur la ligne vide, insérez un bloc de code.',
        hint: same([o([['```'], ['Space']]), o([['/'], ['code'], ['Enter']])]),
        doc: [P('Commande d’installation :'), P('')], setup: (ed) => { const tb = textblocks(ed); setCursor(ed, tb[1].start); },
        check: (ed) => allBlocks(ed).some((b) => b.type === 'codeBlock') },
    ],
  },
  {
    id: 'd4', track: 'docs', title: 'Commenter', skills: 'Créer un commentaire, répondre, publier', emoji: '💬', par: 45,
    missions: [
      { text: 'Commentez « 12 000 € » : sélectionnez-le, cliquez sur 💬 (clic offert), écrivez, publiez.',
        hint: os([o([['Shift', 'Mod', '→']], 'jusqu’à €'), o([['clic 💬'], ['Mod', 'Enter']])], [o([['Shift', 'Alt', '→']], 'jusqu’à €'), o([['clic 💬'], ['Mod', 'Enter']])]),
        comments: {}, noRandom: true,
        doc: [P('Le budget prévu est de ', ['12 000 €'], ' pour 2027.')], setup: cursorBefore('12 000 €'),
        check: (_ed, c) => [...c.store.getThreads().values()].some((t: any) => !t.deletedAt && t.comments[0]?.userId === 'me') },
      { text: 'Ouvrez le fil de Camille (clic offert), puis répondez et publiez sans la souris.',
        hint: same([o([['clic'], ['Tab']], 'plusieurs fois, jusqu’à la zone de réponse'), o([['Mod', 'Enter']], 'pour publier')]),
        comments: { seed: { anchor: 'jeudi à 10 h', text: 'On confirme bien jeudi à 10 h ?' } }, noRandom: true,
        doc: [P('Le comité se réunit jeudi à 10 h en salle 4.')], setup: cursorAtEndOf('Le comité'),
        check: (_ed, c) => [...c.store.getThreads().values()].some((t: any) => t.comments.length >= 2) },
    ],
  },
];
