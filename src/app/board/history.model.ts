import type { MovableStatus } from '../data/task.service';
import { BOARD_COLUMNS } from './board.model';

/** How many steps undo keeps (issue #85). */
export const HISTORY_LIMIT = 50;

/** One task of a step, with its value before and after the operation. */
export interface StepItem<T> {
  id: string;
  title: string;
  before: T;
  after: T;
}

/**
 * One operation on the boards that can be undone: a move between columns, an order by hand
 * (also "ordine automatico") or the trash. An operation on several tasks is one step.
 */
export type Step =
  | { kind: 'status'; items: StepItem<MovableStatus>[] }
  | { kind: 'order'; column: string; items: StepItem<number | null>[] }
  | { kind: 'trash'; items: StepItem<null>[] };

/** A step with only some of its tasks, the same kind. */
export function withItems(step: Step, ids: ReadonlySet<string>): Step {
  switch (step.kind) {
    case 'status':
      return { ...step, items: step.items.filter((i) => ids.has(i.id)) };
    case 'order':
      return { ...step, items: step.items.filter((i) => ids.has(i.id)) };
    case 'trash':
      return { ...step, items: step.items.filter((i) => ids.has(i.id)) };
  }
}

export function statusLabel(status: MovableStatus): string {
  return BOARD_COLUMNS.find((c) => c.key === status)?.label ?? status;
}

function tasks(items: readonly { title: string }[]): string {
  return items.length === 1 ? `«${items[0].title}»` : `${items.length} task`;
}

/** The one value all the items share, or undefined. */
function shared<T>(values: readonly T[]): T | undefined {
  return values.every((v) => v === values[0]) ? values[0] : undefined;
}

/** What the step did, for the buttons: "sposta 2 task in In corso". */
export function describeStep(step: Step): string {
  switch (step.kind) {
    case 'status': {
      const to = shared(step.items.map((i) => i.after));
      return to === undefined
        ? `sposta ${tasks(step.items)}`
        : `sposta ${tasks(step.items)} in ${statusLabel(to)}`;
    }
    case 'order':
      return `riordina ${step.column}`;
    case 'trash':
      return `metti ${tasks(step.items)} nel cestino`;
  }
}

/** What an undo did, for the notice. */
export function undoneMessage(step: Step): string {
  const one = step.items.length === 1;
  const back = one ? 'è tornato' : 'tornati';
  switch (step.kind) {
    case 'status': {
      const from = shared(step.items.map((i) => i.before));
      return from === undefined
        ? `Annullato. ${tasks(step.items)} ${back} dov'erano.`
        : `Annullato. ${tasks(step.items)} ${back} in ${statusLabel(from)}.`;
    }
    case 'order':
      return `Annullato. Torna l'ordine di prima in ${step.column}.`;
    case 'trash':
      return `Annullato. ${tasks(step.items)} ${back} dal cestino.`;
  }
}

/** What a redo did, for the notice. */
export function redoneMessage(step: Step): string {
  const what = describeStep(step);
  return `Ripetuto: ${what}.`;
}

/** The tasks left alone because they changed after the operation. */
export function changedMessage(titles: readonly string[]): string | null {
  if (titles.length === 0) {
    return null;
  }
  return titles.length === 1
    ? `«${titles[0]}» è cambiato nel frattempo: resta com'è.`
    : `${titles.length} task sono cambiati nel frattempo: restano come sono.`;
}

/** True when the key press is Ctrl+Z (Cmd on a Mac), Ctrl+Shift+Z or Ctrl+Y; else null. */
export function shortcut(event: KeyboardEvent): 'undo' | 'redo' | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) {
    return null;
  }
  const key = event.key.toLowerCase();
  if (key === 'z') {
    return event.shiftKey ? 'redo' : 'undo';
  }
  return key === 'y' && !event.shiftKey ? 'redo' : null;
}

/** Typing in a field: Ctrl+Z belongs to the field. */
export function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !==
      null
  );
}
