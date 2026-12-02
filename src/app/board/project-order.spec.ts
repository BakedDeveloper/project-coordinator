import { TestBed } from '@angular/core/testing';

import { ProjectPriorityService, type PriorityProject } from '../data/project-priority.service';
import { ProjectOrder } from './project-order';

const PROJECTS = (): PriorityProject[] => [
  { id: 'a', name: 'Fleet', color: '#2f5f93', position: 1, focusToday: true },
  { id: 'b', name: 'Nutrirea', color: '#0f766e', position: 2, focusToday: false },
  { id: 'c', name: 'Casa', color: null, position: null, focusToday: false },
];

async function setup(
  overrides: { setOrder?: () => Promise<void>; setFocus?: () => Promise<void> } = {},
) {
  const service = {
    list: vi.fn(() => Promise.resolve(PROJECTS())),
    setOrder: vi.fn(overrides.setOrder ?? (() => Promise.resolve())),
    setFocus: vi.fn(overrides.setFocus ?? (() => Promise.resolve())),
  };
  await TestBed.configureTestingModule({
    imports: [ProjectOrder],
    providers: [{ provide: ProjectPriorityService, useValue: service }],
  }).compileComponents();
  const fixture = TestBed.createComponent(ProjectOrder);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  document.body.appendChild(element);
  const open = async () => {
    element.querySelector<HTMLButtonElement>('button.open')!.click();
    await fixture.whenStable();
  };
  return { fixture, element, service, changed, open };
}

const text = (e: Element | null) => e?.textContent?.replace(/\s+/g, ' ').trim();
const names = (element: HTMLElement) =>
  [...element.querySelectorAll('.row')].map((r) => text(r.querySelector('.row__name')));
const button = (element: HTMLElement, label: string) =>
  element.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;

describe('ProjectOrder (issue #70)', () => {
  afterEach(() => document.body.querySelectorAll('app-project-order').forEach((e) => e.remove()));

  it('names the projects in focus today next to the button', async () => {
    const { element } = await setup();
    expect(text(element.querySelector('.focus-tag'))).toBe('Focus di oggi: Fleet');
  });

  it('opens the panel with the projects in their order; a project never ordered has no number', async () => {
    const { element, open } = await setup();
    await open();

    expect(element.querySelector('dialog')!.hasAttribute('open')).toBe(true);
    expect(names(element)).toEqual(['Fleet', 'Nutrirea', 'Casa']);
    expect([...element.querySelectorAll('.row__number')].map((e) => text(e))).toEqual([
      '1',
      '2',
      '–',
    ]);
    expect(button(element, 'Sposta su: Fleet').disabled).toBe(true);
    expect(button(element, 'Sposta giù: Casa').disabled).toBe(true);
  });

  it('moves a project with Su and saves the whole order, numbering them all', async () => {
    const { fixture, element, service, changed, open } = await setup();
    await open();

    button(element, 'Sposta su: Casa').click();
    await fixture.whenStable();

    expect(service.setOrder).toHaveBeenCalledWith(['a', 'c', 'b']);
    expect(names(element)).toEqual(['Fleet', 'Casa', 'Nutrirea']);
    expect([...element.querySelectorAll('.row__number')].map((e) => text(e))).toEqual([
      '1',
      '2',
      '3',
    ]);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('saves the order after dragging a project', async () => {
    const { fixture, element, service, open } = await setup();
    await open();
    const panel = fixture.componentInstance as unknown as {
      dropped(event: { previousIndex: number; currentIndex: number }): void;
    };

    panel.dropped({ previousIndex: 0, currentIndex: 2 });
    await fixture.whenStable();

    expect(service.setOrder).toHaveBeenCalledWith(['b', 'c', 'a']);
    expect(names(element)).toEqual(['Nutrirea', 'Casa', 'Fleet']);
  });

  it('puts the old order back when it cannot be saved', async () => {
    const { fixture, element, changed, open } = await setup({
      setOrder: () => Promise.reject(new Error('secret')),
    });
    await open();

    button(element, 'Sposta giù: Fleet').click();
    await fixture.whenStable();

    expect(names(element)).toEqual(['Fleet', 'Nutrirea', 'Casa']);
    expect(text(element.querySelector('[role="alert"]'))).toBe(
      'Non sono riuscito a salvare il nuovo ordine. Riprova.',
    );
    expect(element.textContent).not.toContain('secret');
    expect(changed).not.toHaveBeenCalled();
  });

  it('puts a project in focus for today with the sun, and says so', async () => {
    const { fixture, element, service, changed, open } = await setup();
    await open();
    const sun = button(element, 'A fuoco oggi: Nutrirea');
    expect(sun.getAttribute('aria-pressed')).toBe('false');

    sun.click();
    await fixture.whenStable();

    expect(service.setFocus).toHaveBeenCalledWith('b', true);
    expect(sun.getAttribute('aria-pressed')).toBe('true');
    expect(text(element.querySelector('.focus-tag'))).toBe('Focus di oggi: Fleet, Nutrirea');
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
