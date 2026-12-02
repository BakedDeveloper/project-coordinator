import {
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';

import { projectColor } from '../all-projects/all-projects.model';
import {
  TrashHasHoursError,
  TrashService,
  type TrashedStatus,
  type TrashedTask,
} from '../data/trash.service';
import { ConfirmDialog } from '../shared/confirm-dialog';
import { ProjectBadge } from '../shared/project-badge';
import { TranslatePipe, labels, locale, t } from '../i18n/i18n';

/** The column a task goes back to when restored. */
const COLUMN_LABELS: Readonly<Record<TrashedStatus, string>> = labels({
  todo: 'Da fare',
  in_progress: 'In corso',
  on_hold: 'Sospeso',
  done: 'Fatto',
  cancelled: 'Annullato',
});

/** What the confirmation is about: one task, or the whole trash. */
type Pending = { kind: 'one'; task: TrashedTask } | { kind: 'all'; ids: string[] };

/** A row of the list, with what it shows already worked out. */
interface Row extends TrashedTask {
  color: string;
  column: string;
  since: string;
}

/**
 * The Cestino page (issue #84): the tasks Simone deleted, the most recent first. Each one can
 * go back to its column, or be deleted for good; "Svuota cestino" deletes them all. Both ask
 * first. The trash is emptied only by hand.
 */
@Component({
  selector: 'app-trash-page',
  imports: [TranslatePipe, ConfirmDialog, ProjectBadge],
  templateUrl: './trash.page.html',
  styleUrl: './trash.page.css',
})
export class TrashPage implements OnInit {
  private readonly trash = inject(TrashService);
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required(ConfirmDialog);
  private readonly heading = viewChild.required<ElementRef<HTMLHeadingElement>>('heading');

  protected readonly tasks = signal<TrashedTask[] | null>(null);
  protected readonly loadFailed = signal(false);
  /** Ids being restored or deleted: their buttons wait. */
  protected readonly busy = signal<ReadonlySet<string>>(new Set());
  /** What happened last, read out by screen readers. */
  protected readonly notice = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly pending = signal<Pending | null>(null);
  protected readonly deleting = signal(false);
  protected readonly dialogError = signal<string | null>(null);
  private returnFocus: HTMLElement | null = null;

  protected readonly rows = computed<Row[]>(() =>
    (this.tasks() ?? []).map((t) => ({
      ...t,
      color: projectColor(t.projectId, t.projectColor),
      column: COLUMN_LABELS[t.status],
      since: shortDate(t.trashedAt),
    })),
  );

  protected readonly summary = computed(() => {
    const n = this.rows().length;
    return n === 0
      ? t('Il cestino è vuoto.')
      : t('{n} task. Restano qui finché non li ripristini o li elimini.', { n });
  });

  protected readonly confirmCopy = computed(() => {
    const pending = this.pending();
    if (pending?.kind === 'all') {
      const n = pending.ids.length;
      return {
        heading: t('Svuotare il cestino?'),
        text:
          n === 1
            ? t(
                'Il task nel cestino sparisce per sempre, con i suoi blocchi e le sue attese. Non si può annullare.',
              )
            : t(
                'I {n} task nel cestino spariscono per sempre, con i loro blocchi e le loro attese. Non si può annullare.',
                { n },
              ),
        confirm: t('Svuota cestino'),
      };
    }
    return {
      heading: t('Eliminare il task per sempre?'),
      text: t('«{title}» sparisce con i suoi blocchi e le sue attese. Non si può annullare.', {
        title: pending?.task.title ?? '',
      }),
      confirm: t('Elimina per sempre'),
    };
  });

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loadFailed.set(false);
    try {
      this.tasks.set(await this.trash.list());
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.loadFailed.set(true);
    }
  }

  protected async restore(task: TrashedTask): Promise<void> {
    if (this.busy().has(task.id)) {
      return;
    }
    this.setBusy(task.id, true);
    this.error.set(null);
    try {
      const restored = await this.trash.restore([task.id]);
      this.drop(restored);
      this.notice.set(
        t('«{title}» è tornato in {column}.', {
          title: task.title,
          column: COLUMN_LABELS[task.status],
        }),
      );
      this.focusHeading();
    } catch {
      this.error.set(
        t('Non sono riuscito a ripristinare «{title}». Riprova.', { title: task.title }),
      );
    } finally {
      this.setBusy(task.id, false);
    }
  }

  protected askDelete(task: TrashedTask, trigger: HTMLElement): void {
    this.ask({ kind: 'one', task }, trigger);
  }

  protected askEmpty(trigger: HTMLElement): void {
    const ids = this.rows().map((r) => r.id);
    if (ids.length > 0) {
      this.ask({ kind: 'all', ids }, trigger);
    }
  }

  protected async confirmDelete(): Promise<void> {
    const pending = this.pending();
    if (pending === null || this.deleting()) {
      return;
    }
    const ids = pending.kind === 'one' ? [pending.task.id] : pending.ids;
    this.deleting.set(true);
    this.dialogError.set(null);
    try {
      const deleted = await this.trash.deleteForever(ids);
      this.drop(deleted);
      this.notice.set(
        pending.kind === 'one'
          ? t('«{title}» è stato eliminato per sempre.', { title: pending.task.title })
          : t('Cestino svuotato.'),
      );
      // The row is gone: the focus goes to the page title, not to a removed button.
      this.returnFocus = null;
      this.dialog().close();
      this.focusHeading();
    } catch (e) {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.dialogError.set(
        e instanceof TrashHasHoursError
          ? t(
              'Nel frattempo sono state registrate ore: quel task non si può eliminare. Ripristinalo e spostalo in Annullato.',
            )
          : t('Non sono riuscito a eliminare. Riprova.'),
      );
    } finally {
      this.deleting.set(false);
    }
  }

  /** The dialog closed, by a button or Escape: back to where Simone was. */
  protected dialogClosed(): void {
    this.pending.set(null);
    this.dialogError.set(null);
    this.returnFocus?.focus();
    this.returnFocus = null;
  }

  protected isBusy(id: string): boolean {
    return this.busy().has(id);
  }

  private ask(pending: Pending, trigger: HTMLElement): void {
    this.returnFocus = trigger;
    this.dialogError.set(null);
    this.pending.set(pending);
    // After the content is drawn, so the dialog focuses its Annulla button.
    afterNextRender(() => this.dialog().open(), { injector: this.injector });
  }

  private drop(ids: readonly string[]): void {
    const gone = new Set(ids);
    this.tasks.update((tasks) => tasks?.filter((t) => !gone.has(t.id)) ?? null);
  }

  private setBusy(id: string, on: boolean): void {
    this.busy.update((b) => {
      const next = new Set(b);
      if (on) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  private focusHeading(): void {
    afterNextRender(() => this.heading().nativeElement.focus(), { injector: this.injector });
  }
}

/** «30 nov», with the year only when it is not this year. */
function shortDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  return date.toLocaleDateString(locale(), {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}
