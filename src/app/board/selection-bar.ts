import { Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { LucideChevronDown } from '@lucide/angular';

import type { TargetColumn } from './board.model';
import { TranslatePipe, TranslatePluralPipe } from '../i18n/i18n';

/** A column the selection can move to, as the "Sposta in…" menu shows it. */
export interface MoveOption {
  key: TargetColumn;
  label: string;
  /** «colonna nascosta», «qui ora»…; null when nothing to add. */
  hint: string | null;
  /** None of the selected tasks can go there. */
  disabled: boolean;
}

/**
 * The bar at the bottom of a board in the selection mode (issue #82, sketch B): how many
 * tasks are selected, "Sposta in…", "Seleziona la colonna", "Elimina" and "Fine". The menu of
 * "Sposta in…" lists the columns and, when the selection is all in one column that has an
 * order, puts it at the top or at the bottom. On a phone the menu opens from the bottom.
 */
@Component({
  selector: 'app-selection-bar',
  imports: [TranslatePluralPipe, TranslatePipe, LucideChevronDown],
  templateUrl: './selection-bar.html',
  styleUrl: './selection-bar.css',
})
export class SelectionBar {
  readonly count = input.required<number>();
  readonly options = input.required<MoveOption[]>();
  /** The column the whole selection sits in, when it can be put in order; else null. */
  readonly orderColumn = input<string | null>(null);
  /** The column "Seleziona la colonna" selects. */
  readonly column = input.required<string>();
  /** What the last action left out or could not do. */
  readonly notice = input<string | null>(null);
  readonly busy = input(false);

  readonly moveTo = output<TargetColumn>();
  readonly toEdge = output<'top' | 'bottom'>();
  readonly selectColumn = output<void>();
  readonly trash = output<HTMLButtonElement>();
  readonly done = output<void>();

  protected readonly menuOpen = signal(false);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  protected toggleMenu(): void {
    this.menuOpen.set(!this.menuOpen());
  }

  /** Closes the menu, back on its button. Esc stops here: the selection stays on. */
  protected closeMenu(event?: Event): void {
    event?.stopPropagation();
    this.menuOpen.set(false);
    this.trigger().nativeElement.focus();
  }

  protected chooseColumn(key: TargetColumn): void {
    this.closeMenu();
    this.moveTo.emit(key);
  }

  protected chooseEdge(edge: 'top' | 'bottom'): void {
    this.closeMenu();
    this.toEdge.emit(edge);
  }
}
