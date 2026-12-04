// The game speaks French or English, chosen once when the page loads:
// ?lang=fr|en in the address, else the player's last choice, else the
// browser's language (French for any fr-*, English otherwise).
// Switching language saves the choice and reloads the page.
export type Lang = 'fr' | 'en';
const KEY = 'lave.lang';
const isLang = (v: unknown): v is Lang => v === 'fr' || v === 'en';

function detect(): Lang {
  const param = new URLSearchParams(location.search).get('lang');
  if (isLang(param)) return param;
  try { const saved = localStorage.getItem(KEY); if (isLang(saved)) return saved; } catch { /* storage unavailable */ }
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language || ''];
  return langs.some((l) => /^fr\b/i.test(l)) ? 'fr' : 'en';
}

export const LANG: Lang = detect();
document.documentElement.lang = LANG;
if (LANG === 'en') document.title = 'The mouse is lava';

/** The French or the English text, for the language of the page. */
export const t = <T>(fr: T, en: T): T => (LANG === 'en' ? en : fr);

/** Plural "s" for both languages, which share the rule for 0 and 1 apart: 0 is singular in French, plural in English. */
export const plural = (n: number) => (n > 1 || (LANG === 'en' && n === 0) ? 's' : '');

export function switchLang(to: Lang) {
  try { localStorage.setItem(KEY, to); } catch { /* storage unavailable */ }
  const url = new URL(location.href);
  if (url.searchParams.has('lang')) { url.searchParams.set('lang', to); location.replace(url.href); } else location.reload();
}
