import type { BoardTask } from '../data/board.service';
import { columnOf, moveInColumn, moveTargets, type TargetColumn } from './board.model';
import { t } from '../i18n/i18n';

/**
 * The selection of several cards on a board (issue #82): which tasks, and the last one
 * clicked, from which Shift+click selects a range.
 */
export interface Selection {
  ids: ReadonlySet<string>;
  /** The last card clicked without Shift; null when there is none. */
  anchor: string | null;
}

export const EMPTY_SELECTION: Selection = { ids: new Set(), anchor: null };

/** Selects the task, or takes it out of the selection; it becomes the anchor. */
export function toggle(selection: Selection, id: string): Selection {
  const ids = new Set(selection.ids);
  if (!ids.delete(id)) {
    ids.add(id);
  }
  return { ids, anchor: id };
}

/**
 * Shift+click: selects every task from the anchor to this one, in the order on screen
 * (`order`, the cards of one column). Without an anchor in the same list, it just toggles.
 */
export function selectRange(selection: Selection, id: string, order: readonly string[]): Selection {
  const from = selection.anchor === null ? -1 : order.indexOf(selection.anchor);
  const to = order.indexOf(id);
  if (from === -1 || to === -1) {
    return toggle(selection, id);
  }
  const ids = new Set(selection.ids);
  for (const each of order.slice(Math.min(from, to), Math.max(from, to) + 1)) {
    ids.add(each);
  }
  return { ids, anchor: selection.anchor };
}

/** Adds every task of a column to the selection. */
export function selectAll(selection: Selection, order: readonly string[]): Selection {
  return { ids: new Set([...selection.ids, ...order]), anchor: selection.anchor };
}

/** Keeps only the tasks still on the board: the others were moved away or deleted. */
export function keepOnly(selection: Selection, present: ReadonlySet<string>): Selection {
  const ids = new Set([...selection.ids].filter((id) => present.has(id)));
  if (ids.size === selection.ids.size) {
    return selection;
  }
  return {
    ids,
    anchor: selection.anchor !== null && present.has(selection.anchor) ? selection.anchor : null,
  };
}

/** What a move of several tasks to one column does. */
export interface MovePlan {
  /** The tasks that change column. */
  move: BoardTask[];
  /** GitHub tasks: GitHub decides their status (CLAUDE.md, rule 8). */
  github: number;
  /** Blocked tasks: from Bloccato they go only to Fatto or Annullato. */
  blocked: number;
}

/** Splits the selected tasks: those that can go to `to`, and those that stay, and why. */
export function planMove(tasks: readonly BoardTask[], to: TargetColumn): MovePlan {
  const plan: MovePlan = { move: [], github: 0, blocked: 0 };
  for (const task of tasks) {
    if (columnOf(task) === to) {
      continue; // already there
    }
    if (moveTargets(task).includes(to)) {
      plan.move.push(task);
    } else if (task.fromGithub) {
      plan.github++;
    } else {
      plan.blocked++;
    }
  }
  return plan;
}

/** «2 task di GitHub restano dove sono: il loro stato lo decide GitHub.», or null. */
export function skippedMessage(plan: MovePlan): string | null {
  const parts: string[] = [];
  if (plan.github > 0) {
    parts.push(
      plan.github === 1
        ? t('1 task di GitHub resta dov’è: il suo stato lo decide GitHub.')
        : t('{n} task di GitHub restano dove sono: il loro stato lo decide GitHub.', {
            n: plan.github,
          }),
    );
  }
  if (plan.blocked > 0) {
    parts.push(
      plan.blocked === 1
        ? t('1 task bloccato resta in Bloccato: da lì va solo in Fatto o Annullato.')
        : t('{n} task bloccati restano in Bloccato: da lì vanno solo in Fatto o Annullato.', {
            n: plan.blocked,
          }),
    );
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

/**
 * The ids of a column after dragging one selected card from `from` to `to`: the other selected
 * cards of the column join it there, all in the order they had before.
 */
export function moveGroupInColumn(
  ids: readonly string[],
  selected: ReadonlySet<string>,
  from: number,
  to: number,
): string[] {
  const dragged = ids[from];
  const group = ids.filter((id) => id === dragged || selected.has(id));
  const rest = moveInColumn(ids, from, to).filter((id) => id === dragged || !selected.has(id));
  rest.splice(rest.indexOf(dragged), 1, ...group);
  return rest;
}

/** The ids of a column with the selected ones at the top or at the bottom, in their order. */
export function moveGroupToEdge(
  ids: readonly string[],
  selected: ReadonlySet<string>,
  edge: 'top' | 'bottom',
): string[] {
  const group = ids.filter((id) => selected.has(id));
  const rest = ids.filter((id) => !selected.has(id));
  return edge === 'top' ? [...group, ...rest] : [...rest, ...group];
}

/** What stays out of a trash of several tasks, and why; null when nothing does. */
export function trashLeftOutMessage(github: number, hours: number): string | null {
  const parts: string[] = [];
  if (github > 0) {
    parts.push(
      github === 1
        ? t('1 task di GitHub resta: il suo stato lo decide GitHub.')
        : t('{n} task di GitHub restano: il loro stato lo decide GitHub.', { n: github }),
    );
  }
  if (hours > 0) {
    parts.push(
      hours === 1
        ? t('1 task con ore registrate resta: le ore devono restare.')
        : t('{n} task con ore registrate restano: le ore devono restare.', { n: hours }),
    );
  }
  return parts.length > 0 ? parts.join(' ') : null;
}
