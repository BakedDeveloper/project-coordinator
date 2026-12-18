import { TestBed } from '@angular/core/testing';

import { OriginMark, kindLabel } from './origin-mark';

async function render(inputs: Record<string, unknown>) {
  await TestBed.configureTestingModule({ imports: [OriginMark] }).compileComponents();
  const fixture = TestBed.createComponent(OriginMark);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  return {
    element,
    shown: element.querySelector('.origin__text')?.textContent?.trim() ?? null,
    spoken: element.querySelector('.visually-hidden')?.textContent?.trim(),
  };
}

describe('OriginMark (issue #142)', () => {
  it('names the person who asked, and says so to screen readers', async () => {
    const { element, shown, spoken } = await render({ requested: true, person: 'Marco' });

    expect(shown).toBe('Marco');
    expect(spoken).toBe('Chiesto da Marco');
    expect(element.classList).not.toContain('origin--ours');
  });

  it('names the nature of our own tasks, dashed and purple', async () => {
    const { element, shown, spoken } = await render({
      requested: false,
      kind: 'security',
      chip: true,
    });

    expect(shown).toBe('Sicurezza');
    expect(spoken).toBe('Nostro, Sicurezza');
    expect(element.classList).toContain('origin--ours');
    expect(element.classList).toContain('origin--chip');
  });

  it('says it in full in the task detail', async () => {
    expect(
      (await render({ requested: true, person: 'Marco', date: '30 nov', long: true })).shown,
    ).toBe('Chiesto da Marco il 30 nov');
    TestBed.resetTestingModule();
    expect((await render({ requested: false, kind: null, long: true })).shown).toBe(
      "Nostro · Altro · nessuno l'ha chiesto",
    );
  });

  it('shows the icon alone in the calendar, still readable', async () => {
    const { shown, spoken } = await render({ requested: true, person: 'Laura', bare: true });

    expect(shown).toBeNull();
    expect(spoken).toBe('Chiesto da Laura');
  });

  it('labels the natures, unknown ones as written', () => {
    expect(kindLabel('release')).toBe('Rilascio');
    expect(kindLabel(null)).toBe('Altro');
    expect(kindLabel('docs')).toBe('docs');
  });
});
