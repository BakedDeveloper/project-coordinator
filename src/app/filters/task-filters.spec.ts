import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { RequestsService } from '../data/requests.service';

import { FiltersStore } from './filters.store';
import { TaskFiltersBar } from './task-filters';

async function setup(showProjects = true) {
  await TestBed.configureTestingModule({
    imports: [TaskFiltersBar],
    providers: [provideRouter([])],
  }).compileComponents();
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

describe('TaskFiltersBar, the request filter (issue #134)', () => {
  const R1 = '00000000-0000-4000-8000-000000000001';
  const summary = (id: string, number: number, title: string, projectId = 'p1') => ({
    id,
    projectId,
    title,
    channel: null,
    person: null,
    date: null,
    number,
    lastPosition: null,
    counts: {
      total: 1,
      done: 0,
      onHold: 0,
      blocked: 0,
      needsAnswer: 0,
      ready: 1,
      doneWithQuestions: 0,
      donePercent: 0,
    },
  });

  async function setupRequests(params: Record<string, string> = {}) {
    const summaries = vi.fn(
      async () =>
        new Map([
          [R1, summary(R1, 13, 'Lista di Marco')],
          ['r2', summary('r2', 4, 'Chiamata')],
        ]),
    );
    await TestBed.configureTestingModule({
      imports: [TaskFiltersBar],
      providers: [provideRouter([]), { provide: RequestsService, useValue: { summaries } }],
    }).compileComponents();
    await TestBed.inject(Router).navigate([], { queryParams: params });
    const fixture = TestBed.createComponent(TaskFiltersBar);
    fixture.componentRef.setInput('projects', [
      { id: 'p1', name: 'Alfa', color: null, scope: 'work' },
    ]);
    fixture.componentRef.setInput('requestIds', [R1, 'r2']);
    const element = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    await settle();
    return { element, settle, summaries };
  }

  it('lists the requests of the tasks and filters by the one chosen, in the address', async () => {
    const { element, settle } = await setupRequests();
    const add = element.querySelector<HTMLButtonElement>('.picker__button')!;
    expect(add.textContent?.trim()).toBe('Richiesta');

    add.click();
    await settle();
    const items = [...element.querySelectorAll<HTMLButtonElement>('.picker__item')];
    expect(items.map((b) => b.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'R13Richiesta 13: Lista di Marco, Alfa',
      'R4Richiesta 4: Chiamata, Alfa',
    ]);

    items[0].click();
    await settle();
    expect(TestBed.inject(Location).path()).toContain(`filtro-richiesta=${R1}`);
    expect(element.querySelector('.chip--request .chip__label')?.textContent).toContain(
      'Lista di Marco',
    );
    expect(element.querySelector('.trigger__count')?.textContent).toBe('· 1');
    expect(element.querySelector('.picker__button')).toBeNull();
  });

  it('removes the request filter from its chip', async () => {
    const { element, settle } = await setupRequests({ 'filtro-richiesta': R1 });
    const remove = element.querySelector<HTMLButtonElement>('.chip--request .chip__remove')!;
    expect(remove.getAttribute('aria-label')).toBe(
      'Togli il filtro della richiesta Lista di Marco',
    );

    remove.click();
    await settle();
    expect(TestBed.inject(Location).path()).not.toContain('filtro-richiesta');
    expect(element.querySelector('.chip--request')).toBeNull();
  });
});
