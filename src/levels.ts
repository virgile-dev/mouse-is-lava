// Levels and missions. Each mission starts a fresh BlockNote editor with its
// own content, places the cursor, and checks the editor state after every
// change or selection move. Any way of reaching the goal counts, mouse
// included: the mouse just costs time.
import { TextSelection } from '@tiptap/pm/state';
import { DOCS, LINK_TO_BLOCK_CLASS, docUrl } from './docslinks';
import { ME } from './comments';
import { t } from './i18n';

export type Ed = any;
export type Combo = string[];
export type Option = { seq: Combo[]; note?: string };
export type Ctx = { sabotaged: boolean; store?: any; presented?: boolean };
export type Mission = {
  text: string | ((s: { sabotaged: boolean }) => string);
  hint: () => Option[];
  doc: any[];
  setup: (ed: Ed, ctx: Ctx) => void;
  check: (ed: Ed, ctx: Ctx) => boolean;
  sabotage?: (ed: Ed) => void;
  /** Turns on Docs' comments; `seed` adds Camille's thread on that text. */
  comments?: { seed?: { anchor: string; text: string } };
  /** Clicks that cost nothing: what Docs only offers to the mouse. */
  freeClicks?: string;
  /** Excluded from the random challenge (needs the clipboard or a timed event). */
  noRandom?: boolean;
  /** Shows the document's "…" menu and listens for the presentation shortcut. */
  present?: boolean;
};
export type TrackId = 'partout' | 'docs';
export type Level = { id: string; track: TrackId; title: string; skills: string; emoji: string; par: number; missions: Mission[] };
export const TRACKS: { id: TrackId; title: string; lead: string }[] = [
  { id: 'partout', title: t('Raccourcis génériques', 'Universal shortcuts'), lead: t('Les raccourcis qui marchent dans presque tous les éditeurs de texte, Docs compris.', 'The shortcuts that work in almost every text editor, Docs included.') },
  { id: 'docs', title: t('Raccourcis dans Docs', 'Docs shortcuts'), lead: t('Les raccourcis propres à Docs et à son éditeur BlockNote : blocs, titres, menu /, mentions, liens, commentaires.', 'The shortcuts specific to Docs and its BlockNote editor: blocks, headings, the / menu, mentions, links, comments.') },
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
const HH = (level: number, text: string) => ({ type: 'heading', props: { level }, content: [run([text])] });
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
const select = (needle: string) => (ed: Ed) => {
  const f = find(ed, needle); if (!f) return;
  const v = ed.prosemirrorView;
  v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, f.from, f.to)));
};
const blockText = (ed: Ed, start: string) => textOf(allBlocks(ed).find((b) => textOf(b).startsWith(start)));
const hasStyle = (ed: Ed, word: string, style: string) =>
  allBlocks(ed).some((b) => Array.isArray(b.content) && b.content.some((c: any) => (c.text || '').includes(word) && c.styles?.[style]));
/** The inline content of the doc (mentions, links) of a type. */
const inlines = (ed: Ed, type: string): any[] =>
  allBlocks(ed).flatMap((b) => (Array.isArray(b.content) ? b.content.filter((c: any) => c.type === type) : []));
const lower = (s: string) => s.normalize('NFC').toLocaleLowerCase();
/** Positions of every occurrence of a word in the doc, whatever its case. */
function occurrences(ed: Ed, needle: string) {
  const out: { from: number; to: number }[] = [];
  for (const tb of textblocks(ed)) {
    const text = lower(tb.text), n = lower(needle);
    for (let i = text.indexOf(n); i >= 0; i = text.indexOf(n, i + 1)) out.push({ from: tb.start + i, to: tb.start + i + n.length });
  }
  return out;
}
const isType = (ed: Ed, text: string, type: string, props?: Record<string, unknown>) => {
  const b = byText(ed, text);
  return !!b && b.type === type && Object.entries(props || {}).every(([k, v]) => b.props?.[k] === v);
};

// ---------- Presentation level ----------
const S = {
  title: t('Bilan du trimestre', 'Quarterly review'),
  titleDone: t('Bilan du trimestre 🚀', 'Quarterly review 🚀'),
  figures: t('Chiffres clés', 'Key figures'),
  b1: t('Budget tenu', 'Budget on track'),
  b2: t('Trois recrutements', 'Three new hires'),
  b3: t('Lancement en mars', 'Launch in March'),
  thanks: t('Merci !', 'Thank you!'),
};
// A small bar chart, so the slides have a real image without a network call.
const CHART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" rx="14" fill="#f3f1fa"/><g fill="#3d4fe0"><rect x="40" y="110" width="44" height="60" rx="6"/><rect x="104" y="80" width="44" height="90" rx="6"/><rect x="168" y="56" width="44" height="114" rx="6"/></g><rect x="232" y="30" width="44" height="140" rx="6" fill="#ff7a1a"/><rect x="28" y="170" width="264" height="3" fill="#62647d"/></svg>`;
const CHART = { type: 'image', props: { url: 'data:image/svg+xml,' + encodeURIComponent(CHART_SVG), previewWidth: 280 } };
const DIVIDER = { type: 'divider' };
const cols = (left: any[], right: any[]) => ({ type: 'columnList', children: [{ type: 'column', children: left }, { type: 'column', children: right }] });
const bullets = [LI(S.b1), LI(S.b2), LI(S.b3)];
const deck = [H(1, S.titleDone), DIVIDER, cols([CHART], [H(2, S.figures), ...bullets]), DIVIDER, P(S.thanks)];
const onEmptyLine = (ed: Ed) => { const tb = textblocks(ed).find((x) => !x.text); if (tb) setCursor(ed, tb.start); };
const typesOf = (ed: Ed) => topNonEmpty(ed).map((b: any) => b.type);

// ---------- Levels ----------
// The words the missions look for, in the language of the page.
const W = {
  agenda: t('Ordre du jour', 'Agenda'),
  budget: t('Budget 2027', '2027 budget'),
  hiring: t('Recrutements', 'Recruitment'),
  planning: t('Planning des livrables', 'Delivery schedule'),
  aob: t('Questions diverses', 'Any other business'),
  steering: t('Comité de pilotage', 'Steering committee'),
  decisions: t('Décisions', 'Decisions'),
};
const fourLines = [P(W.agenda), P(W.budget), P(W.hiring), P(W.planning), P(W.aob)];
const PARA = t(
  'Le comité a validé le budget. Le recrutement démarre en janvier. La prochaine réunion aura lieu en mars.',
  'The committee approved the budget. Recruitment starts in January. The next meeting is in March.',
);
const PARA_MID = t('Le recrutement', 'Recruitment starts');
const threeParas = [P('Introduction'), P(PARA), P('Conclusion')];
const selectWord = (letter: string, extra?: string) =>
  os([o([['Shift', 'Mod', '→'], ['Mod', letter]], extra)], [o([['Shift', 'Alt', '→'], ['Mod', letter]], extra)]);
const oneWordAtATime = t('plusieurs fois, un mot à chaque fois', 'several times, one word each time');
const severalTimes = t('plusieurs fois', 'several times');

// Texts of single-line missions.
const L = {
  meets: t('Le comité de pilotage se réunit jeudi à 10 h.', 'The steering committee meets on Thursday at 10 am.'),
  sendAll: t('Envoyer le compte rendu à toute l’équipe', 'Send the minutes to the whole team'),
  meetsShort: t('Le comité se réunit jeudi à 10 h', 'The committee meets on Thursday at 10 am'),
  budgetIs: t('Le budget est', 'The budget is'),
  approved: t('validé', 'approved'),
  provisionally: t('provisoirement', 'provisionally'),
  budget27: t('Le budget 2027 est', 'The 2027 budget is'),
  minutes: t('Compte rendu du comité', 'Committee minutes'),
  decisions: t('Décisions', 'Decisions'),
  budgetOk: t('Budget validé', 'Budget approved'),
  invite: t('Envoyer l’invitation', 'Send the invitation'),
  room: t('Réserver la salle', 'Book the room'),
  devs: t('Deux développeuses', 'Two developers'),
  urgent: 'urgent',
  draft: t('brouillon', 'draft'),
  mandatory: t('obligatoire', 'mandatory'),
  cancelled: t('annulé', 'cancelled'),
};

export const LEVELS: Level[] = [
  {
    id: 'p1', track: 'partout', title: t('Se déplacer', 'Move around'), skills: t('Flèches, début et fin de ligne, mot à mot, haut et bas du document', 'Arrows, start and end of line, word by word, top and bottom of the document'), emoji: '🧭', par: 30,
    missions: [
      { text: t('Descendez jusqu’à la ligne surlignée.', 'Go down to the highlighted line.'),
        hint: same([o([['↓'], ['↓']])]),
        doc: [P(W.agenda), P(W.budget), P([W.aob]), P(t('Date du prochain comité', 'Date of the next committee'))],
        setup: cursorAtStartOf(W.agenda),
        check: (ed) => textOf(ed.getTextCursorPosition().block) === W.aob },
      { text: t('Allez à la fin de la ligne.', 'Go to the end of the line.'),
        hint: os([o([['End']])], [o([['Mod', '→']])]),
        doc: [P(L.meets)],
        setup: cursorAtStartOf(L.meets),
        check: (ed) => { const s = sel(ed), f = find(ed, L.meets); return !!f && s.empty && s.from === f.tb.end; } },
      { text: t('Placez le curseur juste avant le mot surligné.', 'Put the cursor just before the highlighted word.'),
        hint: os([o([['Mod', '→']], oneWordAtATime)], [o([['Alt', '→']], oneWordAtATime)]),
        doc: [P(t('Merci de relire le compte rendu avant ', 'Please review the minutes before '), [t('vendredi', 'Friday')], t(' midi.', ' noon.'))],
        setup: cursorAtStartOf(t('Merci', 'Please')),
        // Word jumps stop before the space on Mac and Linux, after it on Windows.
        check: (ed) => { const s = sel(ed), f = find(ed, t('vendredi', 'Friday')); return !!f && s.empty && (s.from === f.from || s.from === f.from - 1); } },
      { text: t('Remontez tout en haut du document.', 'Go back up to the very top of the document.'),
        hint: os([o([['Mod', 'Home']])], [o([['Mod', '↑']])]),
        doc: fourLines, setup: cursorAtEndOf(W.aob),
        check: (ed) => { const s = sel(ed); return s.empty && s.from <= firstStart(ed); } },
      { text: t('Filez tout en bas du document.', 'Jump to the very bottom of the document.'),
        hint: os([o([['Mod', 'End']])], [o([['Mod', '↓']])]),
        doc: fourLines, setup: cursorAtStartOf(W.agenda),
        check: (ed) => { const s = sel(ed); return s.empty && s.from >= lastEnd(ed); } },
    ],
  },
  {
    id: 'p2', track: 'partout', title: t('Sélectionner', 'Select'), skills: t('Maj + flèches, un mot, plusieurs mots, jusqu’au bout ou au début de la ligne', 'Shift + arrows, one word, several words, to the end or the start of the line'), emoji: '🖍️', par: 35,
    missions: [
      { text: t('Sélectionnez le mot surligné.', 'Select the highlighted word.'),
        hint: os([o([['Shift', 'Mod', '→']])], [o([['Shift', 'Alt', '→']])]),
        doc: [P(t('Ce point est ', 'This item is '), [L.urgent], t(' pour jeudi.', ' for Thursday.'))], setup: cursorBefore(L.urgent),
        check: (ed) => selText(ed).trim() === L.urgent },
      { text: t('Sélectionnez les trois mots surlignés.', 'Select the three highlighted words.'),
        hint: os([o([['Shift', 'Mod', '→']], t('trois fois', 'three times'))], [o([['Shift', 'Alt', '→']], t('trois fois', 'three times'))]),
        doc: [P(t('Merci de ', 'Please '), [t('relire le compte', 'review the whole')], t(' rendu.', ' report.'))], setup: cursorBefore(t('relire', 'review')),
        check: (ed) => selText(ed).trim() === t('relire le compte', 'review the whole') },
      { text: t('Sélectionnez toute la ligne, du curseur jusqu’au bout.', 'Select the whole line, from the cursor to the end.'),
        hint: os([o([['Shift', 'End']])], [o([['Shift', 'Mod', '→']])]),
        doc: [P(L.sendAll)], setup: cursorAtStartOf(L.sendAll),
        check: (ed) => selText(ed) === L.sendAll },
      { text: t('Sélectionnez du curseur jusqu’au début de la ligne.', 'Select from the cursor to the start of the line.'),
        hint: os([o([['Shift', 'Home']])], [o([['Shift', 'Mod', '←']])]),
        doc: [P(L.meetsShort)], setup: cursorAtEndOf(L.meetsShort),
        check: (ed) => selText(ed) === L.meetsShort },
      { text: t('Sélectionnez les deux lignes surlignées, et seulement elles.', 'Select the two highlighted lines, and only them.'),
        hint: same([o([['Shift', '↓'], ['Shift', 'End']])]),
        doc: [P([W.budget]), P([W.hiring]), P(W.aob)], setup: cursorAtStartOf(W.budget),
        check: (ed) => { const s = selText(ed); return s.includes(W.budget) && s.includes(W.hiring) && !s.includes(W.aob.slice(0, 5)); } },
    ],
  },
  {
    id: 'p3', track: 'partout', title: t('Mettre en forme', 'Format'), skills: t('Gras, italique, souligné, et les retirer', 'Bold, italic, underline, and removing them'), emoji: '✍️', par: 30,
    missions: [
      { text: t('Mettez le mot surligné en gras.', 'Make the highlighted word bold.'), hint: selectWord('B'),
        doc: [P(t('Ce point est ', 'This item is '), [L.urgent], t(' à traiter.', ' to handle.'))], setup: cursorBefore(L.urgent),
        check: (ed) => hasStyle(ed, L.urgent, 'bold') },
      { text: t('Mettez le mot surligné en italique.', 'Make the highlighted word italic.'), hint: selectWord('I'),
        doc: [P(t('Ce texte est encore un ', 'This text is still a '), [L.draft], '.')], setup: cursorBefore(L.draft),
        check: (ed) => hasStyle(ed, L.draft, 'italic') },
      { text: t('Soulignez le mot surligné.', 'Underline the highlighted word.'), hint: selectWord('U'),
        doc: [P(t('La présence est ', 'Attendance is '), [L.mandatory], t(' jeudi.', ' on Thursday.'))], setup: cursorBefore(L.mandatory),
        check: (ed) => hasStyle(ed, L.mandatory, 'underline') },
      { text: t('Retirez le gras du mot surligné.', 'Remove the bold from the highlighted word.'), hint: selectWord('B'),
        doc: [P(t('Ce point n’est plus ', 'This item is no longer '), [L.urgent, 'bold'], t(' du tout.', ' at all.'))], setup: cursorBefore(L.urgent),
        check: (ed) => !!find(ed, L.urgent) && !hasStyle(ed, L.urgent, 'bold') },
    ],
  },
  {
    id: 'p4', track: 'partout', title: t('Corriger', 'Fix'), skills: t('Effacer un mot, annuler, rétablir, couper-coller', 'Delete a word, undo, redo, cut and paste'), emoji: '🩹', par: 35,
    missions: [
      { text: t('Effacez le mot surligné, juste avant le curseur, d’un seul coup.', 'Delete the highlighted word, just before the cursor, in one go.'),
        hint: os([o([['Mod', 'Backspace']])], [o([['Alt', 'Backspace']])]),
        doc: [P(`${L.budgetIs} `, [L.provisionally], ` ${L.approved}.`)], setup: cursorAfter(L.provisionally),
        check: (ed) => { const s = blockText(ed, L.budgetIs); return !s.includes(L.provisionally) && s.includes(L.budgetIs) && s.includes(`${L.approved}.`); } },
      { text: (s) => (s.sabotaged
          ? t(`Le chat a marché sur le clavier 🐈 et effacé « ${W.budget} ». Annulez !`, `The cat walked on the keyboard 🐈 and deleted “${W.budget}”. Undo!`)
          : t('Attendez… quelque chose se prépare.', 'Wait… something is brewing.')),
        hint: same([o([['Mod', 'Z']])]),
        doc: [H(1, W.steering), LI(W.budget), LI(W.hiring), LI(W.planning)],
        setup: cursorAtEndOf(W.planning),
        sabotage: (ed) => { const b = byText(ed, W.budget); if (b) ed.removeBlocks([b]); },
        check: (ed, s) => s.sabotaged && !!byText(ed, W.budget) },
      { text: t(`Oups, « ${L.approved} » vient d’être annulé. Rétablissez-le.`, `Oops, “${L.approved}” was just undone. Redo it.`),
        hint: os([o([['Mod', 'Y']]), o([['Mod', 'Shift', 'Z']])], [o([['Mod', 'Shift', 'Z']])]),
        doc: [P(L.budget27)],
        setup: (ed) => {
          const f = find(ed, L.budget27); if (!f) return;
          const v = ed.prosemirrorView;
          v.dispatch(v.state.tr.insertText(` ${L.approved}`, f.tb.end));
          ed.undo(); setCursor(ed, find(ed, L.budget27)!.tb.end);
        },
        check: (ed) => blockText(ed, L.budget27).includes(L.approved) },
      { text: t('Coupez la ligne surlignée et collez-la sur une nouvelle ligne tout en bas.', 'Cut the highlighted line and paste it on a new line at the very bottom.'),
        hint: os([o([['Shift', 'End'], ['Mod', 'X'], ['Mod', 'End'], ['Enter'], ['Mod', 'V']])], [o([['Shift', 'Mod', '→'], ['Mod', 'X'], ['Mod', '↓'], ['Enter'], ['Mod', 'V']])]),
        doc: [P([W.aob]), P(W.budget), P(W.planning)],
        noRandom: true,
        setup: cursorAtStartOf(W.aob),
        check: (ed) => {
          const top = topNonEmpty(ed);
          return textOf(top[top.length - 1]) === W.aob && allBlocks(ed).filter((b) => textOf(b).includes(W.aob)).length === 1;
        } },
    ],
  },
  {
    id: 'd1', track: 'docs', title: t('Structurer', 'Structure'), skills: t('Titres, listes, cases à cocher, retrait', 'Headings, lists, checkboxes, indent'), emoji: '🧱', par: 40,
    missions: [
      { text: t('Transformez la ligne en titre 1.', 'Turn the line into a heading 1.'),
        hint: same([o([['#'], ['Space']]), o([['Mod', 'Alt', '1']])]),
        doc: [P(L.minutes)], setup: cursorAtStartOf(L.minutes),
        check: (ed) => isType(ed, L.minutes, 'heading', { level: 1 }) },
      { text: t('Transformez la ligne en titre 2.', 'Turn the line into a heading 2.'),
        hint: same([o([['##'], ['Space']]), o([['Mod', 'Alt', '2']])]),
        doc: [P(L.decisions)], setup: cursorAtStartOf(L.decisions),
        check: (ed) => isType(ed, L.decisions, 'heading', { level: 2 }) },
      { text: t('Transformez la ligne en liste à puces.', 'Turn the line into a bulleted list.'),
        hint: same([o([['-'], ['Space']]), o([['Mod', 'Shift', '8']])]),
        doc: [P(L.budgetOk)], setup: cursorAtStartOf(L.budgetOk),
        check: (ed) => isType(ed, L.budgetOk, 'bulletListItem') },
      { text: t('Transformez la ligne en liste numérotée.', 'Turn the line into a numbered list.'),
        hint: same([o([['1.'], ['Space']]), o([['Mod', 'Shift', '7']])]),
        doc: [P(L.invite)], setup: cursorAtStartOf(L.invite),
        check: (ed) => isType(ed, L.invite, 'numberedListItem') },
      { text: t('Transformez la ligne en case à cocher.', 'Turn the line into a checkbox.'),
        hint: same([o([['Mod', 'Shift', '9']]), o([['[ ]'], ['Space']])]),
        doc: [P(L.room)], setup: cursorAtStartOf(L.room),
        check: (ed) => isType(ed, L.room, 'checkListItem') },
      { text: t(`Indentez « ${L.devs} » sous « ${W.hiring} ».`, `Indent “${L.devs}” under “${W.hiring}”.`),
        hint: same([o([['Tab']], t('Maj + Tab pour désindenter', 'Shift + Tab to outdent'))]),
        doc: [LI(W.hiring), LI(L.devs)], setup: cursorAtStartOf(L.devs),
        check: (ed) => (byText(ed, W.hiring)?.children || []).some((c: any) => textOf(c) === L.devs) },
    ],
  },
  {
    id: 'd2', track: 'docs', title: t('Blocs', 'Blocks'), skills: t('Sélectionner un bloc ou tout le document, déplacer un bloc', 'Select a block or the whole document, move a block'), emoji: '🔀', par: 30,
    missions: [
      { text: t('Sélectionnez tout le paragraphe du milieu.', 'Select the whole middle paragraph.'),
        hint: same([o([['Mod', 'A']])]),
        doc: threeParas, setup: (ed) => { const f = find(ed, PARA_MID); if (f) setCursor(ed, f.from); },
        check: (ed) => selText(ed) === PARA },
      { text: t('Sélectionnez tout le document.', 'Select the whole document.'),
        hint: same([o([['Mod', 'A'], ['Mod', 'A']])]),
        doc: threeParas, setup: (ed) => { const f = find(ed, PARA_MID); if (f) setCursor(ed, f.from); },
        check: (ed) => { const s = sel(ed); return s.from <= firstStart(ed) && s.to >= lastEnd(ed); } },
      { text: t(`Descendez « ${W.aob} » tout en bas.`, `Move “${W.aob}” down to the very bottom.`),
        hint: same([o([['Mod', 'Shift', '↓']], severalTimes)]),
        doc: [H(1, W.steering), P(W.aob), P(W.budget), P(W.hiring), P(W.planning)],
        setup: cursorAtEndOf(W.aob),
        check: (ed) => { const top = topNonEmpty(ed); return textOf(top[top.length - 1]) === W.aob; } },
      { text: t(`Remontez « ${W.agenda} » tout en haut.`, `Move “${W.agenda}” up to the very top.`),
        hint: same([o([['Mod', 'Shift', '↑']], severalTimes)]),
        doc: [P(W.budget), P(W.planning), P(W.agenda)],
        setup: cursorAtEndOf(W.agenda),
        check: (ed) => textOf(ed.document[0]) === W.agenda },
    ],
  },
  {
    id: 'd3', track: 'docs', title: t('Commandes', 'Commands'), skills: t('Barré, code, menu /, émojis, tableaux, blocs de code', 'Strikethrough, code, the / menu, emojis, tables, code blocks'), emoji: '⚡', par: 50,
    missions: [
      { text: t('Barrez le mot surligné.', 'Strike through the highlighted word.'),
        hint: os([o([['Shift', 'Mod', '→'], ['Mod', 'Shift', 'S']])], [o([['Shift', 'Alt', '→'], ['Mod', 'Shift', 'S']])]),
        doc: [P(t('Le point 4 est ', 'Item 4 is '), [L.cancelled], '.')], setup: cursorBefore(L.cancelled),
        check: (ed) => hasStyle(ed, L.cancelled, 'strike') },
      { text: t('Formatez la commande surlignée en code.', 'Format the highlighted command as code.'), hint: selectWord('E', t('sélectionnez les deux mots', 'select both words')),
        doc: [P(t('Lancez ', 'Run '), ['npm install'], t(' avant la démo.', ' before the demo.'))], setup: cursorBefore('npm install'),
        check: (ed) => hasStyle(ed, 'npm install', 'code') },
      { text: t('Sur la ligne vide, insérez une citation avec le menu /.', 'On the empty line, insert a quote with the / menu.'),
        hint: same([o([['/'], [t('citation', 'quote')], ['Enter']])]),
        doc: [H(1, W.steering), P('')], setup: (ed) => { const tb = textblocks(ed); setCursor(ed, tb[1].start); },
        check: (ed) => allBlocks(ed).some((b) => b.type === 'quote') },
      { text: t('Ajoutez l’émoji 🎉 à la fin de la phrase.', 'Add the 🎉 emoji at the end of the sentence.'),
        hint: same([o([[':tada'], ['Enter']], t('le nom court de l’émoji, en anglais', 'the emoji’s short name'))]),
        doc: [P(t('Bravo à toute l’équipe ', 'Well done, everyone '))], setup: cursorAtEndOf(t('Bravo', 'Well done')),
        check: (ed) => allBlocks(ed).some((b) => textOf(b).includes('🎉')) },
      { text: t('Sur la ligne vide, insérez un tableau.', 'On the empty line, insert a table.'),
        hint: same([o([['/'], [t('tableau', 'table')], ['Enter']])]),
        doc: [P(t('Répartition des tâches', 'Task assignment')), P('')], setup: (ed) => { const tb = textblocks(ed); setCursor(ed, tb[1].start); },
        check: (ed) => allBlocks(ed).some((b) => b.type === 'table') },
      { text: t('Sur la ligne vide, insérez un bloc de code.', 'On the empty line, insert a code block.'),
        hint: same([o([['```'], ['Space']]), o([['/'], ['code'], ['Enter']])]),
        doc: [P(t('Commande d’installation :', 'Install command:')), P('')], setup: (ed) => { const tb = textblocks(ed); setCursor(ed, tb[1].start); },
        check: (ed) => allBlocks(ed).some((b) => b.type === 'codeBlock') },
    ],
  },
  // 'd5', not 'd4': d4 was the comments level, and old scores still carry that id.
  {
    id: 'd5', track: 'docs', title: t('Présenter', 'Present'), skills: t('Diviseurs, colonnes, image, puis le mode présentation', 'Dividers, columns, images, then presentation mode'), emoji: '🎬', par: 75,
    missions: [
      { text: t('Sur la ligne vide, insérez un diviseur avec trois tirets.', 'On the empty line, insert a divider with three dashes.'),
        hint: same([o([['---']])]),
        doc: [H(1, S.title), P(''), P(S.thanks)], setup: onEmptyLine,
        check: (ed) => allBlocks(ed).some((b) => b.type === 'divider') },
      { text: t('Sur la ligne vide, insérez un diviseur avec le menu /.', 'On the empty line, insert a divider with the / menu.'),
        hint: same([o([['/'], [t('diviseur', 'divider')], ['Enter']])]),
        doc: [H(2, S.figures), LI(S.b1), P(''), P(S.thanks)], setup: onEmptyLine,
        check: (ed) => allBlocks(ed).some((b) => b.type === 'divider') },
      { text: t('Sur la ligne vide, insérez deux colonnes.', 'On the empty line, insert two columns.'),
        hint: same([o([['/'], [t('colonnes', 'columns')], ['Enter']])]),
        doc: [H(1, S.title), P('')], setup: onEmptyLine,
        check: (ed) => allBlocks(ed).some((b) => b.type === 'columnList' && b.children.length >= 2) },
      { text: t('Dans la colonne de gauche, insérez une image.', 'In the left column, insert an image.'),
        hint: same([o([['/'], ['image'], ['Enter']])]),
        doc: [H(1, S.title), cols([P('')], [P(S.figures), LI(S.b1), LI(S.b2)])], setup: onEmptyLine,
        check: (ed) => allBlocks(ed).some((b) => b.type === 'image') },
      { text: t(`Transformez « ${S.figures} » en titre 2.`, `Turn “${S.figures}” into a heading 2.`),
        hint: same([o([['##'], ['Space']]), o([['Mod', 'Alt', '2']])]),
        doc: [H(1, S.title), cols([CHART], [P(S.figures), LI(S.b1), LI(S.b2)])], setup: cursorAtStartOf(S.figures),
        check: (ed) => isType(ed, S.figures, 'heading', { level: 2 }) },
      { text: t(`Ajoutez le point « ${S.b3} » à la fin de la liste.`, `Add “${S.b3}” at the end of the list.`),
        hint: same([o([['Enter'], [S.b3]])]),
        doc: [H(1, S.title), cols([CHART], [H(2, S.figures), LI(S.b1), LI(S.b2)])], setup: cursorAtEndOf(S.b2),
        check: (ed) => isType(ed, S.b3, 'bulletListItem') },
      { text: t('Ajoutez l’émoji 🚀 à la fin du titre.', 'Add the 🚀 emoji at the end of the title.'),
        hint: same([o([[':rocket'], ['Enter']], t('le nom court de l’émoji, en anglais', 'the emoji’s short name'))]),
        doc: [H(1, S.title), cols([CHART], [H(2, S.figures), ...bullets])], setup: cursorAtEndOf(S.title),
        check: (ed) => textOf(ed.document[0]).includes('🚀') },
      { text: t('Insérez un diviseur entre le titre et les colonnes.', 'Insert a divider between the title and the columns.'),
        hint: same([o([['Enter'], ['---']])]),
        doc: [H(1, S.titleDone), cols([CHART], [H(2, S.figures), ...bullets])], setup: cursorAtEndOf(S.titleDone),
        check: (ed) => typesOf(ed).join() === 'heading,divider,columnList' },
      { text: t(`Insérez un diviseur entre les colonnes et « ${S.thanks} ».`, `Insert a divider between the columns and “${S.thanks}”.`),
        hint: same([o([['Enter'], ['↑'], ['---']])]),
        doc: [H(1, S.titleDone), DIVIDER, cols([CHART], [H(2, S.figures), ...bullets]), P(S.thanks)], setup: cursorAtStartOf(S.thanks),
        check: (ed) => typesOf(ed).join() === 'heading,divider,columnList,divider,paragraph' },
      { text: t('Lancez la présentation.', 'Start the presentation.'),
        hint: same([o([['Mod', 'Alt', 'P']]), o([['…'], [t('Présenter', 'Present')]], t('le menu en haut du document', 'the menu at the top of the document'))]),
        doc: deck, setup: cursorAtEndOf(S.thanks), present: true, noRandom: true,
        check: (_ed, ctx) => !!ctx.presented },
    ],
  },
  {
    id: 'd6', track: 'docs', title: t('Mentionner et relier', 'Mention and link'), skills: t('Mentionner quelqu’un, lier un doc, ses sous-docs ou un bloc, chercher et remplacer, commenter', 'Mention someone, link a doc, its sub-docs or a block, find and replace, comment'), emoji: '🔗', par: 95,
    missions: [
      { text: t('Mentionnez Camille à la fin de la phrase.', 'Mention Camille at the end of the sentence.'),
        hint: same([o([['@'], ['cam'], ['Enter']])]),
        doc: [P(t('Relecture du budget confiée à ', 'Budget review assigned to '))], setup: cursorAtEndOf(t('Relecture', 'Budget review')),
        check: (ed) => inlines(ed, 'userMentionInline').some((m) => m.props.userId === 'camille') },
      { text: t(`Liez le doc « ${W.budget} » à la fin de la phrase.`, `Link the “${W.budget}” doc at the end of the sentence.`),
        hint: same([o([['@'], ['budget'], ['Enter']]), o([['/'], [t('lier', 'link')], ['Enter'], ['budget'], ['Enter']])]),
        doc: [P(t('Les chiffres détaillés sont dans ', 'The detailed figures are in '))], setup: cursorAtEndOf(t('Les chiffres', 'The detailed')),
        check: (ed) => inlines(ed, 'interlinkingLinkInline').some((l) => l.props.docId === DOCS.budget.id) },
      { text: t('Sur la ligne vide, insérez les liens vers tous les sous-docs d’un coup.', 'On the empty line, insert the links to all the sub-docs at once.'),
        hint: same([o([['/'], [t('sous-documents', 'children')], ['Enter']])]),
        doc: [P(t('Les documents du comité :', 'The committee’s documents:')), P('')], setup: (ed) => { const tb = textblocks(ed); setCursor(ed, tb[1].start); },
        check: (ed) => allBlocks(ed).some((b) => b.type === 'docChildren') },
      { text: t('Coupez l’adresse du doc, puis collez-la sur « Le planning » : le texte devient un lien vers le doc.', 'Cut the address of the doc, then paste it on “The schedule”: the text becomes a link to the doc.'),
        hint: same([o([['Mod', 'A'], ['Mod', 'X'], [t('sélectionnez « Le planning »', 'select “The schedule”')], ['Mod', 'V']], t('Ctrl + X coupe le lien', 'Ctrl + X cuts the link'))]),
        doc: [P([t('Le planning', 'The schedule')], t(' fixe les dates de livraison.', ' sets the delivery dates.')), P(docUrl(DOCS.planning.id))],
        noRandom: true,
        setup: cursorAtStartOf(docUrl(DOCS.planning.id)),
        check: (ed) => inlines(ed, 'interlinkingLinkInline').some((l) => l.props.docId === DOCS.planning.id && l.props.label.trim() === t('Le planning', 'The schedule')) },
      { text: t(`Copiez le lien vers le titre « ${W.decisions} » (clic offert sur ⋮⋮), puis collez-le à la fin du document.`, `Copy the link to the “${W.decisions}” heading (free click on ⋮⋮), then paste it at the end of the document.`),
        hint: os([o([[t(`survolez « ${W.decisions} »`, `hover “${W.decisions}”`)], [t('clic ⋮⋮', 'click ⋮⋮')], [t('clic « Copier le lien vers le bloc »', 'click “Copy link to block”')], ['Mod', 'End'], ['Mod', 'V']], t('Ctrl + Fin va en bas du document', 'Ctrl + End goes to the end of the document'))],
          [o([[t(`survolez « ${W.decisions} »`, `hover “${W.decisions}”`)], [t('clic ⋮⋮', 'click ⋮⋮')], [t('clic « Copier le lien vers le bloc »', 'click “Copy link to block”')], ['Mod', '↓'], ['Mod', 'V']], t('⌘ + ↓ va en bas du document', '⌘ + ↓ goes to the end of the document'))]),
        doc: [HH(2, W.decisions), LI(L.budgetOk), LI(t('Recrutement lancé en janvier', 'Recruitment starts in January')), P(t('Le détail des votes est dans la partie ', 'The details of the votes are in the part '))],
        noRandom: true,
        freeClicks: `.bn-side-menu [draggable="true"], .${LINK_TO_BLOCK_CLASS}`,
        setup: cursorAtEndOf(t('Le détail', 'The details')),
        check: (ed) => { const h = byText(ed, W.decisions); return !!h && inlines(ed, 'interlinkingLinkInline').some((l) => l.props.docId === DOCS.current.id && l.props.blockId === h.id); } },
      { text: t('Avec la recherche, sélectionnez le 2e « budget » du document.', 'With the search, select the 2nd “budget” of the document.'),
        hint: same([o([['Mod', 'F'], ['budget'], ['Enter'], ['Enter']], t('Entrée passe à l’occurrence suivante', 'Enter goes to the next match'))]),
        doc: [
          P(t('Le comité a examiné le budget de fonctionnement.', 'The committee reviewed the running budget.')),
          P(t('Les recrutements sont prévus en janvier.', 'Hiring is planned for January.')),
          P(t('Le budget d’investissement reste à arbitrer.', 'The capital budget is still to be decided.')),
          P(t('Prochain point budget en mars.', 'Next budget review in March.')),
        ],
        setup: (ed) => setCursor(ed, firstStart(ed)),
        check: (ed) => { const s = sel(ed), o2 = occurrences(ed, 'budget')[1]; return !!o2 && s.from === o2.from && s.to === o2.to; } },
      { text: t('Le comité devient le COPIL : remplacez « comité » par « COPIL » dans tout le document (3 clics offerts).', 'The committee becomes the SteerCo: replace “committee” with “SteerCo” in the whole document (3 free clicks).'),
        hint: same([o([['Mod', 'F'], [t('comité', 'committee')], [t('clic ⇄', 'click ⇄')], [t('clic « Remplacer par »', 'click “Replace with”')], [t('COPIL', 'SteerCo')], [t('clic « Tout remplacer »', 'click “Replace all”')]])]),
        freeClicks: '.fr-toggle, .fr-replace input, .fr-replace .fr-text:not(.fr-primary)',
        doc: [
          H(1, t('Réunion du comité', 'Committee meeting')),
          P(t('Le comité a validé le budget.', 'The committee approved the budget.')),
          P(t('Le prochain comité aura lieu en mars.', 'The next committee meets in March.')),
        ],
        setup: (ed) => setCursor(ed, lastEnd(ed)),
        check: (ed) => !occurrences(ed, t('comité', 'committee')).length && occurrences(ed, t('COPIL', 'SteerCo')).length >= 3 },
      { text: t('Ajoutez un commentaire qui mentionne Camille sur le texte sélectionné, puis publiez (clic offert sur 💬).', 'Add a comment mentioning Camille on the selected text, then post it (free click on 💬).'),
        hint: same([o([[t('clic 💬', 'click 💬')], ['@'], ['cam'], ['Enter'], ['Mod', 'Enter']])]),
        comments: {}, noRandom: true,
        doc: [P(t('Le budget prévu est de ', 'The planned budget is '), [t('12 000 euros', '12,000 euros')], t(' pour 2027.', ' for 2027.'))],
        setup: select(t('12 000 euros', '12,000 euros')),
        check: (_ed, c) => [...c.store.getThreads().values()].some((th: any) => !th.deletedAt && th.comments[0]?.userId === ME
          && (th.comments[0].body || []).some((b: any) => (b.content || []).some((x: any) => x.type === 'userMentionInline' && x.props.userId === 'camille'))) },
    ],
  },
];
