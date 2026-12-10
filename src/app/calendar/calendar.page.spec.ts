import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { CalendarService, type CalendarItem } from '../data/calendar.service';
import { CLOCK } from '../shared/clock';
import { TaskDetailNav } from '../task-detail/task-detail-nav';
import { CalendarPage } from './calendar.page';

const item = (i: Partial<CalendarItem>): CalendarItem => ({
  key: 'task:x',
  kind: 'task',
  taskId: 'x',
  title: 'Task',
  date: '2026-12-02',
  projectId: 'p1',
  projectName: 'Reply · Fleet',
  projectShort: 'Fleet',
  color: '#2f5f93',
  projectScope: 'work',
  task: null,
  ...i,
});

const ITEMS = [
  item({ key: 'task:a', taskId: 'a', title: 'Export in Excel', date: '2026-12-04' }),
  item({
    key: 'checkpoint:c',
    kind: 'checkpoint',
    taskId: null,
    title: 'Collaudo',
    date: '2026-12-12',
  }),
  item({
    key: 'waiting:w',
    kind: 'waiting',
    taskId: 'a',
    title: 'Chiedere a Alfredo: righe?',
    date: '2026-12-03',
  }),
];
const LATE = [item({ key: 'task:l', taskId: 'l', title: 'Scaduto', date: '2026-11-26' })];

async function setup(params: Record<string, string> = {}) {
  const load = vi.fn((from: string | null) => Promise.resolve(from === null ? LATE : ITEMS));
  await TestBed.configureTestingModule({
    imports: [CalendarPage],
    providers: [
      provideRouter([]),
      { provide: CalendarService, useValue: { load } },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 2, 9, 0) },
    ],
  }).compileComponents();
  await TestBed.inject(Router).navigate([], { queryParams: params });
  const fixture = TestBed.createComponent(CalendarPage);
  const element = fixture.nativeElement as HTMLElement;
  document.body.appendChild(element);
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  await settle();
  return { fixture, element, load, settle };
}

const text = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim();
const dayCell = (element: HTMLElement, n: number) =>
  [...element.querySelectorAll('td.day')].find(
    (td) =>
      !td.classList.contains('day--outside') &&
      text(td.querySelector('.day__number')) === String(n),
  )!;

describe('CalendarPage (issue #71)', () => {
  afterEach(() => document.body.querySelectorAll('app-calendar-page').forEach((e) => e.remove()));

  it('reads the month shown and what is late, and puts each item on its day with its project', async () => {
    const { element, load } = await setup();

    expect(load).toHaveBeenCalledWith('2026-11-30', '2027-01-03');
    expect(load).toHaveBeenCalledWith(null, '2026-12-01');
    expect(text(element.querySelector('.head__period'))).toBe('Dicembre 2026');
    expect(text(dayCell(element, 4))).toContain('Fleet: Export in Excel');
    expect(text(dayCell(element, 12))).toContain('Checkpoint: Collaudo');
    expect(text(dayCell(element, 3))).toContain('Chiedere a Alfredo: righe?');
    expect(dayCell(element, 2).classList).toContain('day--today');
    expect(text(element.querySelector('.late-count'))).toBe('1 in ritardo');
  });

  it('opens the task detail from an item; a checkpoint is plain text', async () => {
    const { element } = await setup();
    const open = vi
      .spyOn(TestBed.inject(TaskDetailNav), 'open')
      .mockImplementation(() => undefined);

    dayCell(element, 4).querySelector<HTMLButtonElement>('button.chip')!.click();
    expect(open).toHaveBeenCalledWith('a', expect.any(HTMLButtonElement));
    expect(dayCell(element, 12).querySelector('button.chip')).toBeNull();
  });

  it('switches to the week and moves with the arrows and the keyboard, in the address', async () => {
    const { element, settle } = await setup();
    const location = TestBed.inject(Location);

    [...element.querySelectorAll<HTMLButtonElement>('.switch button')][1].click();
    await settle();
    expect(location.path()).toContain('vista=settimana');
    expect(text(element.querySelector('.head__period'))).toBe('30 nov – 6 dic 2026');
    expect(element.querySelectorAll('.week__day')).toHaveLength(7);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await settle();
    expect(text(element.querySelector('.head__period'))).toBe('7 dic – 13 dic 2026');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 't' }));
    await settle();
    expect(text(element.querySelector('.head__period'))).toBe('30 nov – 6 dic 2026');
  });

  it('opens the list of the projects in view', async () => {
    const { element, settle } = await setup();
    const button = element.querySelector<HTMLButtonElement>('.projects button')!;
    expect(text(button)).toBe('Progetti (1)');

    button.click();
    await settle();
    expect(text(element.querySelector('#calendar-projects'))).toBe('Fleet: 3 scadenze');
  });

  it('starts from the view and the day in the address', async () => {
    const { element, load } = await setup({ vista: 'settimana', giorno: '2027-01-13' });

    expect(text(element.querySelector('.head__period'))).toBe('11 gen – 17 gen 2027');
    expect(load).toHaveBeenCalledWith('2027-01-11', '2027-01-17');
  });
});
