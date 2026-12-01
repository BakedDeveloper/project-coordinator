import { TestBed } from '@angular/core/testing';

import { FiltersStore } from './filters.store';
import { TaskFiltersBar } from './task-filters';

async function setup(showProjects = true) {
  await TestBed.configureTestingModule({ imports: [TaskFiltersBar] }).compileComponents();
  const fixture = TestBed.createComponent(TaskFiltersBar);
  fixture.componentRef.setInput('showProjects', showProjects);
  fixture.componentRef.setInput('people', ['Alfredo', 'Marta']);
  fixture.componentRef.setInput('projects', [
    { id: 'p1', name: 'Casa', color: null, scope: 'personal' },
  ]);
  fixture.componentRef.setInput('matchCount', 3);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const store = TestBed.inject(FiltersStore);
  const button = (text: string) =>
    Array.from(element.querySelectorAll('button')).find((b) => b.textContent?.trim() === text)!;
  const click = async (b: HTMLButtonElement) => {
    b.click();
    await fixture.whenStable();
  };
  const sections = () =>
    Array.from(element.querySelectorAll('.section__title')).map((s) =>
      s.firstChild?.textContent?.trim(),
    );
  return { fixture, element, store, button, click, sections };
}

describe('TaskFiltersBar', () => {
  it('opens the panel with every section and its pressed state', async () => {
    const { element, button, click, sections } = await setup();
    const trigger = element.querySelector<HTMLButtonElement>('.trigger')!;
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    await click(trigger);

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(sections()).toEqual(['Progetti', 'Ambito', 'Scadenza', 'Fonte', 'Segnali']);
    expect(button('Tutti').getAttribute('aria-pressed')).toBe('true');
    expect(button('Mostra 3 task')).toBeTruthy();
  });

  it('leaves out projects and scope on a project board, and keeps them when clearing', async () => {
    const { element, store, button, click, sections } = await setup(false);
    store.set({ projects: ['p1'], scope: 'work', due: 'today' });
    await click(element.querySelector<HTMLButtonElement>('.trigger')!);

    expect(sections()).toEqual(['Scadenza', 'Fonte', 'Segnali']);
    expect(Array.from(element.querySelectorAll('.chip__label')).map((c) => c.textContent)).toEqual([
      'Scadenza: oggi',
    ]);

    await click(button('Azzera'));
    expect(store.filters()).toEqual({ projects: ['p1'], scope: 'work' });
  });

  it('turns a due filter off with a second press', async () => {
    const { element, store, button, click } = await setup();
    await click(element.querySelector<HTMLButtonElement>('.trigger')!);

    await click(button('Scaduti'));
    expect(store.filters()).toEqual({ due: 'overdue' });
    expect(button('Scaduti').getAttribute('aria-pressed')).toBe('true');

    await click(button('Scaduti'));
    expect(store.filters()).toEqual({});
  });

  it('keeps people and channels apart from "Senza fonte"', async () => {
    const { element, store, button, click } = await setup();
    await click(element.querySelector<HTMLButtonElement>('.trigger')!);

    await click(button('Alfredo'));
    await click(button('Email'));
    expect(store.filters()).toEqual({ people: ['Alfredo'], channels: ['email'] });

    await click(button('Senza fonte'));
    expect(store.filters()).toEqual({ noSource: true });

    await click(button('Marta'));
    expect(store.filters()).toEqual({ people: ['Marta'] });
  });

  it('toggles signals with checkboxes', async () => {
    const { element, store, fixture, click } = await setup();
    await click(element.querySelector<HTMLButtonElement>('.trigger')!);
    const boxes = Array.from(element.querySelectorAll<HTMLLabelElement>('.check')).filter((l) =>
      l.textContent?.includes('Domanda da fare'),
    );
    boxes[0].querySelector('input')!.click();
    await fixture.whenStable();
    expect(store.filters()).toEqual({ signals: ['question_to_ask'] });
  });

  it('closes and gives the focus back to the Filtri button', async () => {
    const { element, button, click } = await setup();
    const trigger = element.querySelector<HTMLButtonElement>('.trigger')!;
    await click(trigger);

    await click(element.querySelector<HTMLButtonElement>('.panel__close')!);

    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    expect(button('Mostra 3 task')).toBeUndefined();
  });

  it('removes one filter from its chip, with a label that names it', async () => {
    const { element, store, fixture } = await setup();
    store.set({ due: 'week', signals: ['blocked'] });
    await fixture.whenStable();

    const remove = element.querySelectorAll<HTMLButtonElement>('.chip__remove');
    expect(remove[1].getAttribute('aria-label')).toBe('Togli il filtro Bloccato');
    remove[1].click();
    await fixture.whenStable();

    expect(store.filters()).toEqual({ due: 'week' });
  });
});
