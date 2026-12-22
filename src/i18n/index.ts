// The page's language: Dutch or English. Every user-visible text is in the catalogues (nl.ts, en.ts, and tone.*.ts for
// the tone data); the code asks for it with t('key'). The language is chosen once, when the page loads: changing it
// reloads the page, so nothing on it has to be redrawn.

import { store } from '../lib/dom.ts';
import { en } from './en.ts';
import { nl, type Messages } from './nl.ts';
import { toneEn } from './tone.en.ts';
import { toneNl, type ToneText } from './tone.nl.ts';

export type Lang = 'nl' | 'en';
export type Key = keyof Messages;
export type Params = Record<string, string | number>;

/** The languages, each in its own words, as the language menu shows them. */
export const LANGS: Record<Lang, string> = { nl: 'Nederlands', en: 'English' };
const STORE_KEY = 'lang';

/** The product's name: the App Store app is TonePair (#18), the web page is ToneMatch. The catalogues say ToneMatch. */
export const NAME: string = typeof window !== 'undefined' && window.ToneMatchApp ? 'TonePair' : 'ToneMatch';

export const isLang = (v: unknown): v is Lang => v === 'nl' || v === 'en';

/** Dutch for a Dutch-speaking browser, English for everyone else. `list` is navigator.languages, most wanted first. */
export function fromBrowser(list: readonly string[]): Lang {
  for (const l of list) {
    if (/^nl(?:-|$)/i.test(l)) return 'nl';
    if (/^en(?:-|$)/i.test(l)) return 'en';
  }
  return 'en';
}

/**
 * In the iOS app: the app's language (iOS Settings, per app), so the page and the app's own screens agree. On the
 * web (and in an app that does not say): the choice made in the page, else the browser's languages. Without a page
 * (the unit tests): Dutch.
 */
function detect(): Lang {
  if (typeof document === 'undefined') return 'nl';
  const app = window.ToneMatchApp?.language;
  if (isLang(app)) return app;
  const chosen = store.get<unknown>(STORE_KEY, null);
  if (isLang(chosen)) return chosen;
  return fromBrowser(navigator.languages?.length ? navigator.languages : [navigator.language || '']);
}

let lang: Lang = detect();

export const getLang = (): Lang => lang;

/** For tests only: the page itself changes language with chooseLang(). */
export function setLang(l: Lang): void {
  lang = l;
}

/** Remembers the language for this browser and reloads the page in it. */
export function chooseLang(l: Lang): void {
  store.set(STORE_KEY, l); // without storage the page reloads in the browser's language
  location.reload();
}

/** Fills {name} placeholders. A placeholder without a value stays as it is, so a missing one shows in a test. */
export const fill = (text: string, params?: Params): string =>
  params ? text.replace(/\{(\w+)\}/g, (m, k: string) => (Object.hasOwn(params, k) ? String(params[k]) : m)) : text;

/** The text for `key` in the page's language. */
export function t(key: Key, params?: Params): string {
  return fill((lang === 'en' ? en : nl)[key].replaceAll('ToneMatch', NAME), params);
}

/** Texts of the tone data (tips, guitars, artist notes) in the page's language. */
export const tone = (): ToneText => (lang === 'en' ? toneEn : toneNl);

/** A date as the page's language writes it. */
export const date = (at: number): string => new Date(at).toLocaleDateString(lang === 'en' ? 'en-GB' : 'nl-NL');

/**
 * Puts the page's own texts (src/index.html) in the page's language: data-i18n sets the text, data-i18n-html the
 * markup (catalogue text only, never input) and data-i18n-attr attributes, as "name=key;name=key".
 */
export function translatePage(root: ParentNode = document): void {
  document.documentElement.lang = lang;
  document.title = t('page.title');
  for (const el of root.querySelectorAll<HTMLElement>('[data-name]')) el.textContent = NAME;
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t(el.dataset.i18n as Key);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-html]')) el.innerHTML = t(el.dataset.i18nHtml as Key);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-attr]')) {
    for (const pair of (el.dataset.i18nAttr as string).split(';')) {
      const [name, key] = pair.split('=');
      el.setAttribute(name.trim(), t(key.trim() as Key));
    }
  }
}

/** The language menu in the footer. Not in the app: there iOS Settings chooses the app's language. */
export function initLang(): void {
  translatePage();
  const sel = document.getElementById('langSel') as HTMLSelectElement | null;
  if (!sel) return;
  if (window.ToneMatchApp) {
    (sel.closest('.langrow') as HTMLElement | null)?.setAttribute('hidden', '');
    return;
  }
  sel.replaceChildren(
    ...Object.entries(LANGS).map(([k, name]) => {
      const o = new Option(name, k, false, k === lang);
      o.lang = k; // each name in its own language, also for a screen reader
      return o;
    }),
  );
  sel.onchange = () => {
    if (isLang(sel.value) && sel.value !== lang) chooseLang(sel.value);
  };
}
