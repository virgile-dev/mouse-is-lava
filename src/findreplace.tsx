// Docs' Find & Replace bar (src/features/docs/doc-find-replace), rebuilt for
// the game: Ctrl/Cmd+F opens it instead of the browser's find bar, Enter goes
// to the next match (Shift+Enter to the previous one), the arrows button
// shows the Replace field, Escape closes it and gives the focus back.
// The search itself is Tiptap's FindAndReplace extension, as in Docs.
import { FormattingToolbarExtension } from '@blocknote/core/extensions';
import { FindAndReplace } from '@tiptap/extension-find-and-replace';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { t } from './i18n';

type Ed = any;

export const findAndReplaceExtension = FindAndReplace.configure({ injectCSS: false });
/** The class of the bar: while it is open, Escape closes it rather than quitting the run. */
export const FIND_REPLACE_CLASS = 'find-replace';

function useFindReplace(editor: Ed) {
  const tiptap = editor._tiptapEditor;
  const [query, setQueryState] = useState('');
  const [replacement, setReplacementState] = useState('');
  const [matchCount, setMatchCount] = useState(0);
  const [activeIndex, setActiveIndex] = useState(-1);

  const sync = useCallback(() => {
    const { results, currentIndex } = tiptap.storage.findAndReplace;
    setMatchCount(results.length);
    setActiveIndex(currentIndex ?? -1);
  }, [tiptap]);

  // Navigating moves the editor selection, which would open the formatting toolbar.
  const hideFormattingToolbar = useCallback(() => {
    editor.getExtension(FormattingToolbarExtension)?.store.setState(false);
  }, [editor]);

  useEffect(() => {
    tiptap.commands.clearSearch();
    tiptap.commands.setReplaceTerm('');
    sync();
    tiptap.on('transaction', sync);
    return () => { tiptap.off('transaction', sync); tiptap.commands.clearSearch(); };
  }, [tiptap, sync]);

  return {
    query, replacement, matchCount, activeIndex,
    setQuery: (v: string) => { setQueryState(v); tiptap.commands.setSearchTerm(v); },
    setReplacement: (v: string) => { setReplacementState(v); tiptap.commands.setReplaceTerm(v); },
    goToNext: () => { tiptap.commands.goToNextResult(); hideFormattingToolbar(); },
    goToPrevious: () => { tiptap.commands.goToPreviousResult(); hideFormattingToolbar(); },
    replaceCurrent: () => { tiptap.commands.replace(); hideFormattingToolbar(); },
    replaceAll: () => tiptap.commands.replaceAll(),
  };
}

function FindReplaceBar({ editor, openCount, onClose }: { editor: Ed; openCount: number; onClose: () => void }) {
  const [isReplaceOpen, setIsReplaceOpen] = useState(false);
  const [status, setStatus] = useState('');
  const findInput = useRef<HTMLInputElement>(null);
  const f = useFindReplace(editor);
  const { setQuery } = f;

  // The selected text, if any, fills the find field; the field takes the focus, its text selected.
  useEffect(() => {
    const { from, to } = editor._tiptapEditor.state.selection;
    const selected = from !== to ? editor._tiptapEditor.state.doc.textBetween(from, to, ' ') : '';
    if (selected) setQuery(selected);
    findInput.current?.focus();
    findInput.current?.select();
  }, [editor, openCount]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasMatches = f.matchCount > 0;
  const counter = hasMatches ? `${f.activeIndex + 1} / ${f.matchCount}` : '0 / 0';
  const statusLabel = !f.query ? '' : hasMatches
    ? t(`${f.activeIndex + 1} sur ${f.matchCount}`, `${f.activeIndex + 1} of ${f.matchCount}`)
    : t('Aucun résultat', 'No matches');

  const onPanelKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  };
  const onFindKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.shiftKey) f.goToPrevious(); else f.goToNext();
  };
  const replaceCurrent = () => { if (!hasMatches) return; f.replaceCurrent(); setStatus(t('Remplacé', 'Replaced')); };
  const replaceAll = () => {
    if (!hasMatches) return;
    const n = f.matchCount; f.replaceAll();
    setStatus(t(`${n} occurrence${n > 1 ? 's' : ''} remplacée${n > 1 ? 's' : ''}`, `${n} match${n > 1 ? 'es' : ''} replaced`));
  };
  const onReplaceKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); replaceCurrent();
  };

  return (
    <div className={FIND_REPLACE_CLASS} role="search" aria-label={t('Rechercher et remplacer', 'Find and replace')} onKeyDown={onPanelKeyDown}>
      <div className="fr-row">
        <input ref={findInput} type="text" value={f.query} onChange={(e) => f.setQuery(e.target.value)} onKeyDown={onFindKeyDown}
          placeholder={t('Trouver, remplacer...', 'Find, replace...')} aria-label={t('Trouver dans le document', 'Find in document')}
          aria-describedby="find-replace-status" />
        <span id="find-replace-status" role="status" aria-atomic="true" className="sr-only">{status || statusLabel}</span>
        {f.query && (
          <>
            <span className="fr-counter" aria-hidden="true">{counter}</span>
            <button type="button" className="fr-btn" aria-label={t('Occurrence précédente', 'Previous match')} onClick={f.goToPrevious} disabled={!hasMatches}>↑</button>
            <button type="button" className="fr-btn" aria-label={t('Occurrence suivante', 'Next match')} onClick={f.goToNext} disabled={!hasMatches}>↓</button>
            <span className="fr-sep" />
          </>
        )}
        <button type="button" className={`fr-btn fr-toggle${isReplaceOpen ? ' on' : ''}`} aria-label={t('Basculer remplacement', 'Toggle replace')}
          aria-expanded={isReplaceOpen} onClick={() => setIsReplaceOpen((v) => !v)}>⇄</button>
        <button type="button" className="fr-btn" aria-label={t('Fermer la recherche et remplacer', 'Close find and replace')} onClick={onClose}>✕</button>
      </div>
      {isReplaceOpen && (
        <div className="fr-row fr-replace">
          <input type="text" value={f.replacement} onChange={(e) => f.setReplacement(e.target.value)} onKeyDown={onReplaceKeyDown}
            placeholder={t('Remplacer par...', 'Replace by...')} aria-label={t('Remplacer par', 'Replace with')} />
          <button type="button" className="fr-btn fr-text" onClick={replaceAll} disabled={!hasMatches}>{t('Tout remplacer', 'Replace all')}</button>
          <button type="button" className="fr-btn fr-text fr-primary" onClick={replaceCurrent} disabled={!hasMatches}>{t('Remplacer', 'Replace')}</button>
        </div>
      )}
    </div>
  );
}

/** Ctrl/Cmd+F opens the bar over the editor; it stays mounted while open. */
export function FindReplace({ editor }: { editor: Ed }) {
  const [open, setOpen] = useState(false);
  const [openCount, setOpenCount] = useState(0);
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'f') return;
      e.preventDefault();
      setOpen(true); setOpenCount((n) => n + 1);
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, []);
  if (!open) return null;
  return <FindReplaceBar editor={editor} openCount={openCount} onClose={() => { setOpen(false); editor.focus(); }} />;
}
