import type { GroupCounts, RequestTask } from '../data/requests.service';
import {
  barLabel,
  doneLabel,
  groupCountLabel,
  pendingLabel,
  positionLabel,
  remainingLabel,
  replyText,
  sortTasks,
  taskNote,
} from './requests.model';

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

const task = (t: Partial<RequestTask>): RequestTask => ({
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
  ...t,
});

describe('requests model (issue #88)', () => {
  it('says how much is done and what is left, from the counts', () => {
    const c = counts({ total: 7, done: 3, ready: 1, needsAnswer: 2, blocked: 1 });
    expect(doneLabel(c)).toBe('3 di 7 fatti');
    expect(doneLabel(counts({ total: 1, done: 1 }))).toBe('1 di 1 fatto');
    expect(doneLabel(counts({}))).toBe('nessun task');
    expect(pendingLabel(c)).toBe('2 aspettano risposta · 1 bloccato');
    expect(pendingLabel(counts({ total: 4, done: 4 }))).toBe('tutto fatto');
    expect(pendingLabel(counts({ total: 2, done: 1, onHold: 1, doneWithQuestions: 1 }))).toBe(
      '1 sospeso · 1 fatto con domande aperte',
    );
    expect(pendingLabel(counts({ total: 2, done: 1, ready: 1 }))).toBeNull();
  });

  it('reads the bar aloud, group by group', () => {
    expect(barLabel(counts({ total: 5, done: 3, needsAnswer: 1, onHold: 1 }))).toBe(
      '3 fatti, 1 aspetta una risposta, 1 sospeso',
    );
    expect(barLabel(counts({}))).toBe('Nessun task');
  });

  it('writes the line under a task, and puts the tasks in the order of the groups', () => {
    expect(taskNote(task({ group: 'done', closeSolution: 'Rilasciato' }))).toBe('Rilasciato');
    expect(
      taskNote(task({ group: 'done', closeSolution: 'x', closeOpenQuestions: '\nFuso orario?\n' })),
    ).toBe('Domanda aperta: Fuso orario?');
    expect(taskNote(task({ nextAction: 'scegliere' }))).toBe('Prossima azione: scegliere');
    expect(taskNote(task({ group: 'needs_answer', waitingOn: 'Alfredo' }))).toBe('Aspetta Alfredo');
    expect(taskNote(task({ group: 'blocked' }))).toBe('Dipende da un altro task');

    const sorted = sortTasks([
      task({ id: 'b', group: 'blocked' }),
      task({ id: 'r', group: 'ready' }),
      task({ id: 'd', group: 'done' }),
    ]);
    expect(sorted.map((t) => t.id)).toEqual(['d', 'r', 'b']);
  });

  it('numbers the tasks of a request, and sorts them by number', () => {
    expect(positionLabel(4, 7)).toBe('4/7');
    expect(positionLabel(null, 7)).toBeNull();
    expect(positionLabel(4, null)).toBeNull();
    const sorted = sortTasks([
      task({ id: 'none', group: 'done' }),
      task({ id: 'two', position: 2, group: 'blocked' }),
      task({ id: 'one', position: 1, group: 'ready' }),
    ]);
    expect(sorted.map((t) => t.id)).toEqual(['one', 'two', 'none']);
  });

  it('says what is left of a section, and names a group with its count', () => {
    expect(remainingLabel(counts({ total: 5, done: 1, ready: 2, needsAnswer: 1, onHold: 1 }))).toBe(
      '2 si possono fare · 1 aspetta una risposta · 1 sospeso',
    );
    expect(remainingLabel(counts({ total: 2, done: 2 }))).toBe('tutto fatto');
    expect(remainingLabel(counts({}))).toBe('nessun task');
    expect(groupCountLabel('done', 16)).toBe('16 fatti');
    expect(groupCountLabel('ready', 1)).toBe('1 si può fare');
  });

  it('prepares the reply: done, in progress, open questions', () => {
    const text = replyText('Mail di Alfredo', [
      task({ title: 'CSV', group: 'done', closeOpenQuestions: 'Fuso orario?' }),
      task({ title: 'Excel', group: 'ready' }),
      task({ title: 'Limite', group: 'needs_answer' }),
    ]);
    expect(text).toBe(
      [
        'Mail di Alfredo',
        '',
        'Fatto:',
        '- CSV',
        '',
        'In lavorazione:',
        '- Excel',
        '',
        'Domande aperte:',
        '- Limite',
        '- CSV: Fuso orario?',
      ].join('\n'),
    );
  });
});
