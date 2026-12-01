import { TestBed } from '@angular/core/testing';

import { boardTask } from '../../testing/board-task.fixture';
import type { BoardTask } from '../data/board.service';
import { TaskDetailService, type TaskDetail } from '../data/task-detail.service';
import { TaskService } from '../data/task.service';
import { TaskDetailDialog } from './task-detail-dialog';

const DETAIL: TaskDetail = {
  id: 't1',
  title: 'Preparare la demo',
  status: 'todo',
  projectId: 'p1',
  projectName: 'Reply - Fleet',
  fromGithub: false,
  nextAction: 'Chiedere i dati',
  description: null,
  impact: 'medium',
  dueDate: null,
  effectiveDueDate: null,
  checkpointName: null,
  blockedBy: ['Avere il contratto'],
  blocks: [],
  waiting: [
    { person: 'Marco', description: 'I numeri', kind: 'material', asked: false, askBy: null },
  ],
  hours: 2,
  source: {
    channel: 'teams',
    person: 'Alfredo',
    date: '2026-11-12',
    note: 'nella call del 12',
  },
  closeNotes: { request: null, solution: null, openQuestions: null },
  requestId: null,
  sourceQuote: null,
};

async function render(
  task: BoardTask,
  detail: TaskDetail = DETAIL,
  update = vi.fn(() => Promise.resolve()),
) {
  await TestBed.configureTestingModule({
    imports: [TaskDetailDialog],
    providers: [
      {
        provide: TaskDetailService,
        useValue: {
          load: () => Promise.resolve(detail),
          sourcePeople: () => Promise.resolve(['Alfredo', 'Andrea']),
        },
      },
      { provide: TaskService, useValue: { update } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(TaskDetailDialog);
  fixture.componentRef.setInput('task', task);
  const saved = vi.fn();
  fixture.componentInstance.saved.subscribe(saved);
  await fixture.whenStable();
  fixture.componentInstance.open();
  // The details arrive asynchronously.
  await fixture.whenStable();
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const field = (label: string) =>
    [...element.querySelectorAll('label.field')]
      .find((l) => l.querySelector('.field__label')?.textContent === label)!
      .querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
        'input, textarea, select',
      )!;
  const type = (label: string, value: string) => {
    const f = field(label);
    f.value = value;
    f.dispatchEvent(new Event(f instanceof HTMLSelectElement ? 'change' : 'input'));
  };
  const save = async () => {
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  return { fixture, element, update, saved, field, type, save };
}

describe('TaskDetailDialog', () => {
  describe('source of the request (issue #67)', () => {
    it('shows the source on one line, with the note', async () => {
      const { element } = await render(boardTask({ id: 't1' }));

      const summary = element.querySelector('.source__summary')!;
      expect(summary.querySelector('.source__main')?.textContent?.trim()).toBe(
        'Alfredo via Teams · 12 nov',
      );
      expect(summary.querySelector('.source__note')?.textContent).toBe('nella call del 12');
      expect(summary.querySelector('button')?.textContent?.trim()).toBe('Modifica');
      expect(element.querySelector('app-source-fields')).toBeNull();
    });

    it('offers to add one when there is none', async () => {
      const { element } = await render(boardTask({ id: 't1' }), {
        ...DETAIL,
        source: { channel: null, person: null, date: null, note: null },
      });

      expect(element.querySelector('.source__main')?.textContent?.trim()).toBe(
        'Nessuna fonte indicata',
      );
      expect(element.querySelector('.source__edit')?.textContent?.trim()).toBe('Aggiungi la fonte');
    });

    it('edits the source with Modifica and saves its four fields together', async () => {
      const { fixture, element, update, type, save } = await render(boardTask({ id: 't1' }));

      element.querySelector<HTMLButtonElement>('.source__edit')!.click();
      await fixture.whenStable();
      const channels = [...element.querySelectorAll<HTMLButtonElement>('.channel')];
      expect(channels.map((c) => c.textContent?.trim())).toEqual([
        'Email',
        'Teams',
        'Chiamata',
        'Riunione',
        'Di persona',
        'Altro',
      ]);
      expect(channels[1].getAttribute('aria-pressed')).toBe('true');
      // The names already used are suggested.
      expect(
        [...element.querySelectorAll('datalist option')].map((o) => o.getAttribute('value')),
      ).toEqual(['Alfredo', 'Andrea']);

      channels[0].click();
      type("Chi l'ha chiesto", 'Cliente Reply');
      type('Quando', '2026-04-11');
      type('Nota', '');
      await save();

      expect(update).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({
          source: { channel: 'email', person: 'Cliente Reply', date: '2026-04-11', note: null },
        }),
        false,
      );
    });

    it('clears the channel when the chosen one is clicked again', async () => {
      const { fixture, element, update, save } = await render(boardTask({ id: 't1' }));

      element.querySelector<HTMLButtonElement>('.source__edit')!.click();
      await fixture.whenStable();
      element.querySelectorAll<HTMLButtonElement>('.channel')[1].click();
      await fixture.whenStable();
      expect(element.querySelectorAll('.channel[aria-pressed="true"]').length).toBe(0);
      await save();

      expect(update).toHaveBeenCalledWith(
        't1',
        expect.objectContaining({ source: expect.objectContaining({ channel: null }) }),
        false,
      );
    });
  });

  it('shows every detail, with waiting items, blocks and hours', async () => {
    const { element, field } = await render(boardTask({ id: 't1' }));

    expect(field('Titolo').value).toBe('Preparare la demo');
    expect(field('Prossima azione').value).toBe('Chiedere i dati');
    const facts = [...element.querySelectorAll('.detail__facts dt')].map(
      (dt) => `${dt.textContent?.trim()}: ${dt.nextElementSibling?.textContent?.trim()}`,
    );
    expect(facts).toEqual([
      'Stato: Da fare',
      'Aspetta il task: Avere il contratto',
      'Domanda da fare a Marco: I numeri',
      'Ore registrate: 2',
    ]);
  });

  it('saves the edited fields and tells the board', async () => {
    const { update, saved, type, save } = await render(boardTask({ id: 't1' }));

    type('Titolo', 'Demo pronta');
    type('Descrizione', 'Con i dati veri');
    type('Scadenza', '2026-12-04');
    type('Importanza', 'high');
    await save();

    expect(update).toHaveBeenCalledWith(
      't1',
      {
        title: 'Demo pronta',
        nextAction: 'Chiedere i dati',
        description: 'Con i dati veri',
        dueDate: '2026-12-04',
        impact: 'high',
      },
      false,
    );
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('shows the source as one line, and writes it only when it changes (issue #67)', async () => {
    const { fixture, element, update, save, type } = await render(boardTask({ id: 't1' }));

    const summary = element.querySelector('.source__summary')!;
    expect(summary.querySelector('.source__main')?.textContent?.trim()).toBe(
      'Alfredo via Teams · 12 nov',
    );
    expect(summary.querySelector('.source__note')?.textContent).toBe('nella call del 12');

    // Unchanged: the source is not sent.
    await save();
    expect(update).toHaveBeenLastCalledWith(
      't1',
      expect.not.objectContaining({ source: expect.anything() }),
      false,
    );

    const edit = [...summary.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Modifica'),
    )!;
    edit.click();
    await fixture.whenStable();
    // Names already used are suggested.
    const options = [...element.querySelectorAll('#detail-source-people option')].map((o) =>
      o.getAttribute('value'),
    );
    expect(options).toEqual(['Alfredo', 'Andrea']);
    const email = [...element.querySelectorAll<HTMLButtonElement>('.channel')].find((b) =>
      b.textContent?.includes('Email'),
    )!;
    email.click();
    type("Chi l'ha chiesto", 'Andrea');
    type('Quando', '2026-04-11');
    await save();

    expect(update).toHaveBeenLastCalledWith(
      't1',
      expect.objectContaining({
        source: {
          channel: 'email',
          person: 'Andrea',
          date: '2026-04-11',
          note: 'nella call del 12',
        },
      }),
      false,
    );
  });

  it('offers to add a source when there is none, and clears a channel picked twice', async () => {
    const { fixture, element, update, save } = await render(boardTask({ id: 't1' }), {
      ...DETAIL,
      source: { channel: null, person: null, date: null, note: null },
    });

    const add = element.querySelector<HTMLButtonElement>('.source__edit')!;
    expect(add.textContent?.trim()).toBe('Aggiungi la fonte');
    expect(element.querySelector('.source__main')?.textContent).toBe('Nessuna fonte indicata');
    add.click();
    await fixture.whenStable();

    const call = [...element.querySelectorAll<HTMLButtonElement>('.channel')].find((b) =>
      b.textContent?.includes('Chiamata'),
    )!;
    call.click();
    await fixture.whenStable();
    expect(call.getAttribute('aria-pressed')).toBe('true');
    call.click();
    await fixture.whenStable();
    expect(call.getAttribute('aria-pressed')).toBe('false');
    await save();
    expect(update).toHaveBeenLastCalledWith(
      't1',
      expect.not.objectContaining({ source: expect.anything() }),
      false,
    );
  });

  it('keeps the title of a GitHub task read-only and says why', async () => {
    const { element, field, update, save } = await render(
      boardTask({ id: 't1', fromGithub: true }),
      {
        ...DETAIL,
        fromGithub: true,
      },
    );

    expect((field('Titolo') as HTMLInputElement).readOnly).toBe(true);
    expect(element.querySelector('#detail-github')?.textContent).toContain('GitHub');
    await save();
    expect(update).toHaveBeenCalledWith('t1', expect.anything(), true);
  });

  it('keeps what was typed and shows a message when saving fails', async () => {
    const { element, saved, type, save, field } = await render(
      boardTask({ id: 't1' }),
      DETAIL,
      vi.fn(() => Promise.reject(new Error('offline'))),
    );

    type('Prossima azione', 'Telefonare');
    await save();

    expect(saved).not.toHaveBeenCalled();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Non sono riuscito a salvare',
    );
    expect(field('Prossima azione').value).toBe('Telefonare');
  });
});

describe('TaskDetailDialog close notes (issue #68)', () => {
  const doneTask = boardTask({
    id: 't1',
    status: 'done',
    priorityRank: null,
    completedAt: '2026-11-27T10:00:00Z',
  });
  const NOTES = {
    request: 'Scaricare i viaggi del mese',
    solution: 'Bottone "Esporta CSV"',
    openQuestions: 'Servono gli annullati?\nVa bene il limite di 5.000 righe?',
  };

  it('shows request, solution and open questions in three boxes on a done task', async () => {
    const { element } = await render(doneTask, {
      ...DETAIL,
      status: 'done',
      closeNotes: NOTES,
    });

    const boxes = [...element.querySelectorAll('.notes__box')];
    expect(boxes.map((b) => b.querySelector('.notes__label')?.textContent?.trim())).toEqual([
      'Richiesta',
      'Soluzione',
      'Domande aperte',
    ]);
    expect(boxes[1].querySelector('.notes__text')?.textContent).toBe('Bottone "Esporta CSV"');
    expect(boxes[2].classList).toContain('notes__box--questions');
    expect([...boxes[2].querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      'Servono gli annullati?',
      'Va bene il limite di 5.000 righe?',
    ]);
    expect(element.querySelector('.notes .source__edit')?.textContent?.trim()).toBe('Modifica');
  });

  it('leaves out an empty box, and has no notes on a task not done', async () => {
    const first = await render(doneTask, {
      ...DETAIL,
      status: 'done',
      closeNotes: { request: null, solution: 'Fatto', openQuestions: null },
    });
    expect(first.element.querySelectorAll('.notes__box')).toHaveLength(1);
    TestBed.resetTestingModule();

    const open = await render(boardTask({ id: 't1' }));
    expect(open.element.querySelector('.notes')).toBeNull();
  });

  it('edits the notes with Modifica and saves the three together', async () => {
    const { fixture, element, update, type, save } = await render(doneTask, {
      ...DETAIL,
      status: 'done',
      closeNotes: { request: null, solution: null, openQuestions: null },
    });

    const add = element.querySelector<HTMLButtonElement>('.notes .source__edit')!;
    expect(add.textContent?.trim()).toBe('Aggiungi le note');
    add.click();
    await fixture.whenStable();
    type('Richiesta', 'Export CSV');
    type('Domande aperte', 'Prima?\n\nSeconda?');
    await save();

    expect(update).toHaveBeenCalledWith(
      't1',
      expect.objectContaining({
        closeNotes: { request: 'Export CSV', solution: null, openQuestions: 'Prima?\n\nSeconda?' },
      }),
      false,
    );
  });

  it('does not write the notes when they did not change', async () => {
    const { update, save } = await render(doneTask, {
      ...DETAIL,
      status: 'done',
      closeNotes: NOTES,
    });
    await save();
    expect(update).toHaveBeenCalledWith(
      't1',
      expect.not.objectContaining({ closeNotes: expect.anything() }),
      false,
    );
  });
});
