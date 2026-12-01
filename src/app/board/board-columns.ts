import {
  CdkDrag,
  CdkDropList,
  CdkDropListGroup,
  type CdkDrag as Drag,
  type CdkDragDrop,
  type CdkDropList as DropList,
} from '@angular/cdk/drag-drop';
import {
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { NgTemplateOutlet } from '@angular/common';

import { BoardCard } from './board-card';
import { ColumnsMenu } from './columns-menu';
import { GroupHeader } from './group-header';
import { GroupingMenu } from './grouping-menu';
import { PausedProjectEntry } from './paused-project';
import { TaskDetailDialog } from './task-detail-dialog';
import type { BoardTask, PausedProject } from '../data/board.service';
import { ProjectService } from '../data/project.service';
import { LocalSettings } from '../shared/local-settings';
import {
  PreferencesService,
  type ColumnGrouping,
  type GroupLevel,
} from '../data/preferences.service';
import { TaskService } from '../data/task.service';
import { TrashHasHoursError, TrashService } from '../data/trash.service';
import { ConfirmDialog } from '../shared/confirm-dialog';
import { CLOCK } from '../shared/clock';
import { LucideCheck } from '@lucide/angular';

import {
  availableLevels,
  BOARD_COLUMNS,
  closedToday,
  DEFAULT_COLUMN_GROUPING,
  DEFAULT_VISIBLE_COLUMNS,
  groupTasks,
  moveTargets,
  REORDERABLE_COLUMNS,
  columnOf,
  moveInColumn,
  withMove,
  withOrder,
  type BoardColumn,
  type ColumnKey,
  type TargetColumn,
  type TaskGroup,
} from './board.model';

/** Why a column with tasks shows none: "Solo chiusi oggi", or the filters of issue #69. */
type EmptyReason = 'today' | 'filters';

/**
 * The board columns (docs/viste.md, "Colonne"), shared by the shared board and the
 * project board. On a phone only one column shows, chosen with the column tabs. The
 * "Colonne" menu chooses which columns to show; the choice is saved in the preferences.
 *
 * A card moves by dragging it or with its "Sposta in…" menu (keyboard and touch). The card
 * moves at once; if the database write fails it goes back and a message says so.
 */
@Component({
  selector: 'app-board-columns',
  imports: [
    BoardCard,
    TaskDetailDialog,
    CdkDropListGroup,
    CdkDropList,
    CdkDrag,
    ConfirmDialog,
    PausedProjectEntry,
    ColumnsMenu,
    GroupHeader,
    GroupingMenu,
    NgTemplateOutlet,
    LucideCheck,
  ],
  templateUrl: './board-columns.html',
  styleUrl: './board-columns.css',
})
export class BoardColumns {
  private readonly taskService = inject(TaskService);
  private readonly trashService = inject(TrashService);
  private readonly clock = inject(CLOCK);
  private readonly preferences = inject(PreferencesService);
  private readonly injector = inject(Injector);
  private readonly projects = inject(ProjectService);
  protected readonly settings = inject(LocalSettings);

  readonly columns = input.required<BoardColumn[]>();
  /** Today as an ISO date, to tell due from overdue. */
  readonly today = input.required<string>();
  /** The project tag on the cards. Off on a project board. */
  readonly showProject = input(true);
  /** Suspended projects, shown at the top of Sospeso instead of their tasks. */
  readonly pausedProjects = input<PausedProject[]>([]);
  /**
   * The tasks of each column before the filters of issue #69, for "5 di 18 task". Null when
   * the page has no filters: the column's own count is the total.
   */
  readonly totals = input<Partial<Record<ColumnKey, number>> | null>(null);

  /** A task changed status in the database: the page reloads to get the new order. */
  readonly moved = output<void>();

  /** The columns to show, in board order. */
  protected readonly visible = signal<readonly ColumnKey[]>(DEFAULT_VISIBLE_COLUMNS);

  /** How each column is grouped: the levels in order (issue #67). */
  private readonly grouping = signal<ColumnGrouping>(DEFAULT_COLUMN_GROUPING);

  /** The levels this board offers: by project only where cards of several projects meet. */
  protected readonly availableLevels = computed(() => availableLevels(this.showProject()));

  /** Fatto shows only the tasks closed today (issue #68). Saved with the preferences. */
  protected readonly doneTodayOnly = signal(false);

  /** The open groups of the grouped columns, as `column:group key`. Closed by default. */
  private readonly expanded = signal<ReadonlySet<string>>(new Set());

  /** The column chosen on a phone, where only one fits. */
  protected readonly current = signal<ColumnKey>('todo');
  /** The chosen phone column, or the first visible one when it was hidden. */
  protected readonly currentKey = computed(() => {
    const visible = this.visible();
    return visible.includes(this.current()) ? this.current() : (visible[0] ?? 'todo');
  });
  /** The task in the detail popup. */
  protected readonly detailTask = signal<BoardTask | null>(null);
  private readonly detailDialog = viewChild.required(TaskDetailDialog);
  private detailReturnFocus: HTMLElement | null = null;
  /** Tasks being written, shown already moved. Reset when the page gives new columns. */
  /** Columns put in order by hand, shown in that order while it is written. */
  private readonly ordered = linkedSignal<BoardColumn[], ReadonlyMap<ColumnKey, string[]>>({
    source: this.columns,
    computation: () => new Map(),
  });
  private readonly pending = linkedSignal<BoardColumn[], ReadonlyMap<string, TargetColumn>>({
    source: this.columns,
    computation: () => new Map(),
  });
  protected readonly error = signal<string | null>(null);
  /** The project whose resume is being written. */
  protected readonly resuming = signal<string | null>(null);
  /** Tasks sent to the trash, hidden until the page gives new columns. */
  private readonly removed = linkedSignal<BoardColumn[], ReadonlySet<string>>({
    source: this.columns,
    computation: () => new Set(),
  });

  /** The task in the trash confirmation. */
  protected readonly toTrash = signal<BoardTask | null>(null);
  protected readonly trashing = signal(false);
  protected readonly trashError = signal<string | null>(null);
  /** The task has logged hours: it does not go to the trash, it can only be cancelled. */
  protected readonly hasHours = signal(false);
  /** What the confirmation says: the trash, or the hours that keep the task (issue #84). */
  protected readonly trashCopy = computed(() => {
    const title = this.toTrash()?.title ?? '';
    return this.hasHours()
      ? {
          heading: 'Questo task ha ore registrate',
          text: `«${title}» ha ore registrate, che devono restare: non va nel cestino. Se non serve più, spostalo in Annullato.`,
          confirm: 'Sposta in Annullato',
        }
      : {
          heading: 'Mettere il task nel cestino?',
          text: `«${title}» esce dalla board e dalle priorità. Lo ritrovi nel Cestino, da dove puoi ripristinarlo.`,
          confirm: 'Metti nel cestino',
        };
  });
  private readonly trashDialog = viewChild.required(ConfirmDialog);
  private trashReturnFocus: HTMLElement | null = null;

  protected readonly shown = computed(() => {
    let columns = this.columns();
    for (const [taskId, to] of this.pending()) {
      columns = withMove(columns, taskId, to, this.clock());
    }
    for (const [key, ids] of this.ordered()) {
      columns = withOrder(columns, key, ids);
    }
    const removed = this.removed();
    return removed.size === 0
      ? columns
      : columns.map((c) => ({ ...c, tasks: c.tasks.filter((t) => !removed.has(t.id)) }));
  });

  /**
   * The columns on screen: the visible ones, with the moves being written. `total` counts the
   * tasks before the "Solo chiusi oggi" filter, for "2 di 5 task".
   */
  protected readonly displayed = computed(() => {
    const todayOnly = this.doneTodayOnly();
    const now = this.clock();
    const totals = this.totals();
    return this.shown()
      .filter((column) => this.visible().includes(column.key))
      .map((column) => {
        const filtered = column.tasks.length;
        // A card being moved can make the column longer than the total read before.
        const total = Math.max(totals?.[column.key] ?? filtered, filtered);
        const tasks =
          todayOnly && column.key === 'done'
            ? column.tasks.filter((task) => closedToday(task, now))
            : column.tasks;
        const empty: EmptyReason | null =
          tasks.length > 0
            ? null
            : todayOnly && column.key === 'done' && filtered > 0
              ? 'today'
              : total > 0
                ? 'filters'
                : null;
        return { ...column, total, tasks, empty };
      });
  });

  constructor() {
    this.preferences.loadBoardColumns().then(
      (saved) => {
        if (saved !== null) {
          this.visible.set(saved);
        }
      },
      // No saved choice can be read: the default columns stay.
      () => undefined,
    );
    this.preferences.loadColumnGrouping().then(
      (saved) => {
        if (saved !== null) {
          this.grouping.set(saved);
        }
      },
      () => undefined,
    );
    this.preferences.loadDoneTodayOnly().then(
      (saved) => this.doneTodayOnly.set(saved),
      () => undefined,
    );
  }

  protected toggleDoneToday(): void {
    const next = !this.doneTodayOnly();
    this.doneTodayOnly.set(next);
    this.preferences.saveDoneTodayOnly(next).then(
      () => this.error.set(null),
      () => this.error.set('Non sono riuscito a salvare il filtro di Fatto. Riprova.'),
    );
  }

  /** The levels a column is grouped by, among those this board offers. */
  protected levelsOf(key: ColumnKey): GroupLevel[] {
    const available = this.availableLevels();
    return (this.grouping()[key] ?? []).filter((level) => available.includes(level));
  }

  protected isGrouped(key: ColumnKey): boolean {
    return this.levelsOf(key).length > 0;
  }

  protected setLevels(key: ColumnKey, levels: GroupLevel[]): void {
    const next: ColumnGrouping = { ...this.grouping(), [key]: levels };
    if (levels.length === 0) {
      delete next[key];
    }
    this.grouping.set(next);
    this.preferences.saveColumnGrouping(next).then(
      () => this.error.set(null),
      () => this.error.set('Non sono riuscito a salvare il raggruppamento. Riprova.'),
    );
  }

  /** The groups of every grouped column, closed until Simone opens them. */
  private readonly groups = computed(() => {
    const groups = new Map<ColumnKey, TaskGroup[]>();
    for (const column of this.displayed()) {
      const levels = this.levelsOf(column.key);
      if (levels.length > 0) {
        groups.set(column.key, groupTasks(column.tasks, levels));
      }
    }
    return groups;
  });

  protected groupsOf(column: BoardColumn): TaskGroup[] {
    return this.groups().get(column.key) ?? [];
  }

  protected isExpanded(column: ColumnKey, groupKey: string): boolean {
    return this.expanded().has(`${column}:${groupKey}`);
  }

  protected toggleExpanded(column: ColumnKey, groupKey: string): void {
    const key = `${column}:${groupKey}`;
    this.expanded.update((open) => {
      const next = new Set(open);
      if (!next.delete(key)) {
        next.add(key);
      }
      return next;
    });
  }

  protected toggleColumn(key: ColumnKey, show: boolean): void {
    const next = BOARD_COLUMNS.map((c) => c.key).filter((k) =>
      k === key ? show : this.visible().includes(k),
    );
    if (next.length === 0) {
      return;
    }
    this.visible.set(next);
    this.preferences.saveBoardColumns(next).then(
      () => this.error.set(null),
      () => this.error.set('Non sono riuscito a salvare la scelta delle colonne. Riprova.'),
    );
  }

  /** Shown in an empty In corso: the first task of Da fare. */
  protected readonly nextToStart = computed(
    () => this.shown().find((c) => c.key === 'todo')?.tasks[0] ?? null,
  );

  protected isPending(task: BoardTask): boolean {
    return this.pending().has(task.id);
  }

  /** A card drags to another column, or within a column that has a priority (also GitHub ones). */
  protected canDrag(task: BoardTask): boolean {
    return (
      !this.isPending(task) &&
      (moveTargets(task).length > 0 || REORDERABLE_COLUMNS.includes(columnOf(task)))
    );
  }

  /** Cards are put in order by hand in the columns with a priority, when not grouped. */
  protected canReorder(column: BoardColumn): boolean {
    return REORDERABLE_COLUMNS.includes(column.key) && !this.isGrouped(column.key);
  }

  /** A card may enter its own column (to go back) or one of its targets. */
  protected readonly canEnter = (drag: Drag<BoardTask>, drop: DropList<ColumnKey>): boolean =>
    moveTargets(drag.data).some((key) => key === drop.data);

  protected dropped(event: CdkDragDrop<ColumnKey, ColumnKey, BoardTask>): void {
    const to = event.container.data;
    if (event.previousContainer === event.container) {
      const column = this.shown().find((c) => c.key === to);
      if (column && this.canReorder(column) && event.previousIndex !== event.currentIndex) {
        void this.reorder(column, event.previousIndex, event.currentIndex);
      }
      return;
    }
    if (to === 'blocked') {
      return;
    }
    void this.move(event.item.data, to);
  }

  protected openDetail(task: BoardTask, card: HTMLElement): void {
    this.detailReturnFocus = card;
    this.detailTask.set(task);
    afterNextRender(() => this.detailDialog().open(), { injector: this.injector });
  }

  /** The popup closed: back to the card that opened it, if it is still there. */
  protected detailClosed(): void {
    this.detailTask.set(null);
    if (this.detailReturnFocus?.isConnected) {
      this.detailReturnFocus.focus();
    }
    this.detailReturnFocus = null;
  }

  /**
   * Puts the task at `from` in the column at `to`: the column order becomes manual, for the
   * cards shown (issue #55). The cards move at once; a failed write puts them back.
   */
  protected async reorder(column: BoardColumn, from: number, to: number): Promise<void> {
    const ids = moveInColumn(
      column.tasks.map((t) => t.id),
      from,
      to,
    );
    this.error.set(null);
    this.ordered.update((o) => new Map(o).set(column.key, ids));
    try {
      await this.taskService.setManualRanks(ids);
      this.moved.emit();
    } catch {
      this.ordered.update((o) => {
        const next = new Map(o);
        next.delete(column.key);
        return next;
      });
      this.error.set('Non sono riuscito a salvare il nuovo ordine. Riprova.');
    }
  }

  /** Where the task of the popup sits in its column, for Su and Giù. */
  protected readonly detailPlace = computed(() => {
    const task = this.detailTask();
    const column = task
      ? this.shown().find((c) => c.tasks.some((t) => t.id === task.id))
      : undefined;
    if (!task || !column || !this.canReorder(column)) {
      return null;
    }
    const index = column.tasks.findIndex((t) => t.id === task.id);
    const current = column.tasks[index];
    return {
      column,
      index,
      canUp: index > 0,
      canDown: index < column.tasks.length - 1,
      manual: current.manualRank !== null,
    };
  });

  protected reorderFromDetail(direction: 'up' | 'down'): void {
    const place = this.detailPlace();
    if (place) {
      void this.reorder(place.column, place.index, place.index + (direction === 'up' ? -1 : 1));
    }
  }

  protected async resetRank(task: BoardTask): Promise<void> {
    this.error.set(null);
    try {
      await this.taskService.clearManualRank(task.id);
      this.moved.emit();
    } catch {
      this.error.set("Non sono riuscito a rimettere l'ordine automatico. Riprova.");
    }
  }

  protected moveFromDetail(task: BoardTask, to: TargetColumn): void {
    this.detailDialog().close();
    void this.move(task, to);
  }

  protected trashFromDetail(task: BoardTask): void {
    const card = this.detailReturnFocus;
    this.detailDialog().close();
    if (card) {
      this.askTrash(task, card);
    }
  }

  protected askTrash(task: BoardTask, trigger: HTMLElement): void {
    if (task.fromGithub) {
      return;
    }
    this.trashReturnFocus = trigger;
    this.trashError.set(null);
    this.hasHours.set(false);
    this.toTrash.set(task);
    // After the content is drawn, so the dialog focuses its Annulla button.
    afterNextRender(() => this.trashDialog().open(), {
      injector: this.injector,
    });
  }

  /** The dialog closed, by a button or Escape: back to where Simone was. */
  protected trashClosed(): void {
    this.toTrash.set(null);
    this.trashing.set(false);
    this.trashReturnFocus?.focus();
    this.trashReturnFocus = null;
  }

  /** The main button: to the trash, or, for a task with hours, to Annullato. */
  protected confirmTrash(): void {
    const task = this.toTrash();
    if (task === null) {
      return;
    }
    if (this.hasHours()) {
      this.trashDialog().close();
      void this.move(task, 'cancelled');
      return;
    }
    void this.trash(task);
  }

  private async trash(task: BoardTask): Promise<void> {
    if (this.trashing() || task.fromGithub) {
      return;
    }
    this.trashing.set(true);
    this.trashError.set(null);
    try {
      await this.trashService.trashOne(task.id);
      this.removed.update((r) => new Set(r).add(task.id));
      // The card is gone: the focus goes to the board, not to a removed button.
      this.trashReturnFocus = null;
      this.trashDialog().close();
      this.moved.emit();
    } catch (e) {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      if (e instanceof TrashHasHoursError) {
        this.hasHours.set(true);
      } else {
        this.trashError.set('Non sono riuscito a metterlo nel cestino. Riprova.');
      }
    } finally {
      this.trashing.set(false);
    }
  }

  /** Resumes a suspended project: its tasks come back where they were. */
  protected async resume(project: PausedProject): Promise<void> {
    if (this.resuming() !== null) {
      return;
    }
    this.resuming.set(project.id);
    this.error.set(null);
    try {
      await this.projects.setStatus(project.id, 'active');
      this.moved.emit();
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.error.set(`Non sono riuscito a riprendere «${project.name}». Riprova.`);
    } finally {
      this.resuming.set(null);
    }
  }

  async move(task: BoardTask, to: TargetColumn): Promise<void> {
    if (!moveTargets(task).includes(to) || this.pending().has(task.id)) {
      return;
    }
    this.error.set(null);
    this.pending.update((p) => new Map(p).set(task.id, to));
    try {
      await this.taskService.setStatus(task.id, to);
      this.moved.emit();
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.pending.update((p) => {
        const next = new Map(p);
        next.delete(task.id);
        return next;
      });
      this.error.set(`Non sono riuscito a spostare «${task.title}». Riprova.`);
    }
  }
}
