import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { ProjectService } from '../data/project.service';
import { ProjectUpdatesService, type ProjectUpdate } from '../data/project-updates.service';
import { RequestDetailNav } from '../request-detail/request-detail-nav';
import { TaskDetailNav } from '../task-detail/task-detail-nav';
import { ProjectUpdatesPopup } from './project-updates';

const update = (o: Partial<ProjectUpdate>): ProjectUpdate => ({
  projectId: 'p1',
  source: 'work',
  number: 2,
  startedAt: '2026-11-30T10:15:00Z',
  endedAt: '2026-11-30T11:00:00Z',
  changes: 6,
  tasksCreated: 1,
  statusChanges: 1,
  tasksUpdated: 2,
  requestsCreated: 1,
  waitsAndBlocks: 0,
  ...o,
});

const UPDATES = [
  update({ number: 2 }),
  update({ number: 1, changes: 3, tasksCreated: 0, statusChanges: 0, requestsCreated: 0 }),
];

async function setup() {
  const detail = vi.fn(async () => ({
    rows: [
      {
        id: 1,
        changedAt: '2026-11-30T10:15:00Z',
        tableName: 'requests',
        operation: 'INSERT' as const,
        recordId: 'r15',
        taskId: null,
        oldRow: null,
        newRow: { title: 'Mail sul report' },
      },
      {
        id: 2,
        changedAt: '2026-11-30T10:16:00Z',
        tableName: 'tasks',
        operation: 'INSERT' as const,
        recordId: 't9',
        taskId: 't9',
        oldRow: null,
        newRow: { title: 'Colonna capiarea' },
      },
      {
        id: 3,
        changedAt: '2026-11-30T10:20:00Z',
        tableName: 'tasks',
        operation: 'UPDATE' as const,
        recordId: 't1',
        taskId: 't1',
        oldRow: { status: 'todo' },
        newRow: { status: 'in_progress' },
      },
    ],
    refs: {
      tasks: new Map([
        ['t9', { title: 'Colonna capiarea', requestNumber: 15, position: 1, last: 4 }],
        ['t1', { title: 'Export in Excel', requestNumber: 13, position: 9, last: 10 }],
      ]),
      requests: new Map([['r15', { number: 15, last: 4 }]]),
    },
  }));
  const list = vi.fn(async () => UPDATES);
  await TestBed.configureTestingModule({
    imports: [ProjectUpdatesPopup],
    providers: [
      provideRouter([]),
      { provide: ProjectUpdatesService, useValue: { list, detail, latest: vi.fn() } },
      {
        provide: ProjectService,
        useValue: {
          list: async () => [
            { id: 'p1', name: 'Alfa', status: 'active', scope: 'work', color: '#1c7a80' },
          ],
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ProjectUpdatesPopup);
  const element = fixture.nativeElement as HTMLElement;
  document.body.appendChild(element);
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  await TestBed.inject(Router).navigate([], { queryParams: { aggiornamenti: 'p1' } });
  await settle();
  return { element, list, detail, settle };
}

const text = (e: Element | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim();

describe('ProjectUpdatesPopup (issue #115)', () => {
  afterEach(() => document.body.querySelectorAll('app-project-updates').forEach((e) => e.remove()));

  it('opens from the address with the last updates and what the newest one did', async () => {
    const { element, list, detail } = await setup();

    expect(list).toHaveBeenCalledWith('p1');
    expect(detail).toHaveBeenCalledWith(UPDATES[0]);
    expect(element.querySelector('dialog')!.hasAttribute('open')).toBe(true);
    expect(element.querySelectorAll('.run')).toHaveLength(2);
    expect(element.querySelector('.run')!.getAttribute('aria-current')).toBe('true');
    expect(text(element.querySelector('.main .muted'))).toBe(
      '1 richiesta nuova · 1 task nuovo · 1 cambio di stato',
    );
    const rows = [...element.querySelectorAll('.rows')].map((ul) =>
      [...ul.querySelectorAll('.row')].map((li) => text(li)),
    );
    expect(rows[0]).toEqual(['R15Richiesta 15: Mail sul report']);
    expect(rows[1][0]).toContain('Nuovo');
    expect(rows[1][0]).toContain('Richiesta 15, task 1 di 4: Colonna capiarea');
    expect(rows[1][1]).toContain('Stato');
    expect(rows[1][1]).toContain('Da fare → In corso');
  });

  it('opens a task or a request, chooses another update, and closes', async () => {
    const { element, detail, settle } = await setup();
    const openTask = vi
      .spyOn(TestBed.inject(TaskDetailNav), 'open')
      .mockImplementation(() => undefined);
    const openRequest = vi
      .spyOn(TestBed.inject(RequestDetailNav), 'open')
      .mockImplementation(() => undefined);

    const links = [...element.querySelectorAll<HTMLButtonElement>('.link')];
    links[0].click();
    expect(openRequest).toHaveBeenCalledWith('r15', expect.any(HTMLButtonElement));
    links[1].click();
    expect(openTask).toHaveBeenCalledWith('t9', expect.any(HTMLButtonElement));

    element.querySelectorAll<HTMLButtonElement>('.run')[1].click();
    await settle();
    expect(detail).toHaveBeenLastCalledWith(UPDATES[1]);

    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => text(b) === 'Chiudi')!
      .click();
    await settle();
    expect(TestBed.inject(Location).path()).not.toContain('aggiornamenti=');
  });
});
