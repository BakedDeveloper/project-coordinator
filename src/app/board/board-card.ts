import { Component, DestroyRef, computed, inject, input, output } from '@angular/core';
import {
  LucideCheck,
  LucideCircleQuestionMark,
  LucideFileText,
  LucideHourglass,
  LucideKeyRound,
  LucideLock,
  LucideMessageCircleQuestionMark,
  LucideSun,
} from '@lucide/angular';

import {
  dueLabel,
  formatShortDate,
  projectColor,
  toIsoDate,
} from '../all-projects/all-projects.model';
import type { BoardTask } from '../data/board.service';
import type { RequestSummary } from '../data/requests.service';
import { SourceRef } from '../shared/source-ref';
import { OriginMark } from '../shared/origin-mark';
import { hasCloseNotes, openQuestionLines } from '../data/close-notes';
import { ChannelIcon } from '../shared/channel-icon';
import { ProjectBadge } from '../shared/project-badge';
import { sourceShort } from '../shared/source-labels';
import { TranslatePipe, t, TranslatePluralPipe } from '../i18n/i18n';

/**
 * The compact card of the board (issues #57 and #66): project badge and priority number, title
 * (two lines at most), date and signal icons, all cards the same height. The whole card is a button that opens the
 * detail popup; dragging stays on the list item around it.
 *
 * In the selection mode (issue #82) the card shows a checkbox and a click selects it instead;
 * Shift+click selects a range. On a touch screen a long press starts the selection.
 */
@Component({
  selector: 'app-board-card',
  imports: [
    TranslatePluralPipe,
    TranslatePipe,
    OriginMark,
    ProjectBadge,
    ChannelIcon,
    LucideCheck,
    LucideCircleQuestionMark,
    LucideFileText,
    LucideHourglass,
    LucideKeyRound,
    LucideLock,
    LucideMessageCircleQuestionMark,
    LucideSun,
    SourceRef,
  ],
  templateUrl: './board-card.html',
  styleUrl: './board-card.css',
})
export class BoardCard {
  readonly task = input.required<BoardTask>();
  /** Today as an ISO date, to tell due from overdue. */
  readonly today = input.required<string>();
  /** The project badge. Off on a project board. */
  readonly showProject = input(true);
  /** The status is being written. */
  readonly busy = input(false);
  /** The priority number, when the task has one (it can be hidden, issue #66). */
  readonly showRank = input(false);
  /** Plain cards (sketch A): a neutral border, the project only in its tile. */
  readonly clean = input(false);
  /** The board is in the selection mode: a click selects instead of opening. */
  readonly selecting = input(false);
  readonly selected = input(false);
  /** Just came back with an undo or a redo (issue #85): a dashed border for a moment. */
  readonly returned = input(false);
  /**
   * The request the task comes from (issue #88): shown instead of the task's own source, and
   * "4/7" before the title, the number of the task within it.
   */
  readonly request = input<RequestSummary | null>(null);

  /**
   * The card sits under the title of its request (board grouped by specific source, issue
   * #110): the reference keeps only the task part and the request title is not repeated.
   */
  readonly underRequest = input(false);
  /** The number of the request in its project, the source part of the reference. */
  protected readonly sourceNumber = computed(() => this.request()?.number ?? null);
  readonly opened = output<HTMLButtonElement>();
  /** A click in the selection mode; `shift` asks for a range. */
  readonly toggled = output<{ shift: boolean }>();
  /** A long press on a touch screen, outside the selection mode. */
  readonly longPressed = output<void>();

  private pressTimer: ReturnType<typeof setTimeout> | null = null;
  private pressStart: { x: number; y: number } | null = null;
  /** The click that ends a long press is not a click. */
  private swallowClick = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelPress());
  }

  protected activate(event: MouseEvent, card: HTMLButtonElement): void {
    if (this.swallowClick) {
      this.swallowClick = false;
      return;
    }
    if (this.selecting()) {
      this.toggled.emit({ shift: event.shiftKey });
    } else {
      this.opened.emit(card);
    }
  }

  protected pressDown(event: PointerEvent): void {
    this.swallowClick = false;
    if (event.pointerType !== 'touch' || this.selecting()) {
      return;
    }
    this.pressStart = { x: event.clientX, y: event.clientY };
    this.pressTimer = setTimeout(() => {
      this.pressTimer = null;
      this.swallowClick = true;
      this.longPressed.emit();
    }, LONG_PRESS_MS);
  }

  protected pressMove(event: PointerEvent): void {
    const start = this.pressStart;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > PRESS_SLOP_PX) {
      this.cancelPress();
    }
  }

  /** A phone opens its own menu on a long press: not while the card is being pressed. */
  protected noMenu(event: Event): void {
    if (this.pressTimer !== null || this.swallowClick) {
      event.preventDefault();
    }
  }

  protected cancelPress(): void {
    if (this.pressTimer !== null) {
      clearTimeout(this.pressTimer);
      this.pressTimer = null;
    }
    this.pressStart = null;
  }

  protected readonly color = computed(() =>
    projectColor(this.task().projectId, this.task().projectColor),
  );
  protected readonly rank = computed(() => (this.showRank() ? this.task().priorityRank : null));
  protected readonly date = computed(() => {
    const task = this.task();
    if (task.completedAt !== null) {
      return {
        text: t('fatto il {date}', {
          date: formatShortDate(toIsoDate(new Date(task.completedAt))),
        }),
        overdue: false,
      };
    }
    return dueLabel(task.effectiveDueDate, this.today());
  });
  /** Who asked and how, "Alfredo · Teams" (issue #67); null without a source. */
  protected readonly source = computed(() => sourceShort(this.task().source));
  /** Open questions of the close notes (issue #68), one per line. */
  protected readonly openQuestions = computed(
    () => openQuestionLines(this.task().closeNotes.openQuestions).length,
  );
  /** The task has close notes: a small "note" mark when no question is open. */
  protected readonly hasNotes = computed(() => hasCloseNotes(this.task().closeNotes));
}

/** How long a finger stays on a card to select it; dragging starts later (board columns). */
export const LONG_PRESS_MS = 450;
/** A finger moving more than this is scrolling, not pressing. */
const PRESS_SLOP_PX = 10;
