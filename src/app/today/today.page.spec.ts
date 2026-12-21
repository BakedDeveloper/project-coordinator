import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { DayPlanService, type TodayData, type TodayTask } from '../data/day-plan.service';
import { CLOCK } from '../shared/clock';
import { TodayPage } from './today.page';

function task(id: string, overrides: Partial<TodayTask> = {}): TodayTask {
  return {
    id,
    title: `Task ${id}`,
    status: 'todo',
    projectId: 'p1',
    projectName: 'Alfa',
    projectScope: 'work',
    projectColor: '#1c656d',
    requestId: null,
    requestNumber: null,
    requestPosition: null,
    ...overrides,
  };
}

function data(plan: string[]): TodayData {
  const tasks = [
    task('r1', { requestId: 'r13', requestNumber: 13, requestPosition: 1 }),
    task('r2', { requestId: 'r13', requestNumber: 13, requestPosition: 2 }),
    task('f1'),
  ];
  const reason = {
    focus: true,
    dueDate: null,
    blocksOthers: false,
    isBlocked: false,
    askWho: null,
  };
  return {
    tasks: new Map(tasks.map((t) => [t.id, t])),
    suggestions: [{ taskId: 'r1', rank: 1, reason }],
    plan,
    requests: new Map([
      [
        'r13',
        { id: 'r13', number: 13, title: 'Lista di Marco', projectId: 'p1', taskIds: ['r1', 'r2'] },
      ],
    ]),
    checkpoints: [
      {
        id: 'c1',
        name: 'Prova in Test',
        dueDate: '2026-12-22',
        projectId: 'p1',
        projectName: 'Alfa',
        projectColor: null,
        openTasks: 3,
      },
    ],
    toAsk: [{ personId: 'u1', name: 'Marco', toAsk: 2, waiting: 1, projects: ['Alfa'] }],
    focus: ['Alfa'],
  };
}

async function setup(plan: string[]) {
  const service = {
    load: vi.fn(async () => data(plan)),
    add: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    reorder: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({
    imports: [TodayPage],
    providers: [
      provideRouter([]),
      { provide: DayPlanService, useValue: service },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 21, 9) },
    ],
  });
  const fixture = TestBed.createComponent(TodayPage);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, element: fixture.nativeElement as HTMLElement, service };
}

function button(element: HTMLElement, text: string): HTMLButtonElement {
  const found = Array.from(element.querySelectorAll('button')).find((b) =>
    (b.getAttribute('aria-label') ?? b.textContent ?? '').includes(text),
  );
  if (!found) {
    throw new Error(`No button «${text}»`);
  }
  return found;
}

describe('TodayPage', () => {
  it('shows the suggestions grouped by request and the plan of today', async () => {
    const { element } = await setup(['f1']);

    const columns = element.querySelectorAll('section.column');
    expect(columns[0].textContent).toContain('Lista di Marco');
    expect(columns[0].textContent).toContain('focus di oggi');
    expect(columns[1].textContent).toContain('Task f1');
    expect(element.querySelector('.date')?.textContent).toContain('focus su Alfa');
  });

  it('adds a suggestion to the plan, after the tasks already in it', async () => {
    const { fixture, element, service } = await setup(['f1']);

    button(element, 'Aggiungi al piano Task r1').click();
    await fixture.whenStable();

    expect(service.add).toHaveBeenCalledWith(['r1'], 1);
    expect(service.load).toHaveBeenCalledTimes(2);
  });

  it('moves a request of the plan with the keyboard buttons and saves the order', async () => {
    const { fixture, element, service } = await setup(['f1', 'r1']);

    const up = button(element, 'Sposta su Lista di Marco');
    up.focus();
    up.click();
    await fixture.whenStable();

    expect(service.reorder).toHaveBeenCalledWith(['r1', 'f1']);
  });

  it('opens the checkpoints and the people to ask, and closes them with Escape', async () => {
    const { fixture, element } = await setup([]);

    button(element, 'Checkpoint').click();
    fixture.detectChanges();
    expect(element.querySelector('#today-popup')?.textContent).toContain(
      '3 task da chiudere prima',
    );

    element
      .querySelector('#today-popup')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(element.querySelector('#today-popup')).toBeNull();

    button(element, 'Da chiedere').click();
    fixture.detectChanges();
    expect(element.querySelector('#today-popup')?.textContent).toContain('2 da chiedere');
  });
});
