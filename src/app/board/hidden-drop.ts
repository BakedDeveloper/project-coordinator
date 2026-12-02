import { CdkDropList, type CdkDrag, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { Component, input, output } from '@angular/core';

import type { BoardTask } from '../data/board.service';
import { StatusLabel } from '../shared/status-label';
import type { ColumnKey, TargetColumn } from './board.model';

/**
 * The hidden columns as drop boxes (issue #120, sketch A with Simone's changes): while a card
 * is dragged, a narrow strip on the right edge of the screen, one box per hidden column with
 * its status label written vertically. Dropping there moves the task like a drop on a column.
 *
 * The boxes are always in place (only invisible when nothing is dragged), so the drag knows
 * where they are from its start; they join the drop group of the board through the injector.
 * Keyboard and phone use «Sposta in…»: the strip is hidden from screen readers.
 */
@Component({
  selector: 'app-hidden-drop',
  imports: [CdkDropList, StatusLabel],
  template: `
    <div class="strip" [class.strip--on]="active()" aria-hidden="true">
      @for (key of targets(); track key) {
        <div
          class="zone"
          cdkDropList
          [cdkDropListData]="key"
          [cdkDropListEnterPredicate]="enterPredicate()"
          [cdkDropListSortingDisabled]="true"
          (cdkDropListDropped)="drop($event)"
        >
          <app-status class="zone__label" [status]="key" [large]="true" />
        </div>
      }
    </div>
  `,
  styles: `
    .strip {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      z-index: 50;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      width: 4.5rem;
      padding: 0.75rem 0.5rem;
      box-sizing: border-box;
      border-left: 1px solid var(--color-border);
      background: var(--color-surface);
      box-shadow: -8px 0 24px var(--color-shadow);
      visibility: hidden;
      opacity: 0;
      transition: opacity 0.12s;
    }
    .strip--on {
      visibility: visible;
      opacity: 1;
    }
    .zone {
      position: relative;
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: center;
      /* The label at the top: the dragged card, under the pointer, does not cover it. */
      justify-content: flex-start;
      padding-top: 0.75rem;
      overflow: hidden;
      border: 2px dashed var(--color-border);
      border-radius: 0.625rem;
      background: var(--color-surface-muted);
    }
    /* The card is over this box: it lights up. */
    .zone.cdk-drop-list-dragging {
      border-style: solid;
      border-color: var(--color-accent);
      background: var(--color-nav-active);
    }
    .zone__label {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
    }
    /* The placeholder of the card would squeeze into the box: it stays out of sight. */
    .zone ::ng-deep .cdk-drag-placeholder {
      display: none;
    }
    @media (prefers-reduced-motion: reduce) {
      .strip {
        transition: none;
      }
    }
  `,
})
export class HiddenDrop {
  /** The hidden columns a card can go to: never Bloccato. */
  readonly targets = input.required<readonly TargetColumn[]>();
  /** A card is being dragged. */
  readonly active = input(false);
  /** The same rule as the columns: whether the dragged tasks may go to a box. */
  readonly enterPredicate =
    input.required<(drag: CdkDrag<BoardTask>, drop: CdkDropList<ColumnKey>) => boolean>();
  readonly dropped = output<CdkDragDrop<ColumnKey, ColumnKey, BoardTask>>();

  /** The boxes hold a column key, like the columns: the board handles the drop as usual. */
  protected drop(event: CdkDragDrop<TargetColumn>): void {
    this.dropped.emit(event as unknown as CdkDragDrop<ColumnKey, ColumnKey, BoardTask>);
  }
}
