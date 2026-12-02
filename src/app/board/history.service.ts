import { Injectable, computed, inject, signal } from '@angular/core';

import { TaskService, type TaskPatch } from '../data/task.service';
import { TrashService } from '../data/trash.service';
import {
  HISTORY_LIMIT,
  changedMessage,
  describeStep,
  redoneMessage,
  undoneMessage,
  withItems,
  type Step,
  type StepItem,
} from './history.model';
import { t } from '../i18n/i18n';

/** A step with the last change (`updated_at`) of each of its tasks after it ran. */
interface Entry {
  step: Step;
  versions: ReadonlyMap<string, string>;
}

/** What the notice says after an undo or a redo. */
export interface HistoryNotice {
  text: string;
  /** The tasks left alone because they changed; null when none. */
  changed: string | null;
  /** The button of the notice: "Ripeti" after an undo, "Annulla" after a redo. */
  action: 'undo' | 'redo' | null;
}

/** How long the cards that came back keep their dashed border. */
const TOUCHED_MS = 4000;

/**
 * Undo and redo of the operations on the boards (issue #85): moves, orders by hand and the
 * trash. The history lives while the page is open, for every board, up to 50 steps. A task
 * changed after the operation (by a project account, say) is left alone, and the notice says
 * so: undo compares its `updated_at` with the one the operation left.
 */
@Injectable({ providedIn: 'root' })
export class HistoryService {
  private readonly tasks = inject(TaskService);
  private readonly trash = inject(TrashService);

  private readonly undoStack = signal<readonly Entry[]>([]);
  private readonly redoStack = signal<readonly Entry[]>([]);

  /** What "Annulla" would undo, e.g. "sposta 2 task in In corso"; null when nothing. */
  readonly undoLabel = computed(() => label(this.undoStack()));
  /** What "Ripeti" would redo; null when nothing. */
  readonly redoLabel = computed(() => label(this.redoStack()));
  /** An undo or a redo is running. */
  readonly busy = signal(false);
  readonly notice = signal<HistoryNotice | null>(null);
  /** The tasks the last undo or redo changed: their cards show it for a moment. */
  readonly touched = signal<ReadonlySet<string>>(new Set());
  /** Goes up after each undo or redo: the boards load again. */
  readonly revision = signal(0);

  private touchedTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Adds an operation that just succeeded. The redo steps go. If the last change of its tasks
   * cannot be read, the step is not kept: undoing it could overwrite someone else's change.
   */
  async record(step: Step): Promise<void> {
    if (step.items.length === 0) {
      return;
    }
    let versions: Map<string, string>;
    try {
      versions = await this.tasks.versions(step.items.map((i) => i.id));
    } catch {
      return;
    }
    this.undoStack.update((s) => [...s, { step, versions }].slice(-HISTORY_LIMIT));
    this.redoStack.set([]);
    this.notice.set(null);
  }

  undo(): Promise<void> {
    return this.run('undo');
  }

  redo(): Promise<void> {
    return this.run('redo');
  }

  /** Closes the notice. */
  dismiss(): void {
    this.notice.set(null);
  }

  private async run(direction: 'undo' | 'redo'): Promise<void> {
    const from = direction === 'undo' ? this.undoStack : this.redoStack;
    const to = direction === 'undo' ? this.redoStack : this.undoStack;
    const entry = from().at(-1);
    if (!entry || this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      const done = await this.apply(entry, direction);
      const step = withItems(entry.step, done);
      // By identity: an operation may have been added while this one ran.
      from.update((s) => s.filter((e) => e !== entry));
      const changed = changedMessage(
        entry.step.items.filter((i) => !done.has(i.id)).map((i) => i.title),
      );
      if (step.items.length > 0) {
        // The versions after this write: only tasks still untouched can go back again.
        const versions = await this.tasks.versions([...done]).catch(() => null);
        if (versions !== null) {
          to.update((s) => [...s, { step, versions }].slice(-HISTORY_LIMIT));
        }
        this.notice.set({
          text: direction === 'undo' ? undoneMessage(step) : redoneMessage(step),
          changed,
          action: versions === null ? null : direction === 'undo' ? 'redo' : 'undo',
        });
        this.touch(done);
        this.revision.update((r) => r + 1);
      } else {
        this.notice.set({
          text: direction === 'undo' ? t('Niente da annullare.') : t('Niente da ripetere.'),
          changed,
          action: null,
        });
      }
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.notice.set({
        text:
          direction === 'undo'
            ? 'Non sono riuscito ad annullare. Riprova.'
            : 'Non sono riuscito a ripetere. Riprova.',
        changed: null,
        action: null,
      });
      // Some writes may have gone through: the boards show what is there now.
      this.revision.update((r) => r + 1);
    } finally {
      this.busy.set(false);
    }
  }

  /** Writes the step back (undo) or again (redo); returns the ids it changed. */
  private async apply(entry: Entry, direction: 'undo' | 'redo'): Promise<Set<string>> {
    const { step, versions } = entry;
    const now = await this.tasks.versions(step.items.map((i) => i.id));
    const unchanged = (id: string): boolean => {
      const version = versions.get(id);
      return version !== undefined && now.get(id) === version;
    };
    const pick = <T>(item: StepItem<T>): T => (direction === 'undo' ? item.before : item.after);
    let patches: [string, TaskPatch][];
    switch (step.kind) {
      case 'trash': {
        const ids = step.items.map((i) => i.id).filter(unchanged);
        if (ids.length === 0) {
          return new Set();
        }
        return new Set(
          direction === 'undo' ? await this.trash.restore(ids) : await this.trash.trash(ids),
        );
      }
      case 'status':
        patches = step.items.filter((i) => unchanged(i.id)).map((i) => [i.id, { status: pick(i) }]);
        break;
      case 'order':
        patches = step.items
          .filter((i) => unchanged(i.id))
          .map((i) => [i.id, { manualRank: pick(i) }]);
        break;
    }
    const results = await Promise.all(
      patches.map(([id, patch]) => this.tasks.patchIfUnchanged(id, patch, versions.get(id)!)),
    );
    return new Set(patches.filter((_, index) => results[index]).map(([id]) => id));
  }

  private touch(ids: ReadonlySet<string>): void {
    clearTimeout(this.touchedTimer);
    this.touched.set(ids);
    this.touchedTimer = setTimeout(() => this.touched.set(new Set()), TOUCHED_MS);
  }
}

function label(stack: readonly Entry[]): string | null {
  const top = stack.at(-1);
  return top ? describeStep(top.step) : null;
}
