import { Pipe, signal, type PipeTransform } from '@angular/core';

/** The languages of the interface (issue #73): English is the default. */
export type Lang = 'en' | 'it';

export const LANGS: readonly Lang[] = ['en', 'it'];
export const DEFAULT_LANG: Lang = 'en';

const STORAGE_KEY = 'coordinator.language';

/**
 * The language on screen. It starts from the copy kept on this device, so the first paint is
 * already in the right language; the saved choice in the database replaces it once read.
 */
const current = signal<Lang>(readStored());

export const lang = current.asReadonly();

/**
 * The English texts, loaded apart from the first bundle (they are ~20 kB): only when English is
 * on screen. Until they arrive a text shows in Italian; `ready()` lets the app wait for them.
 */
const english = signal<Readonly<Record<string, string>> | null>(null);
let loading: Promise<void> | null = null;

function loadEnglish(): Promise<void> {
  loading ??= import('./en').then((m) => english.set(m.EN));
  return loading;
}

/** Resolves when the texts of the language on screen are there: before the app starts. */
export function ready(): Promise<void> {
  return current() === 'en' ? loadEnglish() : Promise.resolve();
}

if (typeof document !== 'undefined') {
  document.documentElement.lang = current();
}

/** Changes the language at once, everywhere: texts, dates and numbers. */
export function setLang(value: Lang): void {
  if (value === 'en') {
    void loadEnglish();
  }
  current.set(value);
  document.documentElement.lang = value;
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Not kept on this device: the database copy still applies.
  }
}

export function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'it';
}

/** The locale of dates and numbers for the language on screen. */
export function locale(): string {
  return current() === 'en' ? 'en-GB' : 'it-IT';
}

/**
 * A text of the interface in the language on screen. The key is the Italian text, so Italian
 * needs no dictionary; English comes from `EN` (en.ts), and a missing key falls back to Italian
 * (`pnpm lint` catches it). `{name}` placeholders are filled from `params`. It reads the language signal, so
 * computed values and templates update when the language changes.
 */
export function t(key: string, params?: Readonly<Record<string, string | number>>): string {
  // A long text of a template may be written on several lines: the spaces count as one.
  const clean = key.replace(/\s+/g, ' ');
  // 'Priorità|task': a context after the bar tells apart texts that are the same in Italian.
  const italian = clean.split('|')[0];
  const text = current() === 'en' ? (english()?.[clean] ?? italian) : italian;
  return params ? fill(text, params) : text;
}

/** «1 task», «3 task»: the singular for 1, the plural otherwise, in the language on screen. */
export function plural(
  n: number,
  one: string,
  many: string,
  params?: Readonly<Record<string, string | number>>,
): string {
  return t(n === 1 ? one : many, { n, ...params });
}

/**
 * A map of labels written in Italian, read in the language on screen. Every value is a key of
 * `EN` (the missing-key check reads them from here).
 */
export function labels<K extends PropertyKey>(
  map: Readonly<Record<K, string>>,
): Readonly<Record<K, string>> {
  return new Proxy(map, {
    get: (target, key) => {
      const value = (target as Record<string | symbol, unknown>)[key];
      return typeof value === 'string' ? t(value) : value;
    },
  });
}

/**
 * Marks texts chosen at run time (`plural(n, SPOKEN[g][0], SPOKEN[g][1])`) as keys, so the
 * missing-key check finds them. It returns them as they are.
 */
export function keys<const T extends readonly string[]>(...texts: T): T {
  return texts;
}

function fill(text: string, params: Readonly<Record<string, string | number>>): string {
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

function readStored(): Lang {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isLang(value) ? value : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

/**
 * `{{ 'Da fare' | t }}`, `{{ 'Scade il {date}' | t: { date } }}`. Impure: it reads the language
 * signal, so it updates when the language changes.
 */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  transform(key: string, params?: Readonly<Record<string, string | number>>): string {
    return t(key, params);
  }
}

/**
 * `{{ count | tp: '1 task' : '{n} task' }}`: the singular key for 1, the plural one otherwise,
 * with `{n}` filled in. Impure, like `t`.
 */
@Pipe({ name: 'tp', pure: false })
export class TranslatePluralPipe implements PipeTransform {
  transform(
    n: number,
    one: string,
    many: string,
    params?: Readonly<Record<string, string | number>>,
  ): string {
    return plural(n, one, many, params);
  }
}
