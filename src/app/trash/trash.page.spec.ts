import { TestBed } from '@angular/core/testing';

import { BadgeService } from '../data/badge.service';
import { TrashHasHoursError, TrashService, type TrashedTask } from '../data/trash.service';
import { TrashPage } from './trash.page';

const YEAR = new Date().getFullYear();

const TASKS: TrashedTask[] = [
  {
    id: 't1',
    title: 'Logo vecchio',
    status: 'todo',
    projectId: 'p1',
    projectName: 'Sito personale',
    projectColor: '#C2410C',
    trashedAt: `${YEAR}-11-30T10:00:00Z`,
  },
  {
    id: 't2',
    title: 'Riunione di avvio duplicata',
    status: 'done',
    projectId: 'p2',
    projectName: 'Reply · Fleet',
    projectColor: null,
    trashedAt: `${YEAR}-11-25T10:00:00Z`,
  },
];

interface Fakes {
  list?: () => Promise<TrashedTask[]>;
  restore?: (ids: readonly string[]) => Promise<string[]>;
  deleteForever?: (ids: readonly string[]) => Promise<string[]>;
}

async function render(fakes: Fakes = {}) {
  const trash = {
    list: vi.fn(fakes.list ?? (() => Promise.resolve(TASKS.map((t) => ({ ...t }))))),
    restore: vi.fn(fakes.restore ?? ((ids: readonly string[]) => Promise.resolve([...ids]))),
    deleteForever: vi.fn(
      fakes.deleteForever ?? ((ids: readonly string[]) => Promise.resolve([...ids])),
    ),
  };
  await TestBed.configureTestingModule({
    imports: [TrashPage],
    providers: [
      { provide: TrashService, useValue: trash },
      { provide: BadgeService, useValue: { badges: () => Promise.resolve(new Map()) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(TrashPage);
  const element = fixture.nativeElement as HTMLElement;
  document.body.appendChild(element);
  await fixture.whenStable();
  return { fixture, element, trash };
}

function button(root: Element, text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find((b) =>
    (b.textContent ?? '').trim().startsWith(text),
  );
  if (!found) {
    throw new Error(`No button "${text}"`);
  }
  return found;
}

const rows = (element: HTMLElement) =>
  [...element.querySelectorAll('.row__title')].map((e) => e.textContent?.trim());

const dialogOf = (element: HTMLElement) =>
  element.querySelector<HTMLElement>('app-confirm-dialog dialog')!;

describe('TrashPage', () => {
  afterEach(() => document.body.querySelectorAll('app-trash-page').forEach((e) => e.remove()));

  it('lists the trashed tasks with the column they came from and the day', async () => {
    const { element } = await render();

    expect(element.querySelector('h1')?.textContent).toContain('Cestino');
    expect(element.textContent).toContain('2 task. Restano qui finché non li ripristini');
    expect(rows(element)).toEqual(['Logo vecchio', 'Riunione di avvio duplicata']);
    const meta = [...element.querySelectorAll('.row__meta')].map((e) => e.textContent?.trim());
    expect(meta).toEqual([
      'era in Da fare · nel cestino dal 30 nov',
      'era in Fatto · nel cestino dal 25 nov',
    ]);
  });

  it('says when the trash is empty, without Svuota cestino', async () => {
    const { element } = await render({ list: () => Promise.resolve([]) });

    expect(element.textContent).toContain('Il cestino è vuoto.');
    expect(element.querySelector('.list')).toBeNull();
    expect(() => button(element, 'Svuota cestino')).toThrow();
  });

  it('says when the trash cannot be read, and tries again', async () => {
    const list = vi
      .fn<() => Promise<TrashedTask[]>>()
      .mockRejectedValueOnce(new Error('secret detail'))
      .mockResolvedValueOnce([]);
    const { fixture, element } = await render({ list });

    const alert = element.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain('Non sono riuscito a leggere il cestino.');
    expect(alert.textContent).not.toContain('secret detail');

    button(element, 'Riprova').click();
    await fixture.whenStable();
    expect(element.textContent).toContain('Il cestino è vuoto.');
  });

  it('restores a task straight away and says where it went', async () => {
    const { fixture, element, trash } = await render();

    const row = element.querySelectorAll('.row')[1];
    button(row, 'Ripristina').click();
    await fixture.whenStable();

    expect(trash.restore).toHaveBeenCalledWith(['t2']);
    expect(rows(element)).toEqual(['Logo vecchio']);
    expect(element.querySelector('[role="status"]')?.textContent).toContain(
      '«Riunione di avvio duplicata» è tornato in Fatto.',
    );
  });

  it('deletes a task for good only after a red confirmation', async () => {
    const { fixture, element, trash } = await render();

    button(element.querySelectorAll('.row')[0], 'Elimina per sempre').click();
    await fixture.whenStable();
    const dialog = dialogOf(element);
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.textContent).toContain('Eliminare il task per sempre?');
    expect(dialog.textContent).toContain('«Logo vecchio» sparisce');
    expect(trash.deleteForever).not.toHaveBeenCalled();

    button(dialog, 'Elimina per sempre').click();
    await fixture.whenStable();

    expect(trash.deleteForever).toHaveBeenCalledWith(['t1']);
    expect(rows(element)).toEqual(['Riunione di avvio duplicata']);
    expect(dialog.hasAttribute('open')).toBe(false);
  });

  it('keeps the task when Annulla is pressed, and gives the focus back', async () => {
    const { fixture, element, trash } = await render();

    const trigger = button(element.querySelectorAll('.row')[0], 'Elimina per sempre');
    trigger.click();
    await fixture.whenStable();
    button(dialogOf(element), 'Annulla').click();
    await fixture.whenStable();

    expect(trash.deleteForever).not.toHaveBeenCalled();
    expect(rows(element)).toHaveLength(2);
    expect(document.activeElement).toBe(trigger);
  });

  it('empties the trash after a confirmation that counts the tasks', async () => {
    const { fixture, element, trash } = await render();

    button(element, 'Svuota cestino').click();
    await fixture.whenStable();
    const dialog = dialogOf(element);
    expect(dialog.textContent).toContain('Svuotare il cestino?');
    expect(dialog.textContent).toContain('I 2 task nel cestino spariscono per sempre');

    button(dialog, 'Svuota cestino').click();
    await fixture.whenStable();

    expect(trash.deleteForever).toHaveBeenCalledWith(['t1', 't2']);
    expect(element.textContent).toContain('Il cestino è vuoto.');
  });

  it('explains when a task got hours while in the trash, and keeps it', async () => {
    const { fixture, element } = await render({
      deleteForever: () => Promise.reject(new TrashHasHoursError()),
    });

    button(element.querySelectorAll('.row')[0], 'Elimina per sempre').click();
    await fixture.whenStable();
    const dialog = dialogOf(element);
    button(dialog, 'Elimina per sempre').click();
    await fixture.whenStable();

    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain(
      'sono state registrate ore',
    );
    expect(rows(element)).toHaveLength(2);
  });
});
