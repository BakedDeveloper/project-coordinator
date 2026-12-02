import { TestBed } from '@angular/core/testing';

import { PreferencesService, PreferencesUnavailableError } from '../data/preferences.service';
import { lang, ready, setLang } from './i18n';
import { LanguageService } from './language.service';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function setup(preferences: Partial<Record<keyof PreferencesService, unknown>> = {}) {
  const service = {
    loadLanguage: vi.fn(async () => null),
    saveLanguage: vi.fn(async () => undefined),
    ...preferences,
  };
  TestBed.configureTestingModule({
    providers: [{ provide: PreferencesService, useValue: service }],
  });
  return { language: TestBed.inject(LanguageService), preferences: service };
}

describe('LanguageService', () => {
  beforeEach(() => {
    localStorage.clear();
    setLang('it');
  });
  afterEach(() => setLang('it'));

  it('takes the language saved in the account', async () => {
    const { language } = setup({ loadLanguage: vi.fn(async () => 'en') });
    await language.syncFromDatabase();
    await ready();
    expect(lang()).toBe('en');
    expect(localStorage.getItem('coordinator.language')).toBe('en');
  });

  it('falls back to English when the account has none', async () => {
    const { language } = setup();
    await language.syncFromDatabase();
    expect(lang()).toBe('en');
  });

  it('keeps the copy on this device when the load fails', async () => {
    const { language } = setup({
      loadLanguage: vi.fn(async () => {
        throw new PreferencesUnavailableError();
      }),
    });
    await language.syncFromDatabase();
    expect(lang()).toBe('it');
  });

  it('lets a choice made while loading win over the saved one', async () => {
    const load = deferred<'en' | 'it' | null>();
    const { language } = setup({ loadLanguage: vi.fn(() => load.promise) });
    const sync = language.syncFromDatabase();
    await language.choose('it');
    load.resolve('en');
    await sync;
    expect(lang()).toBe('it');
  });

  it('applies a choice at once and saves it', async () => {
    const { language, preferences } = setup();
    await language.choose('en');
    expect(lang()).toBe('en');
    expect(preferences.saveLanguage).toHaveBeenCalledWith('en');
    expect(language.saveFailed()).toBe(false);
  });

  it('says when the choice was not saved', async () => {
    const { language } = setup({
      saveLanguage: vi.fn(async () => {
        throw new PreferencesUnavailableError();
      }),
    });
    await language.choose('en');
    expect(lang()).toBe('en');
    expect(language.saveFailed()).toBe(true);
  });
});
