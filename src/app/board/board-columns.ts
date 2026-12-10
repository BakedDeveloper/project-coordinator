import {
  CdkDrag,
  CdkDragPreview,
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
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { NgTemplateOutlet } from '@angular/common';

import { BoardCard } from './board-card';
import { ColumnsMenu } from './columns-menu';
import { GroupHeader } from './group-header';
import { RequestDragPreview } from './request-drag-preview';
import { GroupingMenu } from './grouping-menu';
import { HistoryButtons } from './history-buttons';
import { ProjectOrder } from './project-order';
import { HiddenDrop } from './hidden-drop';
import { HistoryService } from './history.service';
import { ProjectUpdatesService, type ProjectUpdate } from '../data/project-updates.service';
import { RequestsService, type RequestSummary } from '../data/requests.service';
import { PausedProjectEntry } from './paused-project';
import { SelectToggle } from './select-toggle';
import { SelectionBar, type MoveOption } from './selection-bar';
import { TaskDetailNav, type BoardDetailContext } from '../task-detail/task-detail-nav';
import type { BoardTask, PausedProject } from '../data/board.service';
import { ProjectService } from '../data/project.service';
import { LocalSettings } from '../shared/local-settings';
import {
  PreferencesService,
  type ColumnGrouping,
  type GroupLevel,
} from '../data/preferences.service';
import { TaskService } from '../data/task.service';
import { TrashService } from '../data/trash.service';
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
import {
  EMPTY_SELECTION,
  keepOnly,
  moveGroupInColumn,
  moveGroupToEdge,
  planMove,
  selectAll,
  selectRange,
  skippedMessage,
  toggle,
  trashLeftOutMessage,
  type Selection,
} from './selection.model';
import { StatusLabel } from '../shared/status-label';
import { TranslatePipe, plural, t, TranslatePluralPipe } from '../i18n/i18n';
import type { MoveTarget } from '../shared/request-actions';

/** Why a column with tasks shows none: "Solo chiusi oggi", or the filters of issue #69. */
type EmptyReason = 'today' | 'filters';

/**
 * The board columns (docs/viste.md, "Colonne"), shared by the shared board and the
 * project board. On a phone only one column shows, chosen with the column tabs. The
 * "Colonne" menu chooses which columns to show; the choice is saved in the preferences.
 *
 * A card moves by dragging it or with its "Sposta in…" menu (keyboard and touch). The card
 * moves at once; if the database write fails it goes back and a message says so.
 *
 * "Seleziona" turns on the selection mode (issue #82): a click selects cards, Shift+click a
 * range, a long press on a phone starts it. The selected cards move together, by dragging one
 * of them or from the bar at the bottom, and go to the trash together.
 *
 * Moves, orders by hand and the trash can be undone (issue #85): each one that succeeds goes
 * to HistoryService, and the board loads again after an undo or a redo.
 */
@Component({
  selector: 'app-board-columns',
  imports: [
    TranslatePluralPipe,
    TranslatePipe,
    HiddenDrop,
    RequestDragPreview,
    StatusLabel,
    BoardCard,
    CdkDropListGroup,
    CdkDropList,
    CdkDrag,
    CdkDragPreview,
    ConfirmDialog,
    SelectionBar,
    PausedProjectEntry,
    ColumnsMenu,
    GroupHeader,
    GroupingMenu,
    NgTemplateOutlet,
    LucideCheck,
    SelectToggle,
    HistoryButtons,
    ProjectOrder,
  ],
  templateUrl: './board-columns.html',
  styleUrl: './board-columns.css',
  host: { '(document:keydown.escape)': 'escape($event)' },
})
export class BoardColumns {
  private readonly taskService = inject(TaskService);
  private readonly trashService = inject(TrashService);
  private readonly clock = inject(CLOCK);
  private readonly preferences = inject(PreferencesService);
  private readonly injector = inject(Injector);
  private readonly projects = inject(ProjectService);
  protected readonly settings = inject(LocalSettings);
  protected readonly history = inject(HistoryService);
  private readonly detail = inject(TaskDetailNav);
  private readonly requestsService = inject(RequestsService);
  private readonly updatesService = inject(ProjectUpdatesService);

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
  /** The grouping shared by every column (issue #103); null: each column has its own. */
  protected readonly groupingAll = signal<GroupLevel[] | null>(null);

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

  /** The requests of the tasks on the board, with their counts (issue #88), by id. */
  private readonly requestSummaries = signal<ReadonlyMap<string, RequestSummary>>(new Map());
  /** The last update of each project by the Claude accounts, for the project headings (#115). */
  private readonly lastUpdates = signal<ReadonlyMap<string, ProjectUpdate>>(new Map());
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

  protected readonly trashing = signal(false);
  protected readonly trashError = signal<string | null>(null);
  /** The selected tasks in the trash confirmation, and how many of them stay (issue #82). */
  protected readonly trashMany = signal<{ ids: string[]; github: number; hours: number } | null>(
    null,
  );
  /** What the confirmation of the selected tasks says (issues #82 and #84). */
  protected readonly trashCopy = computed(() => {
    const many = this.trashMany();
    const n = many?.ids.length ?? 0;
    const left = many ? trashLeftOutMessage(many.github, many.hours) : null;
    const text =
      n === 1
        ? t(
            'Esce dalla board e dalle priorità. Lo ritrovi nel Cestino, da dove puoi ripristinarlo.',
          )
        : t(
            'Escono dalla board e dalle priorità. Li ritrovi nel Cestino, da dove puoi ripristinarli.',
          );
    return {
      heading: t('Mettere {n} task nel cestino?', { n }),
      text: left ? `${text} ${left}` : text,
      confirm: 'Metti nel cestino',
    };
  });
  private readonly trashDialog = viewChild.required(ConfirmDialog);
  private trashReturnFocus: HTMLElement | null = null;

  /** The selection mode of issue #82: the cards show a checkbox and a click selects them. */
  protected readonly selecting = signal(false);
  private readonly rawSelection = signal<Selection>(EMPTY_SELECTION);
  /** What the last action on the selection left out, said in the bar. */
  protected readonly selectionNotice = signal<string | null>(null);
  /** What a move of a request's tasks did (issue #136): how many moved, how many stayed. */
  protected readonly moveNotice = signal<string | null>(null);
  /** The hours of the selection are being read, before the trash confirmation. */
  protected readonly selectionBusy = signal(false);
  /** The card being dragged, while it carries the other selected cards along. */
  protected readonly carrying = signal<string | null>(null);
  /** The columns hidden on this board that a card can be dropped into (issue #120). */
  protected readonly hiddenTargets = computed(() =>
    BOARD_COLUMNS.flatMap((c): TargetColumn[] =>
      c.key !== 'blocked' && !this.visible().includes(c.key) ? [c.key] : [],
    ),
  );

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

  /** The selection, without the tasks that left the board (moved away, trashed, filtered). */
  protected readonly selection = computed(() =>
    keepOnly(
      this.rawSelection(),
      new Set(this.displayed().flatMap((c) => c.tasks.map((t) => t.id))),
    ),
  );

  /** The selected tasks, in board order. */
  protected readonly selectedTasks = computed(() => {
    const ids = this.selection().ids;
    return this.displayed().flatMap((c) => c.tasks.filter((t) => ids.has(t.id)));
  });

  /** The columns of the "Sposta in…" menu; those no selected task can reach are disabled. */
  protected readonly moveOptions = computed<MoveOption[]>(() => {
    const tasks = this.selectedTasks();
    const from = new Set(tasks.map(columnOf));
    return BOARD_COLUMNS.flatMap((column) => {
      if (column.key === 'blocked') {
        return [];
      }
      const key: TargetColumn = column.key;
      const hint =
        from.size === 1 && from.has(key)
          ? t('qui ora')
          : this.visible().includes(key)
            ? null
            : 'colonna nascosta';
      return [{ key, label: column.label, hint, disabled: planMove(tasks, key).move.length === 0 }];
    });
  });

  /** The column the whole selection is in, when it can be put in order by hand. */
  protected readonly orderColumn = computed(() => {
    const keys = new Set(this.selectedTasks().map(columnOf));
    if (keys.size !== 1) {
      return null;
    }
    const column = this.shown().find((c) => keys.has(c.key));
    return column && this.canReorder(column) ? column : null;
  });

  /** "Seleziona la colonna": the column of the last card clicked, or the one on the phone. */
  protected readonly selectionColumn = computed(() => {
    const anchor = this.selection().anchor;
    const columns = this.displayed();
    const ofAnchor =
      anchor === null ? undefined : columns.find((c) => c.tasks.some((t) => t.id === anchor));
    return ofAnchor ?? columns.find((c) => c.key === this.currentKey()) ?? columns[0];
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
    this.preferences.loadGroupingAll().then(
      (saved) => this.groupingAll.set(saved),
      () => undefined,
    );
    this.preferences.loadDoneTodayOnly().then(
      (saved) => this.doneTodayOnly.set(saved),
      () => undefined,
    );
    // The requests of the cards, read again with every load of the board (the counts change).
    effect(() => {
      const ids = [
        ...new Set(
          this.columns().flatMap((c) =>
            c.tasks.flatMap((t) => (t.requestId === null ? [] : [t.requestId])),
          ),
        ),
      ];
      void this.requestsService.summaries(ids).then(
        (summaries) => this.requestSummaries.set(summaries),
        // Without the requests the cards show the task's own source.
        () => this.requestSummaries.set(new Map()),
      );
    });
    // The last update of each project, read again with every load of the board (issue #115).
    effect(() => {
      this.columns();
      void this.updatesService.latest().then(
        (latest) => this.lastUpdates.set(latest),
        // Without them the headings just do not say when the project was updated.
        () => this.lastUpdates.set(new Map()),
      );
    });
    // The detail popup offers Su and Giù of this board, and the board loads again after a change
    // made there (issue #106).
    this.detail.board.set(this.detailContext);
    inject(DestroyRef).onDestroy(() => {
      if (this.detail.board() === this.detailContext) {
        this.detail.board.set(null);
      }
    });
    let seenDetail = untracked(() => this.detail.revision());
    effect(() => {
      const revision = this.detail.revision();
      if (revision !== seenDetail) {
        seenDetail = revision;
        untracked(() => this.moved.emit());
      }
    });
    // After an undo or a redo the board loads again (the page listens to `moved`).
    let seen = untracked(() => this.history.revision());
    effect(() => {
      const revision = this.history.revision();
      if (revision !== seen) {
        seen = revision;
        untracked(() => this.moved.emit());
      }
    });
  }

  protected toggleDoneToday(): void {
    const next = !this.doneTodayOnly();
    this.doneTodayOnly.set(next);
    this.preferences.saveDoneTodayOnly(next).then(
      () => this.error.set(null),
      () => this.error.set(t('Non sono riuscito a salvare il filtro di Fatto. Riprova.')),
    );
  }

  /**
   * The levels a column is grouped by, among those this board offers: the shared grouping when
   * "Usa per tutte le colonne" is on (issue #103), else the column's own.
   */
  protected levelsOf(key: ColumnKey): GroupLevel[] {
    const available = this.availableLevels();
    const levels = this.groupingAll() ?? this.grouping()[key] ?? [];
    return levels.filter((level) => available.includes(level));
  }

  /**
   * "Usa per tutte le colonne": on, every column starts as a plain list and the next grouping
   * chosen applies to all; off, each column has its own grouping again.
   */
  protected setSameForAll(on: boolean): void {
    const next = on ? [] : null;
    this.groupingAll.set(next);
    this.preferences.saveGroupingAll(next).then(
      () => this.error.set(null),
      () => this.error.set(t('Non sono riuscito a salvare il raggruppamento. Riprova.')),
    );
  }

  protected isGrouped(key: ColumnKey): boolean {
    return this.levelsOf(key).length > 0;
  }

  protected setLevels(key: ColumnKey, levels: GroupLevel[]): void {
    if (this.groupingAll() !== null) {
      this.groupingAll.set(levels);
      this.preferences.saveGroupingAll(levels).then(
        () => this.error.set(null),
        () => this.error.set(t('Non sono riuscito a salvare il raggruppamento. Riprova.')),
      );
      return;
    }
    const next: ColumnGrouping = { ...this.grouping(), [key]: levels };
    if (levels.length === 0) {
      delete next[key];
    }
    this.grouping.set(next);
    this.preferences.saveColumnGrouping(next).then(
      () => this.error.set(null),
      () => this.error.set(t('Non sono riuscito a salvare il raggruppamento. Riprova.')),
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
      () => this.error.set(t('Non sono riuscito a salvare la scelta delle colonne. Riprova.')),
    );
  }

  /** Shown in an empty In corso: the first task of Da fare. */
  protected readonly nextToStart = computed(
    () => this.shown().find((c) => c.key === 'todo')?.tasks[0] ?? null,
  );

  protected isPending(task: BoardTask): boolean {
    return this.pending().has(task.id);
  }

  /** The tasks of a request in a column, dragged by its heading (issue #136). */
  protected requestDrag(group: TaskGroup): RequestDrag {
    return { kind: 'request', requestId: group.requestId ?? '', tasks: group.tasks };
  }

  /** A request heading drags when at least one of its tasks here can move. */
  protected canDragRequest(group: TaskGroup): boolean {
    return (
      group.requestId !== null &&
      group.tasks.some((t) => !this.isPending(t) && moveTargets(t).length > 0)
    );
  }

  /** The columns at least one of the request's tasks here can go to, for its ⋮ menu. */
  protected requestTargets(group: TaskGroup): MoveTarget[] {
    if (group.requestId === null) {
      return [];
    }
    return MOVE_COLUMNS.filter((key) =>
      group.tasks.some((task) => moveTargets(task).includes(key)),
    ).map((key) => ({ key, label: t(this.columnLabel(key)) }));
  }

  /** The request's tasks of a column to another one, from its ⋮ menu or by dragging it. */
  protected moveRequest(group: TaskGroup, to: string): void {
    if (MOVE_COLUMNS.includes(to as TargetColumn)) {
      void this.moveMany(group.tasks, to as TargetColumn, 'board');
    }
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

  /**
   * A card may enter its own column (to go back) or one of its targets. Carrying the selection,
   * a column one of the selected tasks can go to.
   */
  protected readonly canEnter = (drag: Drag<DragData>, drop: DropList<ColumnKey>): boolean =>
    this.carried(drag.data).some((task) => moveTargets(task).some((key) => key === drop.data));

  /**
   * The tasks a drag moves: a request heading carries its tasks of the column; a card the
   * selected ones when it is one of them, else itself.
   */
  private carried(data: DragData): readonly BoardTask[] {
    if (isRequestDrag(data)) {
      return data.tasks;
    }
    return this.selecting() && this.isSelected(data) ? this.selectedTasks() : [data];
  }

  protected dropped(event: CdkDragDrop<ColumnKey, ColumnKey, DragData>): void {
    const to = event.container.data;
    const data = event.item.data;
    if (isRequestDrag(data)) {
      if (event.previousContainer !== event.container && to !== 'blocked') {
        void this.moveMany(data.tasks, to, 'board');
      }
      return;
    }
    const carried = this.carried(data);
    if (event.previousContainer === event.container) {
      const column = this.shown().find((c) => c.key === to);
      if (!column || !this.canReorder(column)) {
        return;
      }
      const ids = column.tasks.map((t) => t.id);
      const next =
        carried.length > 1
          ? moveGroupInColumn(ids, this.selection().ids, event.previousIndex, event.currentIndex)
          : moveInColumn(ids, event.previousIndex, event.currentIndex);
      if (next.some((id, index) => id !== ids[index])) {
        void this.setOrder(column.key, next);
      }
      return;
    }
    if (to === 'blocked') {
      return;
    }
    if (carried.length > 1) {
      void this.moveMany(carried, to);
    } else {
      void this.move(data, to);
    }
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
    await this.setOrder(column.key, ids);
  }

  /** Writes the order of a column by hand; the cards show it at once. */
  private async setOrder(key: ColumnKey, ids: string[]): Promise<void> {
    this.error.set(null);
    const tasks = new Map(this.shown().flatMap((c) => c.tasks.map((t) => [t.id, t] as const)));
    this.ordered.update((o) => new Map(o).set(key, ids));
    try {
      await this.taskService.setManualRanks(ids);
      this.moved.emit();
      void this.history.record({
        kind: 'order',
        column: this.columnLabel(key),
        items: ids.flatMap((id, index) => {
          const task = tasks.get(id);
          return task && task.manualRank !== index + 1
            ? [{ id, title: task.title, before: task.manualRank, after: index + 1 }]
            : [];
        }),
      });
    } catch {
      this.ordered.update((o) => {
        const next = new Map(o);
        next.delete(key);
        return next;
      });
      this.error.set(t('Non sono riuscito a salvare il nuovo ordine. Riprova.'));
    }
  }

  /** A card opens its detail: `?task=` in the address (issue #106). */
  protected openDetail(task: BoardTask, card: HTMLElement): void {
    this.detail.open(task.id, card);
  }

  /** Where a task sits in its column, for Su and Giù of the detail popup (issue #106). */
  private placeOf(taskId: string) {
    const column = this.shown().find((c) => c.tasks.some((t) => t.id === taskId));
    if (!column || !this.canReorder(column)) {
      return null;
    }
    const index = column.tasks.findIndex((t) => t.id === taskId);
    return {
      column,
      index,
      canUp: index > 0,
      canDown: index < column.tasks.length - 1,
      manual: column.tasks[index].manualRank !== null,
    };
  }

  /** What the detail popup can do on this board: Su, Giù and Torna automatico. */
  private readonly detailContext: BoardDetailContext = {
    place: (taskId) => {
      const place = this.placeOf(taskId);
      return place && { canUp: place.canUp, canDown: place.canDown, manual: place.manual };
    },
    reorder: (taskId, direction) => {
      const place = this.placeOf(taskId);
      if (place) {
        void this.reorder(place.column, place.index, place.index + (direction === 'up' ? -1 : 1));
      }
    },
    resetRank: (taskId) => {
      const task = this.shown()
        .flatMap((c) => c.tasks)
        .find((t) => t.id === taskId);
      if (task) {
        void this.resetRank(task);
      }
    },
  };

  protected async resetRank(task: BoardTask): Promise<void> {
    this.error.set(null);
    try {
      await this.taskService.clearManualRank(task.id);
      this.moved.emit();
      void this.history.record({
        kind: 'order',
        column: this.columnLabel(columnOf(task)),
        items: [{ id: task.id, title: task.title, before: task.manualRank, after: null }],
      });
    } catch {
      this.error.set("Non sono riuscito a rimettere l'ordine automatico. Riprova.");
    }
  }

  /** The dialog closed, by a button or Escape: back to where Simone was. */
  protected trashClosed(): void {
    this.trashMany.set(null);
    this.trashing.set(false);
    this.trashReturnFocus?.focus();
    this.trashReturnFocus = null;
  }

  /** The main button of the confirmation: the selected tasks go to the trash. */
  protected confirmTrash(): void {
    const many = this.trashMany();
    if (many !== null) {
      void this.trashSelected(many.ids);
    }
  }

  // Selection (issue #82) ---------------------------------------------------------------

  protected toggleSelecting(): void {
    if (this.selecting()) {
      this.stopSelecting();
    } else {
      this.selecting.set(true);
    }
  }

  protected stopSelecting(): void {
    this.selecting.set(false);
    this.rawSelection.set(EMPTY_SELECTION);
    this.selectionNotice.set(null);
  }

  /** Esc ends the selection mode, unless a popup is open: Esc closes that first. */
  protected escape(event: Event): void {
    if (
      !this.selecting() ||
      event.defaultPrevented ||
      this.detail.taskId() !== null ||
      this.trashMany() !== null
    ) {
      return;
    }
    this.stopSelecting();
  }

  protected isSelected(task: BoardTask): boolean {
    return this.selection().ids.has(task.id);
  }

  /** The other selected cards, faded while the dragged one carries them. */
  protected isCarried(task: BoardTask): boolean {
    const dragged = this.carrying();
    return (
      dragged !== null &&
      dragged !== task.id &&
      this.isSelected(task) &&
      this.selection().ids.has(dragged)
    );
  }

  protected toggleCard(task: BoardTask, column: BoardColumn, shift: boolean): void {
    this.selectionNotice.set(null);
    const order = column.tasks.map((t) => t.id);
    this.rawSelection.set(
      shift ? selectRange(this.selection(), task.id, order) : toggle(this.selection(), task.id),
    );
  }

  /** A long press on a phone: the selection mode starts with this card. */
  protected pressCard(task: BoardTask): void {
    this.selecting.set(true);
    this.selectionNotice.set(null);
    this.rawSelection.set(toggle(EMPTY_SELECTION, task.id));
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(10);
    }
  }

  protected selectWholeColumn(): void {
    const column = this.selectionColumn();
    if (column) {
      this.selectionNotice.set(null);
      this.rawSelection.set(
        selectAll(
          this.selection(),
          column.tasks.map((t) => t.id),
        ),
      );
    }
  }

  protected moveSelection(to: TargetColumn): void {
    void this.moveMany(this.selectedTasks(), to);
  }

  /** "In cima" and "In fondo": the selected cards at one end of their column, in their order. */
  protected selectionToEdge(edge: 'top' | 'bottom'): void {
    const column = this.orderColumn();
    if (column) {
      const ids = column.tasks.map((t) => t.id);
      void this.setOrder(column.key, moveGroupToEdge(ids, this.selection().ids, edge));
    }
  }

  /**
   * Moves several tasks to one column. Those that cannot go (GitHub, blocked) stay, and the bar
   * says how many and why. The cards move at once; the failed writes go back.
   */
  private async moveMany(
    tasks: readonly BoardTask[],
    to: TargetColumn,
    notice: 'selection' | 'board' = 'selection',
  ): Promise<void> {
    const plan = planMove(tasks, to);
    const skipped = skippedMessage(plan);
    this.error.set(null);
    const move = plan.move.filter((t) => !this.pending().has(t.id));
    const column = t(this.columnLabel(to));
    if (notice === 'selection') {
      this.selectionNotice.set(skipped);
    } else {
      // Until the writes end, only what stays; then how many moved, once they are saved.
      this.moveNotice.set(movedMessage(0, column, skipped));
    }
    if (move.length === 0) {
      return;
    }
    this.pending.update((p) => {
      const next = new Map(p);
      for (const task of move) {
        next.set(task.id, to);
      }
      return next;
    });
    const results = await Promise.allSettled(
      move.map((task) => this.taskService.setStatus(task.id, to)),
    );
    const failed = move.filter((_, index) => results[index].status === 'rejected');
    if (failed.length > 0) {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.pending.update((p) => {
        const next = new Map(p);
        for (const task of failed) {
          next.delete(task.id);
        }
        return next;
      });
      this.error.set(
        failed.length === 1
          ? `Non sono riuscito a spostare «${failed[0].title}». Riprova.`
          : t('Non sono riuscito a spostare {n} task. Riprova.', { n: failed.length }),
      );
    }
    if (notice === 'board') {
      this.moveNotice.set(movedMessage(move.length - failed.length, column, skipped));
    }
    if (failed.length < move.length) {
      this.moved.emit();
      void this.history.record({
        kind: 'status',
        items: move
          .filter((task) => !failed.includes(task))
          .map((task) => ({ id: task.id, title: task.title, before: task.status, after: to })),
      });
    }
  }

  /**
   * "Elimina" on the selection: reads which tasks have hours, then asks. GitHub tasks and tasks
   * with hours stay, and the confirmation says how many.
   */
  protected async askTrashSelection(trigger: HTMLElement): Promise<void> {
    const tasks = this.selectedTasks();
    const github = tasks.filter((t) => t.fromGithub).length;
    const candidates = tasks.filter((t) => !t.fromGithub).map((t) => t.id);
    this.selectionNotice.set(null);
    this.selectionBusy.set(true);
    let hours: Set<string>;
    try {
      hours = await this.trashService.withHours(candidates);
    } catch {
      this.selectionNotice.set(t('Non sono riuscito a controllare i task selezionati. Riprova.'));
      return;
    } finally {
      this.selectionBusy.set(false);
    }
    const ids = candidates.filter((id) => !hours.has(id));
    if (ids.length === 0) {
      const why = trashLeftOutMessage(github, hours.size);
      this.selectionNotice.set(why ? t('Nessuno può andare nel cestino. {why}', { why }) : null);
      return;
    }
    this.trashReturnFocus = trigger;
    this.trashError.set(null);
    this.trashMany.set({ ids, github, hours: hours.size });
    afterNextRender(() => this.trashDialog().open(), { injector: this.injector });
  }

  private async trashSelected(ids: string[]): Promise<void> {
    if (this.trashing()) {
      return;
    }
    this.trashing.set(true);
    this.trashError.set(null);
    try {
      // The titles before the cards go, for the history.
      const titles = new Map(this.selectedTasks().map((t) => [t.id, t.title]));
      const done = await this.trashService.trash(ids);
      this.removed.update((r) => new Set([...r, ...done]));
      void this.history.record({
        kind: 'trash',
        items: done.map((id) => ({ id, title: titles.get(id) ?? '', before: null, after: null })),
      });
      const left = ids.length - done.length;
      this.selectionNotice.set(
        left === 0
          ? null
          : left === 1
            ? t('1 task non è andato nel cestino: nel frattempo è cambiato. Riprova.')
            : t('{n} task non sono andati nel cestino: nel frattempo sono cambiati. Riprova.', {
                n: left,
              }),
      );
      this.trashDialog().close();
      if (done.length > 0) {
        this.moved.emit();
      }
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.trashError.set('Non sono riuscito a metterli nel cestino. Riprova.');
    } finally {
      this.trashing.set(false);
    }
  }

  protected updateOf(projectId: string): ProjectUpdate | null {
    return this.lastUpdates().get(projectId) ?? null;
  }

  protected requestById(id: string): RequestSummary | null {
    return this.requestSummaries().get(id) ?? null;
  }

  protected requestOf(task: BoardTask): RequestSummary | null {
    return task.requestId === null ? null : (this.requestSummaries().get(task.requestId) ?? null);
  }

  protected columnLabel(key: ColumnKey): string {
    return BOARD_COLUMNS.find((c) => c.key === key)?.label ?? key;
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
      void this.history.record({
        kind: 'status',
        items: [{ id: task.id, title: task.title, before: task.status, after: to }],
      });
    } catch {
      // No details: they could contain project data (CLAUDE.md, Sicurezza).
      this.pending.update((p) => {
        const next = new Map(p);
        next.delete(task.id);
        return next;
      });
      this.error.set(t('Non sono riuscito a spostare «{title}». Riprova.', { title: task.title }));
    }
  }
}

/** A request heading being dragged: its tasks of the column (issue #136). */
interface RequestDrag {
  kind: 'request';
  requestId: string;
  tasks: readonly BoardTask[];
}

type DragData = BoardTask | RequestDrag;

function isRequestDrag(data: DragData): data is RequestDrag {
  return 'kind' in data && data.kind === 'request';
}

/** The columns a request's tasks can be sent to: not Bloccato, which only the database sets. */
const MOVE_COLUMNS: readonly TargetColumn[] = [
  'todo',
  'in_progress',
  'on_hold',
  'done',
  'cancelled',
];

/** «3 task spostati in In corso. 1 task di GitHub resta dov’è: …» */
export function movedMessage(moved: number, column: string, skipped: string | null): string | null {
  const done =
    moved > 0
      ? plural(moved, '1 task spostato in {column}.', '{n} task spostati in {column}.', { column })
      : null;
  const text = [done, skipped].filter((part): part is string => part !== null).join(' ');
  return text === '' ? null : text;
}
