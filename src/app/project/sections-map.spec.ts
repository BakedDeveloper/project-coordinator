import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import type { GroupCounts } from '../data/requests.service';
import { SectionsService, type ProjectProgress, type SectionTask } from '../data/sections.service';
import { SectionsMap } from './sections-map';

const counts = (c: Partial<GroupCounts>): GroupCounts => ({
  total: 0,
  done: 0,
  onHold: 0,
  blocked: 0,
  needsAnswer: 0,
  ready: 0,
  doneWithQuestions: 0,
  donePercent: null,
  ...c,
});

const PROGRESS: ProjectProgress = {
  project: counts({ total: 6, done: 2, ready: 2, needsAnswer: 1, blocked: 1, donePercent: 33 }),
  sections: [
    {
      featureId: 'f1',
      name: 'Export',
      color: '#ddeeff',
      counts: counts({ total: 4, done: 1, ready: 1, needsAnswer: 1, blocked: 1, donePercent: 25 }),
      requests: 2,
    },
    {
      featureId: null,
      name: null,
      color: null,
      counts: counts({ total: 2, done: 1, ready: 1, donePercent: 50 }),
      requests: 0,
    },
  ],
};

const task = (t: Partial<SectionTask>): SectionTask => ({
  id: 'x',
  position: null,
  title: 'Task',
  group: 'ready',
  hasOpenQuestions: false,
  sectionName: null,
  nextAction: null,
  waitingOn: null,
  closeSolution: null,
  closeOpenQuestions: null,
  sourceQuote: null,
  completedAt: null,
  featureId: 'f1',
  requestId: null,
  requestTitle: null,
  requestNumber: null,
  ...t,
});

const TASKS: SectionTask[] = [
  task({
    id: 'a',
    title: 'Excel',
    group: 'ready',
    requestId: 'r1',
    requestTitle: 'Mail di Alfredo',
    requestNumber: 13,
    position: 4,
  }),
  task({
    id: 'b',
    title: 'Limite',
    group: 'needs_answer',
    waitingOn: 'Alfredo',
    requestId: 'r2',
    requestTitle: 'Call con Andrea',
    requestNumber: 4,
  }),
  task({ id: 'c', title: 'Notturno', group: 'blocked' }),
  task({ id: 'd', title: 'CSV', group: 'done' }),
  task({ id: 'e', title: 'Senza sezione', featureId: null }),
];

async function setup(fail = false) {
  const service = {
    progress: vi.fn(() => (fail ? Promise.reject(new Error('secret')) : Promise.resolve(PROGRESS))),
    tasks: vi.fn(() => Promise.resolve(TASKS)),
  };
  await TestBed.configureTestingModule({
    imports: [SectionsMap],
    providers: [provideRouter([]), { provide: SectionsService, useValue: service }],
  }).compileComponents();
  const fixture = TestBed.createComponent(SectionsMap);
  fixture.componentRef.setInput('projectId', 'p1');
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement, service };
}

const LABELS = ['R4', 'R13', 'altri'];

const text = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim();

describe('SectionsMap (issue #88, idea 1)', () => {
  it('shows the progress of the whole project, from the database', async () => {
    const { element, service } = await setup();

    expect(service.progress).toHaveBeenCalledWith('p1');
    expect(text(element.querySelector('.overview__percent'))).toBe('33% fatto');
    const overview = element.querySelector('.overview app-status-counters')!;
    expect(text(overview.querySelector('.visually-hidden'))).toBe(
      '6 task: 2 fatti, 2 si possono fare, 1 aspetta una risposta, 1 bloccato',
    );
    // On hover, the tasks grouped by request: the requests by number, then the others.
    expect([...overview.querySelectorAll('.row__label')].map((e) => text(e))).toEqual(LABELS);
  });

  it('has one tile per section, as large as its tasks, with what waits; no section dashed', async () => {
    const { element } = await setup();

    const tiles = [...element.querySelectorAll<HTMLButtonElement>('button.tile')];
    expect(tiles.map((t) => text(t.querySelector('.tile__name')))).toEqual([
      'Export',
      'Senza sezione',
    ]);
    expect(text(tiles[0].querySelector('.tile__meta'))).toBe('4 task · 2 richieste');
    expect(text(tiles[0].querySelector('.tile__percent'))).toBe('25% fatto');
    expect(text(tiles[0].querySelector('app-status-counters .visually-hidden'))).toBe(
      '4 task: 1 fatto, 1 si può fare, 1 aspetta una risposta, 1 bloccato',
    );
    expect([...tiles[0].querySelectorAll('.tile__pending')].map((e) => text(e))).toEqual([
      'Limite: Aspetta Alfredo',
      'Notturno: Dipende da un altro task',
    ]);
    expect((tiles[0].parentElement as HTMLElement).style.flexGrow).toBe('4');
    expect(tiles[1].classList).toContain('tile--none');
  });

  it('lists the tasks of a section when its tile is clicked, and closes them', async () => {
    const { fixture, element } = await setup();
    const tile = element.querySelector<HTMLButtonElement>('button.tile')!;
    expect(tile.getAttribute('aria-expanded')).toBe('false');

    tile.click();
    await fixture.whenStable();

    expect(tile.getAttribute('aria-expanded')).toBe('true');
    const panel = element.querySelector('#section-tasks')!;
    expect(text(panel.querySelector('h2'))).toBe('Export · 4 task');
    const rows = [...panel.querySelectorAll('.task')].map((e) => text(e));
    expect(rows).toEqual([
      'Fatto: CSV',
      'Si può fare: Excel. Richiesta: Mail di Alfredo · n.4',
      'Manca una risposta: Limite. Aspetta Alfredo. Richiesta: Call con Andrea',
      'Bloccato: Notturno. Dipende da un altro task',
    ]);

    tile.click();
    await fixture.whenStable();
    expect(panel.querySelector('.task')).toBeNull();
  });

  it('says when the sections cannot be read', async () => {
    const { element } = await setup(true);
    expect(text(element.querySelector('[role="alert"]'))).toContain(
      'Non riesco a caricare le sezioni',
    );
    expect(element.textContent).not.toContain('secret');
  });
});
