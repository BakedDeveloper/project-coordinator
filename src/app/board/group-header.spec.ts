import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import type { ProjectUpdate } from '../data/project-updates.service';
import { ProjectUpdatesNav } from '../project-updates/project-updates-nav';
import type { TaskGroup } from './board.model';
import { boardTask } from '../../testing/board-task.fixture';
import { GroupHeader } from './group-header';

const GROUP: TaskGroup = {
  key: 'p1',
  level: 'project',
  depth: 0,
  label: 'Alfa',
  project: { id: 'p1', name: 'Alfa', color: '#1c7a80' },
  channel: null,
  requestId: null,
  empty: false,
  tasks: [],
  children: [],
};

const update = (endedAt: string): ProjectUpdate => ({
  projectId: 'p1',
  source: 'work',
  number: 3,
  startedAt: endedAt,
  endedAt,
  changes: 4,
  tasksCreated: 0,
  statusChanges: 1,
  tasksUpdated: 2,
  requestsCreated: 0,
  waitsAndBlocks: 0,
});

async function render(u: ProjectUpdate | null) {
  await TestBed.configureTestingModule({
    imports: [GroupHeader],
    providers: [provideRouter([])],
  }).compileComponents();
  const fixture = TestBed.createComponent(GroupHeader);
  fixture.componentRef.setInput('group', GROUP);
  fixture.componentRef.setInput('update', u);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('GroupHeader, last update of the project (issue #115)', () => {
  it('says how long ago the accounts updated the project, and opens the updates', async () => {
    const element = await render(update(new Date(Date.now() - 2 * 3_600_000).toISOString()));
    const pill = element.querySelector<HTMLButtonElement>('button.updated')!;

    expect(pill.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      "↻ 2 ore fa: aggiornamenti del progetto, l'ultimo da Claude lavoro",
    );
    expect(pill.classList).toContain('updated--recent');

    const open = vi
      .spyOn(TestBed.inject(ProjectUpdatesNav), 'open')
      .mockImplementation(() => undefined);
    pill.click();
    expect(open).toHaveBeenCalledWith('p1', pill);
  });

  it('is quiet for an older update, and absent without one', async () => {
    const element = await render(update(new Date(Date.now() - 4 * 86_400_000).toISOString()));
    expect(element.querySelector('button.updated')!.classList).not.toContain('updated--recent');

    TestBed.resetTestingModule();
    const none = await render(null);
    expect(none.querySelector('button.updated')).toBeNull();
  });
});

describe('GroupHeader of a project in focus (issue #130)', () => {
  it('has the sun next to the project, since the cards under it no longer show the project', async () => {
    await TestBed.configureTestingModule({
      imports: [GroupHeader],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(GroupHeader);
    fixture.componentRef.setInput('group', {
      ...GROUP,
      tasks: [boardTask({ projectFocus: true })],
    });
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.group__focus')).not.toBeNull();
    expect(element.textContent).toContain('A fuoco oggi.');

    fixture.componentRef.setInput('group', { ...GROUP, tasks: [boardTask({})] });
    await fixture.whenStable();
    expect(element.querySelector('.group__focus')).toBeNull();
  });
});
