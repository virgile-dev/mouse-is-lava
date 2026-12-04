import { useEffect, useRef } from 'react';
import { t } from './i18n';

/**
 * The "À propos" modal opened from the header: what Docs is and why the game
 * is about the keyboard. A native dialog, like the leaderboard one: it traps
 * focus, and Escape or a click on the backdrop closes it.
 */
export function AboutModal({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    // Removed from the page rather than closed: give focus back by hand.
    const before = document.activeElement as HTMLElement | null;
    if (d && !d.open) d.showModal();
    d?.querySelector<HTMLElement>('.about-close')?.focus();
    return () => { d?.close(); before?.focus?.(); };
  }, []);
  const ext = { target: '_blank', rel: 'noopener' };
  return (
    <dialog
      ref={ref} className="join-modal about-modal" aria-labelledby="about-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <h2 id="about-title" className="join-title">{t('À propos', 'About')}</h2>
      {t(
        <>
          <p><a href="https://docs.numerique.gouv.fr" {...ext}>Docs</a> est l’éditeur de documents collaboratif de <a href="https://lasuite.numerique.gouv.fr" {...ext}>La Suite numérique</a>, les outils de travail open source développés par la DINUM pour les agents publics. On y écrit à plusieurs, en temps réel, et le code est sous licence MIT.</p>
          <p>Écrire est le travail, pas une interruption du travail. Pourtant, chaque changement de mise en forme coupe la phrase en cours : on lâche le clavier, on prend la souris, on ouvre un menu, on choisit. Le <a href="https://docs.la-suite.eu/manifesto.html" {...ext}>manifeste de Docs</a> estime que la mise en forme prend presque une journée de travail par semaine, au lieu de l’écriture.</p>
          <p>Docs fait le pari inverse : moins de dix options de mise en forme, des raccourcis clavier, la syntaxe Markdown et le menu <kbd>/</kbd>. Tout ce dont on a besoin se fait sans quitter le clavier, à condition de connaître les gestes.</p>
          <p>Ce jeu sert à les apprendre. La souris marche toujours, elle coûte juste 5 secondes.</p>
          <p>Le jeu est ouvert à tous. Vos scores restent dans votre navigateur tant que vous ne rejoignez pas le classement. Si vous le rejoignez, votre pseudo, vos meilleurs temps et votre e-mail facultatif sont stockés dans <a href="https://grist.numerique.gouv.fr" {...ext}>Grist</a>, le tableur-base de données de La Suite numérique.</p>
          <p>Pour améliorer le jeu, nous mesurons sa fréquentation de façon anonyme avec <a href="https://posthog.com" {...ext}>PostHog</a>, hébergé en Europe : niveaux joués, temps, clics de souris, langue. Sans cookie, et jamais votre pseudo ni votre e-mail.</p>
          <p>Les lots du classement sont réservés aux agents publics français : nous vérifions l’adresse e-mail professionnelle des gagnants.</p>
          <p>Vous êtes agent public ? Essayez ce que vous venez d’apprendre sur <a href="https://docs.numerique.gouv.fr" {...ext}>docs.numerique.gouv.fr</a>.</p>
        </>,
        <>
          <p><a href="https://docs.numerique.gouv.fr" {...ext}>Docs</a> is the collaborative document editor of <a href="https://lasuite.numerique.gouv.fr" {...ext}>La Suite numérique</a>, the open source workplace tools built by DINUM, the French government’s digital agency, for public servants. People write together, in real time, and the code is under the MIT license.</p>
          <p>Writing is the work, not an interruption of the work. Yet every formatting change breaks the sentence you are writing: you let go of the keyboard, grab the mouse, open a menu, pick an option. The <a href="https://docs.la-suite.eu/manifesto.html" {...ext}>Docs manifesto</a> estimates that formatting takes almost a day of work each week, instead of writing.</p>
          <p>Docs makes the opposite bet: fewer than ten formatting options, keyboard shortcuts, Markdown syntax and the <kbd>/</kbd> menu. Everything you need can be done without leaving the keyboard, as long as you know the moves.</p>
          <p>This game teaches them. The mouse still works, it just costs 5 seconds.</p>
          <p>The game is open to everyone. Your scores stay in your browser until you join the leaderboard. If you join it, your nickname, your best times and your optional email are stored in <a href="https://grist.numerique.gouv.fr" {...ext}>Grist</a>, the spreadsheet-database of La Suite numérique.</p>
          <p>To improve the game, we measure its use anonymously with <a href="https://posthog.com" {...ext}>PostHog</a>, hosted in Europe: levels played, times, mouse clicks, language. No cookie, and never your nickname or your email.</p>
          <p>Leaderboard prizes are reserved for French public servants: we check the winners’ work email address.</p>
          <p>Are you a French public servant? Try what you just learned on <a href="https://docs.numerique.gouv.fr" {...ext}>docs.numerique.gouv.fr</a>. Docs is open source: anyone can <a href="https://github.com/suitenumerique/docs" {...ext}>run their own</a>.</p>
        </>,
      )}
      <div className="row"><button className="btn about-close" type="button" onClick={onClose}>{t('Fermer', 'Close')} <kbd>{t('Échap', 'Esc')}</kbd></button></div>
    </dialog>
  );
}
