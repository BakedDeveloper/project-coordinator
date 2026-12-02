import type { GroupCounts, ProgressGroup, RequestTask } from '../data/requests.service';
import { keys, labels, plural, t } from '../i18n/i18n';

/** The groups in the order the bar and the lists show them. */
export const GROUP_ORDER: readonly ProgressGroup[] = [
  'done',
  'ready',
  'needs_answer',
  'blocked',
  'on_hold',
];

/** The name of each group, in the legend and next to a task. */
export const GROUP_LABELS: Readonly<Record<ProgressGroup, string>> = labels({
  done: 'Fatto',
  ready: 'Si può fare',
  needs_answer: 'Manca una risposta',
  blocked: 'Bloccato',
  on_hold: 'Sospeso',
});

/** How many tasks of each group, from the counts read from the database. */
export function groupCount(counts: GroupCounts, group: ProgressGroup): number {
  switch (group) {
    case 'done':
      return counts.done;
    case 'ready':
      return counts.ready;
    case 'needs_answer':
      return counts.needsAnswer;
    case 'blocked':
      return counts.blocked;
    case 'on_hold':
      return counts.onHold;
  }
}

/** "3 di 7 fatti"; "nessun task" when the request has none. */
export function doneLabel(counts: GroupCounts): string {
  if (counts.total === 0) {
    return t('nessun task');
  }
  return plural(counts.total, '{done} di 1 fatto', '{done} di {n} fatti', { done: counts.done });
}

/** What is left, briefly: "1 aspetta risposta · 1 bloccato", or "tutto fatto". */
export function pendingLabel(counts: GroupCounts): string | null {
  if (counts.total === 0) {
    return null;
  }
  const parts: string[] = [];
  if (counts.needsAnswer > 0) {
    parts.push(plural(counts.needsAnswer, '1 aspetta risposta', '{n} aspettano risposta'));
  }
  if (counts.blocked > 0) {
    parts.push(plural(counts.blocked, '1 bloccato', '{n} bloccati'));
  }
  if (counts.onHold > 0) {
    parts.push(plural(counts.onHold, '1 sospeso', '{n} sospesi'));
  }
  if (counts.doneWithQuestions > 0) {
    parts.push(
      plural(
        counts.doneWithQuestions,
        '1 fatto con domande aperte',
        '{n} fatti con domande aperte',
      ),
    );
  }
  if (parts.length === 0) {
    return counts.done === counts.total ? t('tutto fatto') : null;
  }
  return parts.join(' · ');
}

/** The bar read aloud: "3 fatti, 1 si può fare, 1 manca una risposta, 1 bloccato". */
export function barLabel(counts: GroupCounts): string {
  if (counts.total === 0) {
    return t('Nessun task');
  }
  return GROUP_ORDER.filter((g) => groupCount(counts, g) > 0)
    .map((g) => {
      const n = groupCount(counts, g);
      return plural(n, SPOKEN[g][0], SPOKEN[g][1]);
    })
    .join(', ');
}

/** Each group read aloud, singular and plural. */
const SPOKEN: Record<ProgressGroup, readonly [string, string]> = {
  done: keys('1 fatto', '{n} fatti'),
  ready: keys('1 si può fare', '{n} si possono fare'),
  needs_answer: keys('1 aspetta una risposta', '{n} aspettano una risposta'),
  blocked: keys('1 bloccato', '{n} bloccati'),
  on_hold: keys('1 sospeso', '{n} sospesi'),
};

/** The open questions of the close notes, one per line. */
export function openQuestions(task: RequestTask): string[] {
  return (task.closeOpenQuestions ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** The line under a task: what was done, what is next, who it waits for. */
export function taskNote(task: RequestTask): string | null {
  switch (task.group) {
    case 'done': {
      const questions = openQuestions(task);
      if (questions.length > 0) {
        return t('Domanda aperta: {question}', { question: questions[0] });
      }
      return task.closeSolution;
    }
    case 'ready':
      return task.nextAction ? t('Prossima azione: {action}', { action: task.nextAction }) : null;
    case 'needs_answer':
      return task.waitingOn
        ? t('Aspetta {who}', { who: task.waitingOn })
        : t('Ha una domanda da fare');
    case 'blocked':
      return t('Dipende da un altro task');
    case 'on_hold':
      return t('Sospeso');
  }
}

/**
 * The tasks by their number in the request (issue #88), those without a number last, in the
 * order of the groups.
 */
export function sortTasks(tasks: readonly RequestTask[]): RequestTask[] {
  const last = Number.MAX_SAFE_INTEGER;
  return [...tasks].sort(
    (a, b) =>
      (a.position ?? last) - (b.position ?? last) ||
      GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group),
  );
}

/** "4/7": the number of a task within its request; null when either is missing. */
export function positionLabel(position: number | null, last: number | null): string | null {
  return position === null || last === null ? null : `${position}/${last}`;
}

/**
 * "Prepara la risposta": a summary to paste in the reply — what is done, what is in progress,
 * what is still to be answered.
 */
export function replyText(title: string, tasks: readonly RequestTask[]): string {
  const done = tasks.filter((t) => t.group === 'done');
  const working = tasks.filter((t) => ['ready', 'blocked', 'on_hold'].includes(t.group));
  const questions = [
    ...tasks.filter((t) => t.group === 'needs_answer').map((t) => t.title),
    ...done.flatMap((t) => openQuestions(t).map((q) => `${t.title}: ${q}`)),
  ];
  const section = (heading: string, lines: string[]) =>
    lines.length === 0 ? [] : ['', heading, ...lines.map((line) => `- ${line}`)];
  return [
    title,
    ...section(
      'Fatto:',
      done.map((t) => t.title),
    ),
    ...section(
      'In lavorazione:',
      working.map((t) => t.title),
    ),
    ...section('Domande aperte:', questions),
  ].join('\n');
}

/**
 * What is left of a section or a project (issue #88, idea 1): "2 si possono fare · 2 aspettano
 * risposta · 1 bloccato", or "tutto fatto", from the counts read from the database.
 */
export function remainingLabel(counts: GroupCounts): string {
  if (counts.total === 0) {
    return t('nessun task');
  }
  const parts = (
    [
      ['ready', counts.ready],
      ['needs_answer', counts.needsAnswer],
      ['blocked', counts.blocked],
      ['on_hold', counts.onHold],
    ] as const
  )
    .filter(([, n]) => n > 0)
    .map(([group, n]) => plural(n, SPOKEN[group][0], SPOKEN[group][1]));
  return parts.length === 0 ? t('tutto fatto') : parts.join(' · ');
}

/** "16 fatti", "1 si può fare": a group with its count, read aloud. */
export function groupCountLabel(group: ProgressGroup, n: number): string {
  return plural(n, SPOKEN[group][0], SPOKEN[group][1]);
}
