import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { labels, lang, locale, plural, ready, setLang, t, TranslatePipe } from './i18n';
import { EN } from './en';

@Component({
  imports: [TranslatePipe],
  template: `<p>{{ 'Da fare' | t }}</p>
    <p>{{ 'Scade il {date}' | t: { date: day() } }}</p>`,
})
class Host {
  readonly day = signal('4 dic');
}

describe('translation (issue #73)', () => {
  // The tests of the app are written in Italian (testing/test-providers.ts): back to it.
  afterEach(() => setLang('it'));

  it('shows Italian as written, and English from the dictionary once loaded', async () => {
    expect(t('Da fare')).toBe('Da fare');
    setLang('en');
    await ready();
    expect(lang()).toBe('en');
    expect(t('Da fare')).toBe('To do');
    expect(t('Una frase che non esiste')).toBe('Una frase che non esiste');
  });

  it('fills the placeholders, picks singular or plural, and reads a context key', async () => {
    setLang('en');
    await ready();
    expect(t('Scade il {date}', { date: '4 Dec' })).toBe('Due on 4 Dec');
    expect(plural(1, '1 task', '{n} task')).toBe('1 task');
    expect(plural(3, '1 task', '{n} task')).toBe('3 tasks');
    expect(t('Priorità|task')).toBe('Priority');
    setLang('it');
    expect(t('Priorità|task')).toBe('Priorità');
    expect(plural(3, '1 task', '{n} task')).toBe('3 task');
  });

  it('reads label maps and dates in the language on screen', async () => {
    const names = labels({ todo: 'Da fare', done: 'Fatto' });
    expect(names.todo).toBe('Da fare');
    expect(locale()).toBe('it-IT');
    setLang('en');
    await ready();
    expect(names.done).toBe('Done');
    expect(locale()).toBe('en-GB');
    expect(document.documentElement.lang).toBe('en');
  });

  it('updates the templates at once when the language changes', async () => {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const text = () =>
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('p')].map((p) => p.textContent);
    expect(text()).toEqual(['Da fare', 'Scade il 4 dic']);

    setLang('en');
    await ready();
    await fixture.whenStable();
    expect(text()).toEqual(['To do', 'Due on 4 dic']);
  });

  it('has an English text for every key, none empty', () => {
    expect(Object.values(EN).every((v) => v.trim().length > 0)).toBe(true);
  });
});
