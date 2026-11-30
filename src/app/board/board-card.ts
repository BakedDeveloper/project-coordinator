import { Component, computed, input, output } from '@angular/core';
import {
  LucideCircleQuestionMark,
  LucideFileText,
  LucideHourglass,
  LucideKeyRound,
  LucideLock,
  LucideMessageCircleQuestionMark,
} from '@lucide/angular';

import {
  dueLabel,
  formatShortDate,
  projectColor,
  toIsoDate,
} from '../all-projects/all-projects.model';
import type { BoardTask } from '../data/board.service';
import { hasCloseNotes, openQuestionLines } from '../data/close-notes';
import { ChannelIcon } from '../shared/channel-icon';
import { ProjectBadge } from '../shared/project-badge';
import { sourceShort } from '../shared/source-labels';

/**
 * The compact card of the board (issues #57 and #66): project badge and priority number, title
 * (two lines at most), date and signal icons, all cards the same height. The whole card is a button that opens the
 * detail popup; dragging stays on the list item around it.
 */
@Component({
  selector: 'app-board-card',
  imports: [
    ProjectBadge,
    ChannelIcon,
    LucideCircleQuestionMark,
    LucideFileText,
    LucideHourglass,
    LucideKeyRound,
    LucideLock,
    LucideMessageCircleQuestionMark,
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
  readonly opened = output<HTMLButtonElement>();

  protected readonly color = computed(() =>
    projectColor(this.task().projectId, this.task().projectColor),
  );
  protected readonly rank = computed(() => (this.showRank() ? this.task().priorityRank : null));
  protected readonly date = computed(() => {
    const task = this.task();
    if (task.completedAt !== null) {
      return {
        text: `fatto il ${formatShortDate(toIsoDate(new Date(task.completedAt)))}`,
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
