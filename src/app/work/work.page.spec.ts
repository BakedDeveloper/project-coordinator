import { Location } from '@angular/common';
import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { BoardPage } from '../board/board.page';
import { CalendarPage } from '../calendar/calendar.page';
import { TasksPage } from '../tasks/tasks.page';
import { WorkPage } from './work.page';

@Component({ selector: 'app-board-page', template: 'board' })
class FakeBoard {
  readonly embedded = input(false);
}
@Component({ selector: 'app-tasks-page', template: 'elenco' })
class FakeTasks {
  readonly embedded = input(false);
}
@Component({ selector: 'app-calendar-page', template: 'calendario' })
class FakeCalendar {
  readonly embedded = input(false);
}

async function setup(params: Record<string, string> = {}) {
  TestBed.configureTestingModule({ imports: [WorkPage], providers: [provideRouter([])] });
  TestBed.overrideComponent(WorkPage, {
    remove: { imports: [BoardPage, TasksPage, CalendarPage] },
    add: { imports: [FakeBoard, FakeTasks, FakeCalendar] },
  });
  await TestBed.compileComponents();
  await TestBed.inject(Router).navigate([], { queryParams: params });
  const fixture = TestBed.createComponent(WorkPage);
  const element = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  await settle();
  const pressed = () =>
    [...element.querySelectorAll('.modes button')]
      .filter((b) => b.getAttribute('aria-pressed') === 'true')
      .map((b) => b.textContent?.trim());
  return { element, settle, pressed };
}

describe('WorkPage (issue #134)', () => {
  it('opens on the board, the page inside it without its own title', async () => {
    const { element, pressed } = await setup();
    expect(element.querySelector('h1')?.textContent).toBe('Lavoro');
    expect(pressed()).toEqual(['Board']);
    expect(element.querySelector('app-board-page')?.textContent).toBe('board');
  });

  it('changes mode in the address, keeping the request filter', async () => {
    const { element, settle, pressed } = await setup({ 'filtro-richiesta': 'x' });
    const mode = (label: string) =>
      [...element.querySelectorAll<HTMLButtonElement>('.modes button')]
        .find((b) => b.textContent?.trim() === label)!
        .click();

    mode('Elenco');
    await settle();
    const path = TestBed.inject(Location).path();
    expect(path).toContain('modo=elenco');
    expect(path).toContain('filtro-richiesta=x');
    expect(pressed()).toEqual(['Elenco']);
    expect(element.querySelector('app-tasks-page')).not.toBeNull();

    mode('Calendario');
    await settle();
    expect(element.querySelector('app-calendar-page')).not.toBeNull();

    mode('Board');
    await settle();
    expect(TestBed.inject(Location).path()).not.toContain('modo=');
  });

  it('starts from the mode in the address', async () => {
    const { pressed } = await setup({ modo: 'calendario' });
    expect(pressed()).toEqual(['Calendario']);
  });
});
