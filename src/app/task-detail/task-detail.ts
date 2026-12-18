import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { LucideFlag, LucideLink, LucideTrash2, LucideX } from '@lucide/angular';

import { formatShortDate, projectColor, toIsoDate } from '../all-projects/all-projects.model';
import { BOARD_COLUMNS, moveTargets, type TargetColumn } from '../board/board.model';
import { HistoryService } from '../board/history.service';
import { IMPACTS } from '../board/new-task';
import { SameRequest, requestMeta } from '../board/same-request';
import { SourceFields } from '../board/source-fields';
import { NO_CLOSE_NOTES, openQuestionLines, type CloseNotes } from '../data/close-notes';
import { NO_SOURCE, type RequestSource } from '../data/request-source';
import { TaskDetailService, type TaskChange, type TaskDetail } from '../data/task-detail.service';
import { TaskService, type TaskEdit, type TaskImpact } from '../data/task.service';
import { TrashHasHoursError, TrashService } from '../data/trash.service';
import { CLOCK } from '../shared/clock';
import {
  isAccount,
  isBehind,
  lastAccountChange,
  lastColumnChange,
  latest,
} from '../shared/freshness';
import type { RequestSummary } from '../data/requests.service';
import { ConfirmDialog } from '../shared/confirm-dialog';
import { SourceRef } from '../shared/source-ref';
import { OriginMark } from '../shared/origin-mark';
import { ProjectBadge } from '../shared/project-badge';
import { sourceSummary } from '../shared/source-labels';
import { DescriptionView } from './description-view';
import { readDescription } from './description.model';
import { LinkedTasks } from './linked-tasks';
import { MoveMenu } from './move-menu';
import { TaskDetailNav } from './task-detail-nav';
import { TaskHistory } from './task-history';
import {
  byWhom,
  changeText,
  statusMove,
  changedBy,
  daysUntil,
  dueIn,
  hoursText,
  priorityReason,
  whenText,
} from './task-detail.model';
import { StatusLabel } from '../shared/status-label';
import { TranslatePipe, t } from '../i18n/i18n';

type Field = 'title' | 'nextAction' | 'description' | 'dueDate' | 'impact' | 'source' | 'notes';

const COLUMN_LABELS = new Map(BOARD_COLUMNS.map((c) => [c.key, c.label]));

/**
 * The detail of a task (issues #57 and #106, sketch B "Due colonne"): a modal popup over any
 * page, opened by `?task=<id>` in the address. Since issue #138 it is landscape (canvas board
 * T2, variant A): on the left, scrolling, the content (title, quick actions, next action, the
 * description in parts, close notes, the sentence of the source, the history); on the right the
 * request card with all its tasks, «Collegati» and the properties. Each value is edited in place and saved alone. Moves and the trash
 * go through the same services as the board, with undo (#85); the page underneath loads again.
 */
@Component({
  selector: 'app-task-detail',
  imports: [
    TranslatePipe,
    StatusLabel,
    ProjectBadge,
    SameRequest,
    SourceFields,
    ConfirmDialog,
    LucideX,
    LucideLink,
    LucideTrash2,
    LucideFlag,
    MoveMenu,
    TaskHistory,
    SourceRef,
    OriginMark,
    DescriptionView,
    LinkedTasks,
  ],
  templateUrl: './task-detail.html',
  styleUrls: ['./task-detail.css', './task-detail-buttons.css'],
})
export class TaskDetailPopup {
  protected readonly nav = inject(TaskDetailNav);
  private readonly details = inject(TaskDetailService);
  private readonly tasks = inject(TaskService);
  private readonly trashService = inject(TrashService);
  private readonly history = inject(HistoryService);
  private readonly clock = inject(CLOCK);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly confirmTrash = viewChild.required(ConfirmDialog);

  protected readonly state = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  protected readonly detail = signal<TaskDetail | null>(null);
  /** The request of the task, once «Stessa richiesta» has read it: its number and last task. */
  protected readonly requestSummary = signal<RequestSummary | null>(null);
  protected readonly changes = signal<TaskChange[]>([]);
  protected readonly today = signal(toIsoDate(this.clock()));

  /** The value being edited in place, and its draft. */
  protected readonly editing = signal<Field | null>(null);
  protected readonly draft = signal('');
  protected readonly draftSource = signal<RequestSource>(NO_SOURCE);
  protected readonly draftNotes = signal<CloseNotes>(NO_CLOSE_NOTES);

  protected readonly busy = signal(false);
  protected readonly message = signal<string | null>(null);
  protected readonly trashHours = signal(false);
  protected readonly trashError = signal<string | null>(null);

  protected readonly impacts = IMPACTS;
  protected readonly projectColor = projectColor;

  protected readonly targets = computed(() => {
    const d = this.detail();
    return d === null
      ? []
      : moveTargets({ fromGithub: d.fromGithub, status: d.status, isBlocked: d.isBlocked }).map(
          (key) => ({ key, label: COLUMN_LABELS.get(key) ?? key }),
        );
  });
  protected readonly canStart = computed(() => this.targets().some((t) => t.key === 'in_progress'));
  protected readonly canFinish = computed(() => this.targets().some((t) => t.key === 'done'));

  /** What the trash confirmation says (issue #84): the trash, or the hours that keep it. */
  protected readonly trashCopy = computed(() => {
    const title = this.detail()?.title ?? '';
    return this.trashHours()
      ? {
          heading: t('Questo task ha ore registrate'),
          text: t(
            '«{title}» ha ore registrate, che devono restare: non va nel cestino. Se non serve più, spostalo in Annullato.',
            { title },
          ),
          confirm: t('Sposta in Annullato'),
        }
      : {
          heading: t('Mettere il task nel cestino?'),
          text: t(
            '«{title}» esce dalla board e dalle priorità. Lo ritrovi nel Cestino, da dove puoi ripristinarlo.',
            { title },
          ),
          confirm: 'Metti nel cestino',
        };
  });

  protected readonly reason = computed(() => {
    const d = this.detail();
    return d === null ? null : priorityReason(d, this.today());
  });

  /** The order controls, only when the popup was opened over a board. */
  protected readonly place = computed(() => {
    const d = this.detail();
    const board = this.nav.board();
    return d === null || board === null ? null : board.place(d.id);
  });

  protected readonly due = computed(() => {
    const d = this.detail();
    if (d === null || d.effectiveDueDate === null) {
      return null;
    }
    const days = daysUntil(d.effectiveDueDate, this.today());
    return {
      date: formatShortDate(d.effectiveDueDate),
      when: dueIn(d.effectiveDueDate, this.today()),
      late: days < 0,
      soon: days >= 0 && days <= 2,
      fromCheckpoint: d.dueDate !== d.effectiveDueDate,
    };
  });

  protected readonly hours = computed(() => {
    const d = this.detail();
    return d === null ? '' : hoursText(d.hours, d.estimatedHours);
  });

  protected readonly sourceText = computed(() => {
    const d = this.detail();
    return d === null ? null : sourceSummary(d.source);
  });

  /** The description in parts (issue #138); null when it has no labels: shown as written. */
  protected readonly descriptionParts = computed(() =>
    readDescription(this.detail()?.description ?? null),
  );

  /** Under the sentence of the source: the request it comes from, when known. */
  protected readonly quoteCaption = computed(() => {
    const summary = this.requestSummary();
    if (summary === null) {
      return t('Dalla fonte del task');
    }
    const meta = requestMeta(summary);
    return meta ? `Da «${summary.title}» · ${meta}` : `Da «${summary.title}»`;
  });

  protected readonly questions = computed(() =>
    openQuestionLines(this.detail()?.closeNotes.openQuestions ?? null),
  );

  /** «Aggiornato oggi 10:26 da Claude lavoro · creato il 1 dic» (issue #140). */
  protected readonly stamp = computed(() => {
    const d = this.detail();
    if (d === null || d.updatedAt === '') {
      return null;
    }
    const updated = t('Aggiornato {when} da {who}', {
      when: whenText(d.updatedAt, this.clock()),
      who: byWhom(d.lastChangedBy),
    });
    return d.createdAt === ''
      ? updated
      : `${updated} · ${t('creato il {date}', { date: this.shortDate(d.createdAt) })}`;
  });

  /** «30 nov», the day the request was made, for «Chiesto da Marco il 30 nov» (issue #142). */
  protected readonly requestedOn = computed(() => {
    const date = this.detail()?.source.date ?? this.requestSummary()?.date ?? null;
    return date ? this.shortDate(date) : null;
  });

  /** When the next action and the description were last written, from the history. */
  protected readonly partWhen = computed(() => {
    const now = this.clock();
    const at = (column: string) => {
      const change = lastColumnChange(this.changes(), column);
      return change ? whenText(change.at, now) : null;
    };
    return { nextAction: at('next_action'), description: at('description') };
  });

  /**
   * The last change an account made to the task: a waiting item looked at before that day is
   * «da ricontrollare» (issue #140).
   */
  private readonly accountChange = computed(() => {
    const d = this.detail();
    return latest(
      lastAccountChange(this.changes())?.at,
      d !== null && isAccount(d.lastChangedBy) ? d.updatedAt : null,
    );
  });

  protected readonly waitingLines = computed(() => {
    const d = this.detail();
    const now = this.clock();
    const reference = this.accountChange();
    return (d?.waiting ?? []).map((w) => ({
      ...w,
      asked: w.askedAt === null ? null : t('chiesto {when}', { when: whenText(w.askedAt, now) }),
      behind: w.askedAt !== null && isBehind(w.lookedAt, reference),
      looked: whenText(w.lookedAt, now),
    }));
  });

  protected readonly historyLines = computed(() => {
    const now = this.clock();
    return this.changes().map((c) => {
      const move = statusMove(c);
      return {
        when: whenText(c.at, now),
        who: changedBy(c.source),
        move,
        what: changeText(c, move !== null),
      };
    });
  });

  constructor() {
    effect(() => {
      const id = this.nav.taskId();
      untracked(() => (id === null ? this.hide() : this.show(id)));
    });
  }

  private show(id: string): void {
    const dialog = this.dialog().nativeElement;
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }
    void this.load(id);
  }

  private hide(): void {
    const dialog = this.dialog().nativeElement;
    if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
        this.closed();
      }
    }
  }

  /** Esc, Chiudi or the address: the popup is closed. */
  protected closed(): void {
    this.state.set('idle');
    this.detail.set(null);
    this.requestSummary.set(null);
    this.editing.set(null);
    this.nav.close();
    this.nav.restoreFocus();
  }

  protected close(): void {
    this.hide();
  }

  private async load(id: string): Promise<void> {
    this.state.set(this.detail()?.id === id ? 'ready' : 'loading');
    this.editing.set(null);
    this.message.set(null);
    this.today.set(toIsoDate(this.clock()));
    try {
      const [detail, changes] = await Promise.all([
        this.details.load(id),
        this.details.history(id).catch(() => [] as TaskChange[]),
      ]);
      if (this.nav.taskId() !== id) {
        return;
      }
      if (detail === null) {
        this.state.set('error');
        return;
      }
      this.detail.set(detail);
      this.changes.set(changes);
      this.state.set('ready');
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.state.set('error');
    }
  }

  protected retry(): void {
    const id = this.nav.taskId();
    if (id !== null) {
      void this.load(id);
    }
  }

  protected shortDate(iso: string): string {
    return formatShortDate(iso.slice(0, 10));
  }

  protected impactLabel(impact: TaskImpact): string {
    return t(this.impacts.find((i) => i.value === impact)?.label ?? impact);
  }

  // Editing in place ----------------------------------------------------------------

  protected edit(field: Field): void {
    const d = this.detail();
    if (d === null || (field === 'title' && d.fromGithub)) {
      return;
    }
    this.message.set(null);
    this.editing.set(field);
    switch (field) {
      case 'title':
        this.draft.set(d.title);
        break;
      case 'nextAction':
        this.draft.set(d.nextAction ?? '');
        break;
      case 'description':
        this.draft.set(d.description ?? '');
        break;
      case 'dueDate':
        this.draft.set(d.dueDate ?? '');
        break;
      case 'impact':
        this.draft.set(d.impact);
        break;
      case 'source':
        this.draftSource.set(d.source);
        break;
      case 'notes':
        this.draftNotes.set(d.closeNotes);
        break;
    }
  }

  protected cancel(): void {
    this.editing.set(null);
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
  }

  protected setNote(field: keyof CloseNotes, event: Event): void {
    const text = this.value(event);
    this.draftNotes.update((notes) => ({ ...notes, [field]: text }));
  }

  /** Saves the value being edited, alone. */
  protected async save(event?: Event): Promise<void> {
    event?.preventDefault();
    const d = this.detail();
    const field = this.editing();
    if (d === null || field === null || this.busy()) {
      return;
    }
    if (field === 'title' && this.draft().trim() === '') {
      this.message.set(t('Il titolo non può essere vuoto.'));
      return;
    }
    const edit: TaskEdit =
      field === 'source'
        ? { source: this.draftSource() }
        : field === 'notes'
          ? { closeNotes: this.draftNotes() }
          : field === 'impact'
            ? { impact: this.draft() as TaskImpact }
            : field === 'dueDate'
              ? { dueDate: this.draft() === '' ? null : this.draft() }
              : { [field]: this.draft() };
    await this.write(
      () => this.tasks.update(d.id, edit, d.fromGithub),
      'Non sono riuscito a salvare. Riprova.',
    );
  }

  /** «Chiesto» becomes «Nostro» and back (issue #142): Simone corrects what an account wrote. */
  protected toggleRequested(): void {
    const d = this.detail();
    if (d === null || this.busy()) {
      return;
    }
    void this.write(
      () => this.tasks.update(d.id, { requested: !d.requested }, d.fromGithub),
      'Non sono riuscito a salvare. Riprova.',
    );
  }

  // Moves and the trash ---------------------------------------------------------------

  protected move(to: TargetColumn): void {
    const d = this.detail();
    if (d === null) {
      return;
    }
    void this.write(async () => {
      await this.tasks.setStatus(d.id, to);
      void this.history.record({
        kind: 'status',
        items: [{ id: d.id, title: d.title, before: d.status, after: to }],
      });
    }, `Non sono riuscito a spostare «${d.title}». Riprova.`).then((ok) => {
      // Fatto: the close notes open, to write what was asked and done.
      if (ok && to === 'done') {
        this.edit('notes');
      }
    });
  }

  protected reorder(direction: 'up' | 'down'): void {
    const d = this.detail();
    const board = this.nav.board();
    if (d !== null && board !== null) {
      board.reorder(d.id, direction);
    }
  }

  protected resetRank(): void {
    const d = this.detail();
    const board = this.nav.board();
    if (d !== null && board !== null) {
      board.resetRank(d.id);
    }
  }

  protected askTrash(): void {
    this.trashHours.set(false);
    this.trashError.set(null);
    this.confirmTrash().open();
  }

  /** The main button of the confirmation: to the trash, or to Annullato for a task with hours. */
  protected async confirmTrashed(): Promise<void> {
    const d = this.detail();
    if (d === null || this.busy()) {
      return;
    }
    if (this.trashHours()) {
      this.confirmTrash().close();
      this.move('cancelled');
      return;
    }
    this.busy.set(true);
    try {
      await this.trashService.trashOne(d.id);
      void this.history.record({
        kind: 'trash',
        items: [{ id: d.id, title: d.title, before: null, after: null }],
      });
      this.confirmTrash().close();
      this.nav.changed();
      this.close();
    } catch (e) {
      if (e instanceof TrashHasHoursError) {
        this.trashHours.set(true);
      } else {
        this.trashError.set('Non sono riuscito a metterlo nel cestino. Riprova.');
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(window.location.href);
      this.message.set('Link copiato.');
    } catch {
      this.message.set(t('Non sono riuscito a copiare il link.'));
    }
  }

  /** A write from the popup: then the task reads again and the page underneath too. */
  private async write(action: () => Promise<void>, failure: string): Promise<boolean> {
    const id = this.nav.taskId();
    if (id === null) {
      return false;
    }
    this.busy.set(true);
    this.message.set(null);
    try {
      await action();
      this.editing.set(null);
      this.nav.changed();
      await this.load(id);
      return true;
    } catch {
      // What was typed stays. No details (CLAUDE.md, Sicurezza).
      this.message.set(failure);
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
