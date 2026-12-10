// Docs' mentions and links, rebuilt for the game from the Docs code
// (src/features/docs/doc-editor/components/custom-inline-content/Mention):
// - "@" opens a search of the people and of the docs, "/" > "Link a doc" a
//   search of the docs only;
// - a person picked becomes a `userMentionInline`, a doc an
//   `interlinkingLinkInline`;
// - a bare doc address pasted becomes an interlink, labelled with the text it
//   was pasted on, and pointing to a block when the address ends with #<block id>;
// - the block menu (⋮⋮) has "Copy link to block";
// - "/children" inserts a block listing links to all the sub-docs.
// The people and the docs are a fixed list: nothing is fetched.
import { createExtension, defaultBlockSpecs, defaultInlineContentSpecs } from '@blocknote/core';
import { SideMenuExtension, insertOrUpdateBlockForSlashMenu } from '@blocknote/core/extensions';
import {
  BlockColorsItem,
  DragHandleMenu,
  RemoveBlockItem,
  createReactBlockSpec,
  createReactInlineContentSpec,
  useBlockNoteEditor,
  useComponentsContext,
  useDictionary,
  useExtensionState,
} from '@blocknote/react';
import { Popover } from '@mantine/core';
import type { Mark } from '@tiptap/pm/model';
import { Plugin, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { avatar } from './comments';
import { t } from './i18n';

type Ed = any;

// ---------- People and docs ----------
/** The address the game gives to Docs: links to it are interlinks. */
export const DOCS_ORIGIN = 'https://docs.numerique.gouv.fr';
export const PEOPLE = [
  { id: 'camille', name: 'Camille Martin', color: '#7a4fd6' },
  { id: 'dominique', name: 'Dominique Leroy', color: '#0f7b6c' },
  { id: 'sacha', name: 'Sacha Benali', color: '#c2410c' },
];
export const DOCS = {
  current: { id: '6b1f3c2e-8a4d-4e7b-9f21-3c5d7e9a1b02', title: t('Compte rendu du comité', 'Committee minutes') },
  budget: { id: '2f8e4a61-0c3b-4d59-8e7a-91b2c3d4e5f6', title: t('📊 Budget 2027', '📊 2027 budget') },
  planning: { id: '9a7c5e3b-1d2f-4a6b-8c0e-4f5a6b7c8d9e', title: t('📅 Planning des livrables', '📅 Delivery schedule') },
  charter: { id: '4d3c2b1a-6e5f-4a8b-9c7d-0e1f2a3b4c5d', title: t('🤝 Charte de l’équipe', '🤝 Team charter') },
  onboarding: { id: '7e6d5c4b-3a29-4f18-8e07-d6c5b4a39281', title: t('Accueil des nouveaux arrivants', 'Onboarding new staff') },
};
const DOC_LIST = Object.values(DOCS);
/** The sub-docs of the current doc, listed by "/children". */
const SUB_DOCS = [DOCS.budget, DOCS.planning, DOCS.charter];
export const docUrl = (docId: string, blockId?: string) => `${DOCS_ORIGIN}/docs/${docId}/${blockId ? `#${blockId}` : ''}`;

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const matches = (text: string, search: string) => norm(text).includes(norm(search.trim()));
/** A title that starts with an emoji shows it instead of the doc icon. */
const splitEmoji = (title: string) => {
  const m = /^(\p{Extended_Pictographic}️?)\s*(.*)$/u.exec(title);
  return m ? { emoji: m[1], text: m[2] } : { emoji: undefined, text: title };
};

const DocIcon = () => (
  <svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true">
    <path d="M1.5 1h6l3 3v8.5a.5.5 0 0 1-.5.5h-8.5a.5.5 0 0 1-.5-.5v-11a.5.5 0 0 1 .5-.5z" fill="none" stroke="currentColor" strokeWidth="1.3" />
    <path d="M3.5 7h5M3.5 9.5h5" stroke="currentColor" strokeWidth="1.3" />
  </svg>
);

// ---------- "@" opens the search ----------
const MENTION_TRIGGER = '@';
/** "@" opens the search at the start of a line or after a space only, so an email address stays text. */
const canOpenMentionSearch = (state: EditorState) => {
  const { $from } = state.selection;
  if ($from.parent.type.spec.code) return false;
  const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 1), $from.parentOffset);
  return before === '' || /\s/.test(before);
};
/** Compared with `event.key`, not bound in a keymap: "@" is typed with AltGr on AZERTY. */
const MentionTriggerExtension = createExtension(({ editor }: { editor: Ed }) => ({
  key: 'mentionTrigger',
  prosemirrorPlugins: [
    new Plugin({
      props: {
        handleKeyDown: (view, event) => {
          if (event.key !== MENTION_TRIGGER || !view.editable || view.composing || !canOpenMentionSearch(view.state)) return false;
          editor.insertInlineContent([{ type: 'mentionSearchInline', props: { trigger: MENTION_TRIGGER } }]);
          return true;
        },
      },
    }),
  ],
}));

// ---------- The search ----------
type Picked =
  | { type: 'userMentionInline'; props: { userId: string; fullName: string } }
  | { type: 'interlinkingLinkInline'; props: { docId: string } };
type Item = { key: string; label: string; icon: React.ReactNode; content: Picked };

/** The search is replaced at the same position: the cursor goes right after the mention. */
const moveCursorAfterMention = (editor: Ed, pos: number) => {
  editor.transact((tr: Transaction) => {
    const node = tr.doc.nodeAt(pos);
    if (node) tr.setSelection(TextSelection.create(tr.doc, pos + node.nodeSize)).scrollIntoView();
  });
};

function Search({ inlineContent, updateInlineContent, editor, contentRef, getPos }: any) {
  const trigger: string = inlineContent.props.trigger;
  const isMention = trigger === MENTION_TRIGGER;
  const input = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0);
  const [opened, setOpened] = useState(false);

  // The inline content puts the focus after itself: the input takes it back once mounted.
  useEffect(() => {
    const id = setTimeout(() => { input.current?.focus(); setOpened(true); }, 100);
    return () => clearTimeout(id);
  }, []);

  // People can be mentioned only from "@", not from the / menu.
  const people: Item[] = isMention ? PEOPLE.filter((p) => matches(p.name, search)).map((p) => ({
    key: `user-${p.id}`, label: p.name,
    icon: <img className="mention-avatar" src={avatar(p.name, p.color)} alt="" />,
    content: { type: 'userMentionInline', props: { userId: p.id, fullName: p.name } },
  })) : [];
  const docs: Item[] = DOC_LIST.filter((d) => d.id !== DOCS.current.id && matches(d.title, search)).map((d) => {
    const { emoji, text } = splitEmoji(d.title);
    return { key: `doc-${d.id}`, label: text, icon: emoji ? <span className="mention-emoji">{emoji}</span> : <DocIcon />, content: { type: 'interlinkingLinkInline', props: { docId: d.id } } };
  });
  const items = [...people, ...docs];
  const current = Math.min(active, items.length - 1);
  useEffect(() => setActive(0), [search]);

  const closeSearch = (insert: string) => {
    updateInlineContent({ type: 'mentionSearchInline', props: { disabled: true } });
    editor.focus();
    if (insert) { contentRef(null); editor.focus(); editor.insertInlineContent([insert]); }
  };
  const pick = (item: Item) => {
    const pos = getPos();
    updateInlineContent(item.content);
    contentRef(null);
    editor.focus();
    if (pos !== undefined) moveCursorAfterMention(editor, pos);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      // Keeps the trigger and the typed text, and closes the search only (not a comment composer).
      e.preventDefault(); e.stopPropagation(); closeSearch(`${trigger}${search}`);
    } else if (e.key === 'Backspace' && !search) {
      e.preventDefault(); closeSearch('');
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length) setActive((current + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (items[current]) pick(items[current]);
    }
  };

  const group = (title: string, list: Item[], offset: number) => list.length > 0 && (
    <div role="group" aria-label={title}>
      <div className="mention-group-title" aria-hidden="true">{title}</div>
      {list.map((item, i) => (
        <div key={item.key} id={`${item.key}-option`} role="option" aria-selected={offset + i === current}
          className={`mention-option${offset + i === current ? ' active' : ''}`}
          onMouseEnter={() => setActive(offset + i)} onClick={() => pick(item)}>
          <span className="mention-option-icon">{item.icon}</span>
          <span className="mention-option-label">{item.label}</span>
          <span className="mention-option-enter" aria-hidden="true">↵</span>
        </div>
      ))}
    </div>
  );

  return (
    <span className="mention-search-wrap">
      <Popover position="bottom-start" opened={opened} withinPortal hideDetached={false} withRoles={false}>
        <Popover.Target>
          <span className="mention-search" tabIndex={-1}>
            <span aria-hidden="true">{trigger}</span>
            <input
              ref={input}
              role="combobox"
              aria-label={isMention ? t('Rechercher une personne ou un document', 'Search for a person or a document') : t('Rechercher un document', 'Search for a document')}
              aria-expanded={opened}
              aria-autocomplete="list"
              aria-controls="mention-listbox"
              aria-activedescendant={items[current] ? `${items[current].key}-option` : undefined}
              placeholder={isMention ? t('mentionner quelque chose', 'mention something') : t('mentionner un sous-document', 'mention a sub-doc')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={onKeyDown}
              autoComplete="off"
            />
          </span>
        </Popover.Target>
        <Popover.Dropdown className="mention-dropdown" onMouseDown={(e) => e.preventDefault()}>
          <div id="mention-listbox" role="listbox" aria-label={t('Résultats de recherche', 'Search results')}>
            {group(t('Mentionner une personne', 'Mention a person'), people, 0)}
            {people.length > 0 && docs.length > 0 && <div className="mention-separator" role="separator" />}
            {group(t('Lier un doc', 'Link a doc'), docs, people.length)}
            {!items.length && <p className="mention-empty">{isMention ? t('Aucun résultat trouvé...', 'No results found...') : t('Aucun document trouvé...', 'No documents found...')}</p>}
          </div>
        </Popover.Dropdown>
      </Popover>
    </span>
  );
}

// ---------- Inline content ----------
export const MentionSearchInline = createReactInlineContentSpec(
  {
    type: 'mentionSearchInline',
    propSchema: { disabled: { default: false, values: [true, false] }, trigger: { default: '/', values: ['/', '@'] } },
    content: 'none',
  } as const,
  {
    render: (props: any) => (props.inlineContent.props.disabled || !props.editor.isEditable ? null : <Search {...props} />),
  },
  [MentionTriggerExtension()],
);

export const UserMentionInline = createReactInlineContentSpec(
  { type: 'userMentionInline', propSchema: { userId: { default: '' }, fullName: { default: '' } }, content: 'none' } as const,
  {
    render: (props: any) => {
      const { userId, fullName } = props.inlineContent.props;
      if (!userId) return null;
      const color = PEOPLE.find((p) => p.id === userId)?.color || '#3d4fe0';
      return (
        <span className="user-mention" draggable="false" spellCheck="false">
          <img className="mention-avatar" src={avatar(fullName, color)} alt="" />{fullName}
        </span>
      );
    },
    toExternalHTML: (props: any) => (props.inlineContent.props.userId ? <span>@{props.inlineContent.props.fullName}</span> : null),
  },
);

const BLOCK_LABEL_MAX_WORDS = 8;
/** Label of a block of the current doc: its text cut to a few words, "Empty block", or undefined once deleted. */
const blockAnchorLabel = (editor: Ed, blockId: string): { text: string; madeUp: boolean } | undefined => {
  const block = editor.getBlock(blockId);
  if (!block) return undefined;
  const text = Array.isArray(block.content) ? block.content.map((c: any) => c.text ?? '').join('').trim() : '';
  if (!text) return { text: t('Bloc vide', 'Empty block'), madeUp: true };
  const words = text.split(/\s+/);
  return { text: words.slice(0, BLOCK_LABEL_MAX_WORDS).join(' ') + (words.length > BLOCK_LABEL_MAX_WORDS ? '…' : ''), madeUp: false };
};

function InterlinkingLink({ docId, blockId, label, editor }: { docId: string; blockId: string; label: string; editor: Ed }) {
  if (!docId) return null;
  const doc = DOC_LIST.find((d) => d.id === docId);
  const isSameDoc = docId === DOCS.current.id;
  // A label given by the user is never replaced by the text of the block.
  const block = !label && isSameDoc && blockId ? blockAnchorLabel(editor, blockId) : null;
  const isBlockAnchor = label ? isSameDoc && !!blockId : block !== null;
  const { emoji, text } = label
    ? { emoji: undefined, text: label }
    : isBlockAnchor
      ? { emoji: undefined, text: block?.text ?? t('Supprimé ou introuvable', 'Removed or not found') }
      : splitEmoji(doc?.title || `/${docId}/`);
  const madeUp = !label && isBlockAnchor && (!block || block.madeUp);
  return (
    <span className="interlink" draggable="false" data-doc-id={docId} data-block-id={blockId || undefined}>
      <span className={`interlink-icon${isBlockAnchor ? ' anchor' : ''}`}>{emoji || (isBlockAnchor ? '#' : <DocIcon />)}</span>
      <span className={`interlink-text${madeUp ? ' made-up' : ''}`}>{text}</span>
    </span>
  );
}

export const InterlinkingLinkInline = createReactInlineContentSpec(
  {
    type: 'interlinkingLinkInline',
    propSchema: { docId: { default: '' }, blockId: { default: '' }, label: { default: '' } },
    content: 'none',
  } as const,
  {
    render: (props: any) => {
      const { docId, blockId, label } = props.inlineContent.props;
      return <InterlinkingLink docId={docId} blockId={blockId} label={label} editor={props.editor} />;
    },
    toExternalHTML: (props: any) => {
      const { docId, blockId, label } = props.inlineContent.props;
      return docId ? <a href={docUrl(docId, blockId)}>{label || DOC_LIST.find((d) => d.id === docId)?.title || docUrl(docId, blockId)}</a> : null;
    },
  },
);

/** The inline content of the doc and of the comments, as in Docs. */
export const inlineContentSpecs = {
  ...defaultInlineContentSpecs,
  mentionSearchInline: MentionSearchInline,
  userMentionInline: UserMentionInline,
  interlinkingLinkInline: InterlinkingLinkInline,
};

// ---------- / menu: "Link a doc" ----------
const LinkDocIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M4 2h7l3 3v11H4z" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <path d="M7 11.5l4-4M8.5 7.5H11v2.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);
export const linkDocSlashItem = (editor: Ed) => ({
  key: 'link-doc',
  title: t('Lier un doc', 'Link a doc'),
  subtext: t('Lier ce doc à un autre doc', 'Link this doc to another doc'),
  aliases: ['interlinking', 'link', 'anchor', 'a'],
  group: t('Liens', 'Links'),
  icon: <LinkDocIcon />,
  onItemClick: () => editor.insertInlineContent([{ type: 'mentionSearchInline', props: { trigger: '/' } }]),
});

// ---------- / menu: "Sub-docs", found with "/children" ----------
const DocChildrenBlock = createReactBlockSpec(
  { type: 'docChildren', propSchema: {}, content: 'none' } as const,
  {
    render: ({ editor }: any) => (
      <ul className="doc-children" role="list" aria-label={t('Sous-documents', 'Sub-docs')} contentEditable={false}>
        {SUB_DOCS.map((d) => <li key={d.id}><InterlinkingLink docId={d.id} blockId="" label="" editor={editor} /></li>)}
      </ul>
    ),
  },
);
/** The blocks of the doc: the default ones, and the list of sub-docs. */
export const blockSpecs = { ...defaultBlockSpecs, docChildren: DocChildrenBlock() };

const SubDocsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M2 3h5v4H2zM11 3h5v4h-5zM11 11h5v4h-5zM7 5h4M9 5v8h2" fill="none" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);
export const subDocsSlashItem = (editor: Ed) => ({
  key: 'doc-children',
  title: t('Sous-documents', 'Sub-docs'),
  subtext: t('Lister les sous-documents de ce document', 'List the sub-docs of this doc'),
  aliases: ['children', 'sub-docs', 'subdocs', 'sub-pages', 'subpages'],
  group: t('Liens', 'Links'),
  icon: <SubDocsIcon />,
  onItemClick: () => { insertOrUpdateBlockForSlashMenu(editor, { type: 'docChildren' }); },
});

// ---------- Pasting a doc address ----------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DOC_PATH = /^\/docs\/([^/]+)\/?$/;
type PastedInterlink = { docId: string; blockId?: string; label?: string };

/**
 * A bare address of a doc pasted gives its doc id (and the block id of its
 * #anchor). Pasted on a selected text, that text becomes the label.
 * Anything else is left to the default paste.
 */
function getPastedDocInterlink(event: ClipboardEvent, editor: Ed): PastedInterlink | null {
  const selection = editor.transact(({ selection, doc }: Transaction) => ({
    isEmpty: selection.empty,
    isInSameBlock: selection.$from.sameParent(selection.$to),
    isInCodeBlock: !!selection.$from.parent.type.spec.code && !!selection.$to.parent.type.spec.code,
    text: doc.textBetween(selection.from, selection.to).trim(),
    hasInlineNode: (() => {
      let found = false;
      doc.nodesBetween(selection.from, selection.to, (node) => { found ||= node.isInline && !node.isText; return !found; });
      return found;
    })(),
  }));
  if (selection.isInCodeBlock) return null;
  if (!selection.isEmpty && (!selection.isInSameBlock || !selection.text || selection.hasInlineNode)) return null;
  const text = event.clipboardData?.getData('text/plain')?.trim();
  if (!text || /\s/.test(text)) return null;
  let url: URL;
  try { url = new URL(text); } catch { return null; }
  if (url.origin !== DOCS_ORIGIN && url.origin !== location.origin) return null;
  const docId = DOC_PATH.exec(url.pathname)?.[1];
  if (!docId || !UUID.test(docId)) return null;
  const blockId = url.hash.slice(1) || undefined;
  return { docId, ...(blockId && { blockId }), ...(!selection.isEmpty && { label: selection.text }) };
}

const isWhitespaceAt = (tr: Transaction, from: number, to: number) => /^\s$/.test(tr.doc.textBetween(from, to));

/** Replaces the selection by the interlink, leaving the spaces around it, and moves its comments onto the link. */
function insertPastedDocInterlink(editor: Ed, { docId, blockId, label }: PastedInterlink) {
  editor.transact((tr: Transaction) => {
    let { from, to } = tr.selection;
    while (from < to && isWhitespaceAt(tr, from, from + 1)) from++;
    while (to > from && isWhitespaceAt(tr, to - 1, to)) to--;
    if (from !== tr.selection.from || to !== tr.selection.to) tr.setSelection(TextSelection.create(tr.doc, from, to));
    const commentType = tr.doc.type.schema.marks.comment;
    let comments: readonly Mark[] = [];
    if (commentType) {
      tr.doc.nodesBetween(from, to, (node) => {
        node.marks.filter((m) => m.type === commentType).forEach((m) => (comments = m.addToSet(comments)));
      });
    }
    editor.insertInlineContent([{ type: 'interlinkingLinkInline', props: { docId, ...(blockId && { blockId }), ...(label && { label }) } }]);
    if (tr.doc.nodeAt(from)?.type.name === 'interlinkingLinkInline') comments.forEach((m) => tr.addNodeMark(from, m));
  });
}

export const pasteHandler = ({ event, editor, defaultPasteHandler }: { event: ClipboardEvent; editor: Ed; defaultPasteHandler: () => boolean | undefined }) => {
  const pasted = getPastedDocInterlink(event, editor);
  if (pasted) { insertPastedDocInterlink(editor, pasted); return true; }
  return defaultPasteHandler();
};

// ---------- Block menu: "Copy link to block" ----------
async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* clipboard API refused: fall back */ }
  const area = document.createElement('textarea');
  area.value = text; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
  document.body.appendChild(area); area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok;
}

/** The class of the menu entry, so the game can offer its click. */
export const LINK_TO_BLOCK_CLASS = 'link-to-block-item';

function LinkToBlockItem({ onToast }: { onToast: (msg: string) => void }) {
  const Components = useComponentsContext();
  const editor: Ed = useBlockNoteEditor();
  const block = useExtensionState(SideMenuExtension, { editor, selector: (state: any) => state?.block });
  if (!Components || !block) return null;
  const copyLinkToBlock = async () => {
    const ok = await copyText(docUrl(DOCS.current.id, block.id));
    onToast(ok ? t('🔗 Lien copié !', '🔗 Link copied!') : t('Impossible de copier le lien', 'Failed to copy link'));
    editor.focus();
    editor.setTextCursorPosition(block.id, 'end');
  };
  return (
    <Components.Generic.Menu.Item className={`bn-menu-item ${LINK_TO_BLOCK_CLASS}`} onClick={copyLinkToBlock}>
      <span className="menu-item-with-icon"><span aria-hidden="true">🔗</span>{t('Copier le lien vers le bloc', 'Copy link to block')}</span>
    </Components.Generic.Menu.Item>
  );
}

/** The block menu of Docs, without the entries the game does not have (present, table headers). */
export const docsDragHandleMenu = (onToast: (msg: string) => void) => function DocsDragHandleMenu() {
  const dict = useDictionary();
  return (
    <DragHandleMenu>
      <BlockColorsItem>{dict.drag_handle.colors_menuitem}</BlockColorsItem>
      <LinkToBlockItem onToast={onToast} />
      <RemoveBlockItem>{dict.drag_handle.delete_menuitem}</RemoveBlockItem>
    </DragHandleMenu>
  );
};
