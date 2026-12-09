import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from './i18n';

/** The document cut into slides at each divider, as HTML. */
export function slidesOf(editor: any): string[] {
  const groups: any[][] = [[]];
  editor.document.forEach((b: any) => {
    if (b.type === 'divider') groups.push([]);
    else groups[groups.length - 1].push(b);
  });
  return groups
    .filter((g) => g.some((b) => b.type !== 'paragraph' || (Array.isArray(b.content) && b.content.length)))
    .map((g) => editor.blocksToFullHTML(g));
}

/**
 * A simple stand-in for Docs' presentation mode: one slide per part of the
 * document between dividers. Arrows go from slide to slide, Escape closes it.
 * A native dialog, like the other modals, so it traps focus and the game's
 * keys stay quiet while it is open.
 */
export function Presentation({ slides, onClose }: { slides: string[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(0);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    d?.focus();
    return () => d?.close();
  }, []);
  const go = (n: number) => setI((x) => Math.max(0, Math.min(slides.length - 1, x + n)));
  const onKey = (e: React.KeyboardEvent) => {
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); go(1); }
    if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); go(-1); }
  };
  return (
    <dialog
      ref={ref} className="deck" tabIndex={-1} aria-label={t('Présentation', 'Presentation')} aria-roledescription={t('diaporama', 'slideshow')}
      onCancel={(e) => { e.preventDefault(); onClose(); }} onKeyDown={onKey}
    >
      <div className="deck-slide bn-container bn-default-styles" aria-live="polite" dangerouslySetInnerHTML={{ __html: slides[i] || '' }} />
      <p className="deck-bar">
        <span>{i + 1} / {slides.length}</span>
        <span>{t('← → pour changer de diapositive · Échap pour quitter', '← → to change slides · Esc to leave')}</span>
      </p>
    </dialog>
  );
}

/**
 * The document's "…" menu, in the sheet's header, with the one entry the game
 * needs. Reachable with Shift + Tab from the editor; the arrows move in the menu.
 */
export function DocMenu({ slot, onPresent }: { slot: HTMLElement | null; onPresent: () => void }) {
  const [open, setOpen] = useState(false);
  const item = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (open) item.current?.focus(); }, [open]);
  if (!slot) return null;
  return createPortal(
    <div className="doc-menu">
      <button type="button" className="doc-menu-btn" aria-haspopup="menu" aria-expanded={open} aria-label={t('Options du document', 'Document options')} onClick={() => setOpen((o) => !o)}>…</button>
      {open && (
        <div className="doc-menu-list" role="menu" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); } }}>
          <button ref={item} type="button" role="menuitem" onClick={() => { setOpen(false); onPresent(); }}>
            <span aria-hidden="true">▶</span> {t('Présenter', 'Present')}
          </button>
        </div>
      )}
    </div>,
    slot,
  );
}
